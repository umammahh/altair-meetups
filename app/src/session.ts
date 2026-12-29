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
 * nor deliver its answer to the new user's screens.
 */
export class Session {
  static #count = 0;
  /** Different for every sign-in, even by the same person. */
  readonly key = ++Session.#count;
  /** Set once Supabase has confirmed who this is, before any screen sees it. */
  userId = '';
  readonly backend: Backend;
  readonly client: SupabaseClient;
  #ended = false;
  #controllers = new Set<AbortController>();
  #onEnd = new Set<() => void>();

  constructor(backend: Backend) {
    this.backend = backend;
    this.client = createClient(backend.supabaseUrl, backend.publishableKey, {
      // The SessionManager saves the tokens and starts the refresh timer.
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: this.fetch },
    });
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

/** Where the tokens are kept between launches: the Keychain, on the phone. */
export type TokenStorage = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  remove(): Promise<void>;
};
type Tokens = { access_token: string; refresh_token: string };

export type SessionState =
  | { status: 'restoring' }
  | { status: 'offline' } // saved tokens, but no way to check them yet
  | { status: 'signedOut'; message: string | null }
  | { status: 'signedIn'; session: Session };

const UNREACHABLE = 'Can\'t reach the server. Check your connection and try again.';

/**
 * Holds at most one session, and keeps its tokens saved so people stay signed
 * in until they sign out.
 *
 * `#attempt` goes up with every sign-in, restore and sign-out. Anything still
 * running for an older attempt is ignored, including a token refresh that
 * finishes late: it can't save the last user's tokens again.
 */
export class SessionManager {
  #backend: Backend;
  #storage: TokenStorage;
  #state: SessionState = { status: 'restoring' };
  #tokens: Tokens | null = null;
  #saving: Promise<void> = Promise.resolve();
  #attempt = 0;
  #active = true;
  #listeners = new Set<() => void>();

  constructor(backend: Backend, storage: TokenStorage) {
    this.#backend = backend;
    this.#storage = storage;
  }

  state = () => this.#state;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  #set(state: SessionState) {
    if (this.#state.status === 'signedIn') this.#state.session.end();
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  // Saves and removals run strictly in order, so the last one always wins.
  // Only the two tokens are kept, not the email or profile.
  #keep(tokens: Tokens | null) {
    this.#tokens = tokens && {
      access_token: tokens.access_token, refresh_token: tokens.refresh_token,
    };
    const value = this.#tokens && JSON.stringify(this.#tokens);
    this.#saving = this.#saving
      .then(() => (value ? this.#storage.write(value) : this.#storage.remove()))
      // If removing fails, overwrite instead. If saving fails, the person is
      // still signed in; they will just have to sign in after a restart.
      .catch(() => (value ? undefined : this.#storage.write('')))
      .catch(() => {});
    return this.#saving;
  }

  async #open(
    attempt: number,
    authenticate: (auth: SupabaseClient['auth']) => Promise<{
      data: { user: { id: string } | null };
      error: { status?: number | undefined } | null;
    }>,
  ): Promise<{ status?: number | undefined } | null> {
    const session = new Session(this.#backend);
    const isCurrent = () => attempt === this.#attempt && !session.ended;
    session.client.auth.onAuthStateChange((event, saved) => {
      if (!isCurrent()) return;
      if (saved) void this.#keep(saved); // signed in, or tokens refreshed
      else if (event === 'SIGNED_OUT') {
        // Supabase no longer accepts the refresh token.
        this.#attempt++;
        void this.#keep(null);
        this.#set({ status: 'signedOut', message: 'Please sign in again.' });
        session.end();
      }
    });
    const { data, error } = await authenticate(session.client.auth);
    await this.#saving; // so closing the app right now doesn't lose the sign-in
    if (!isCurrent()) {
      session.end();
      return null;
    }
    if (error || !data.user) {
      session.end();
      return error ?? {};
    }
    session.userId = data.user.id;
    this.#set({ status: 'signedIn', session });
    if (this.#active) void session.client.auth.startAutoRefresh();
    return null;
  }

  /** On launch: carry on as whoever was signed in. */
  restore = async () => {
    const attempt = ++this.#attempt;
    this.#set({ status: 'restoring' });
    let tokens: Tokens | null = null;
    try {
      tokens = JSON.parse((await this.#storage.read()) || 'null');
    } catch {
      // Unreadable: treat as signed out.
    }
    if (attempt !== this.#attempt) return;
    if (!tokens?.access_token || !tokens.refresh_token) {
      this.#set({ status: 'signedOut', message: null });
      return;
    }
    this.#tokens = tokens;
    const error = await this.#open(attempt, (auth) => auth.setSession(tokens));
    if (!error || attempt !== this.#attempt) return;
    if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) {
      void this.#keep(null);
      this.#set({ status: 'signedOut', message: 'Please sign in again.' });
    } else {
      this.#set({ status: 'offline' }); // keep the tokens: they may be fine
    }
  };

  /** Returns a message to show, or null on success. */
  async signIn(email: string, password: string): Promise<string | null> {
    const attempt = ++this.#attempt;
    if (this.#state.status !== 'signedOut') this.#set({ status: 'signedOut', message: null });
    const error = await this.#open(attempt, (auth) =>
      auth.signInWithPassword({ email: email.trim(), password }));
    if (!error) return null;
    if (error.status === 400) return 'That email and password don\'t match.';
    if (error.status === 429) return 'Too many sign-in attempts. Wait a few minutes, then try again.';
    return UNREACHABLE;
  }

  /** Clears the screen and the saved tokens first, then tells Supabase. */
  signOut = async () => {
    this.#attempt++;
    const tokens = this.#tokens;
    this.#set({ status: 'signedOut', message: null });
    await this.#keep(null);
    if (tokens) await this.#revoke(tokens).catch(() => {}); // offline: this phone is already clear
  };

  async #revoke(tokens: Tokens) {
    const { supabaseUrl, publishableKey, fetch } = this.#backend;
    const post = (path: string, token: string, body?: object) =>
      fetch(`${supabaseUrl}/auth/v1/${path}`, {
        method: 'POST',
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        ...(body && { body: JSON.stringify(body) }),
      });
    const logout = 'logout?scope=local'; // this phone only
    const response = await post(logout, tokens.access_token);
    if (response.status !== 401 && response.status !== 403) return;
    // The access token had expired. Swap it once so the sign-out still counts.
    const renewed = await post('token?grant_type=refresh_token', publishableKey, {
      refresh_token: tokens.refresh_token,
    });
    if (renewed.ok) await post(logout, (await renewed.json()).access_token);
  }

  /** Supabase refreshes tokens on a timer, which should only run while the app is open. */
  setActive(active: boolean) {
    this.#active = active;
    if (this.#state.status !== 'signedIn') return;
    const { auth } = this.#state.session.client;
    void (active ? auth.startAutoRefresh() : auth.stopAutoRefresh());
  }
}
