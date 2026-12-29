import type { MeetupDetail } from '@altair/contract';
import { type Api, ApiError } from './api.ts';
import type { Session } from './session.ts';

export type MeetupState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; meetup: MeetupDetail; busy: boolean; notice: string | null };

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';

/**
 * The only place the app keeps a meetup's detail, and so the only place it
 * keeps an exact spot. It holds one server reply at a time and replaces it
 * whole; there is no cache and no previous copy.
 *
 * `#latest` numbers each request. An answer is used only if nothing newer has
 * started, so a slow read from before a withdraw can't put the spot back.
 */
export class MeetupStore {
  #api: Api;
  #id: string;
  #state: MeetupState = { status: 'loading' };
  #latest = 0;
  #writing = false;
  #closed = false;
  #listeners = new Set<() => void>();
  #unregister: () => void;

  constructor(session: Session, api: Api, id: string) {
    this.#api = api;
    this.#id = id;
    this.#unregister = session.onEnd(() => this.close());
  }

  state = () => this.#state;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  #set(state: MeetupState) {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  /** Forget everything. Called when leaving the screen or signing out. */
  close = () => {
    if (this.#closed) return;
    this.#closed = true;
    this.#latest++;
    this.#set({ status: 'loading' });
    this.#unregister();
  };

  load = async () => {
    if (this.#closed || this.#writing) return; // the write's reply will be newer
    const request = ++this.#latest;
    try {
      const meetup = await this.#api.meetup(this.#id);
      if (request === this.#latest) this.#set({ status: 'ready', meetup, busy: false, notice: null });
    } catch (error) {
      if (request === this.#latest) this.#set({ status: 'error', message: messageOf(error) });
    }
  };

  rsvp = () => this.#write(this.#api.rsvp);
  withdraw = () => this.#write(this.#api.withdraw);
  cancel = () => this.#write(this.#api.cancel);

  async #write(action: (id: string) => Promise<MeetupDetail>) {
    if (this.#closed || this.#writing || this.#state.status !== 'ready') return;
    this.#writing = true;
    const request = ++this.#latest;
    this.#set({ ...this.#state, busy: true, notice: null });
    try {
      const meetup = await action(this.#id);
      if (request === this.#latest) this.#set({ status: 'ready', meetup, busy: false, notice: null });
    } catch (error) {
      if (request !== this.#latest) return;
      // The write may or may not have happened, so what we hold may no longer
      // be ours to show. Drop it, then ask the server what is true now.
      this.#set({ status: 'loading' });
      this.#writing = false;
      await this.load();
      const now = this.#state;
      if (now.status === 'ready') this.#set({ ...now, notice: messageOf(error) });
    } finally {
      this.#writing = false;
    }
  }
}
