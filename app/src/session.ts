import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type Fetch = typeof globalThis.fetch;
export type Backend = {
  supabaseUrl: string;
  apiUrl: string;
  publishableKey: string;
  fetch: Fetch;
};

export class SessionEnded extends Error {}

const TIMEOUT_MS = 15_000;

/**
 * Everything belonging to one sign-in. Signing in again makes a new Session
 * with its own client, so an old request can neither use the new user's token
 * nor deliver its answer to the new user's screens. Nothing is saved to disk.
 */
export class Session {
  readonly userId: string;
  readonly backend: Backend;
  readonly client: SupabaseClient;
  #ended = false;
  #controllers = new Set<AbortController>();
  #onEnd = new Set<() => void>();

  constructor(userId: string, backend: Backend, connect: (f: Fetch) => SupabaseClient) {
    this.userId = userId;
    this.backend = backend;
    this.client = connect(this.fetch);
  }

  get ended() {
    return this.#ended;
  }

  /** fetch, with a time limit, cancelled when the session ends. */
  fetch: Fetch = async (input, init) => {
    if (this.#ended) throw new SessionEnded();
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    init?.signal?.addEventListener('abort', abort);
    this.#controllers.add(controller);
    try {
      return await this.backend.fetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      init?.signal?.removeEventListener('abort', abort);
      this.#controllers.delete(controller);
    }
  };

  /**
   * Cancelling a request is only a request: it may already have finished.
   * So every answer is also checked here, after it arrives.
   */
  async guard<T>(work: Promise<T>): Promise<T> {
    try {
      const result = await work;
      if (this.#ended) throw new SessionEnded();
      return result;
    } catch (error) {
      throw this.#ended ? new SessionEnded() : error;
    }
  }

  /** Runs when the session ends. Returns a function that unregisters it. */
  onEnd(clear: () => void) {
    this.#onEnd.add(clear);
    return () => void this.#onEnd.delete(clear);
  }

  end() {
    if (this.#ended) return;
    this.#ended = true;
    for (const clear of this.#onEnd) clear();
    this.#onEnd.clear();
    for (const controller of this.#controllers) controller.abort();
    this.#controllers.clear();
    void this.client.auth.stopAutoRefresh();
  }
}

/** Holds at most one session. */
export class SessionManager {
  #backend: Backend;
  #current: Session | null = null;
  #attempt = 0;
  #listeners = new Set<() => void>();

  constructor(backend: Backend) {
    this.#backend = backend;
  }

  current = () => this.#current;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  #set(session: Session | null) {
    this.#current = session;
    for (const listener of this.#listeners) listener();
  }

  /** Returns a message to show, or null on success. */
  async signIn(email: string, password: string): Promise<string | null> {
    const attempt = ++this.#attempt;
    this.#endCurrent();
    const { supabaseUrl, publishableKey } = this.#backend;
    const connect = (fetch: Fetch) =>
      createClient(supabaseUrl, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch },
      });
    const pending = connect(this.#backend.fetch);
    const { data, error } = await pending.auth.signInWithPassword({ email: email.trim(), password });
    if (attempt !== this.#attempt) return null; // a newer sign-in or sign-out won
    if (error) {
      return error.status === 400
        ? 'That email and password don\'t match.'
        : 'Can\'t reach the server. Check your connection and try again.';
    }
    const session = new Session(data.user.id, this.#backend, connect);
    const { error: failed } = await session.client.auth.setSession(data.session);
    if (attempt !== this.#attempt) {
      session.end();
      return null;
    }
    if (failed) {
      session.end();
      return 'Couldn\'t sign in. Please try again.';
    }
    void session.client.auth.startAutoRefresh();
    this.#set(session);
    return null;
  }

  /** Clears this phone at once, before any waiting, then tells Supabase. */
  async signOut() {
    this.#attempt++;
    const session = this.#current;
    const pending = session?.client.auth.getSession();
    this.#endCurrent();
    const token = (await pending?.catch(() => null))?.data.session?.access_token;
    if (!token) return;
    const { supabaseUrl, publishableKey, fetch } = this.#backend;
    await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
    }).catch(() => {}); // offline: the phone is already cleared
  }

  #endCurrent() {
    const session = this.#current;
    if (!session) return;
    session.end();
    this.#set(null);
  }
}
