import {
  createMeetupRequest, editMeetupRequest, endpoints, type ErrorResponse, errorResponse,
  GROUP_MEETUPS_SELECT, ME_SELECT, MEETUP_DETAIL_SELECT, type MeetupDetail, meetupDetail, MY_GROUPS_SELECT,
  parseGroupMeetups, parseMe, parseMeetupDetail, parseMyGroups,
} from '@altair/contract';
import type { Session } from './session.ts';

type Code = ErrorResponse['error']['code'] | 'unreachable';

export class ApiError extends Error {
  readonly code: Code;
  readonly fields: NonNullable<ErrorResponse['error']['fields']>;
  constructor(code: Code, message: string, fields: ApiError['fields'] = []) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}
export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';

const unreachable = () =>
  new ApiError('unreachable', 'Can\'t reach the server. Check your connection and try again.');
// PostgREST gives a code when it answered; no code means nothing got through.
const readFailure = (code: string | undefined) => {
  if (!code) return unreachable();
  return code.startsWith('PGRST3') || code === '42501'
    ? new ApiError('unauthenticated', 'Please sign in again.')
    : new ApiError('server_error', 'Something went wrong. Please try again.');
};
const notFound = () => new ApiError('not_found', 'This meetup isn\'t available.');

type Checked<T> =
  | { success: true; data: T }
  | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } };
/** The server's own checks, run here first so mistakes show without a request. */
function check<T>(parsed: Checked<T>): T {
  if (parsed.success) return parsed.data;
  throw new ApiError('invalid_input', 'Some details need fixing',
    parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })));
}

/**
 * Reads go to Supabase under row-level security; writes go to the server.
 * No silent retries: the screens show an error and a "Try again" button.
 */
export function createApi(session: Session) {
  const { client, backend } = session;

  const read = <T>(query: PromiseLike<{ data: unknown; error: { code?: string } | null }>, parse: (data: unknown) => T) =>
    session.guard((async () => {
      const { data, error } = await query;
      if (error) throw readFailure(error.code);
      return parse(data);
    })());

  const write = (method: string, path: string, body?: object) =>
    session.guard((async (): Promise<MeetupDetail> => {
      const token = (await client.auth.getSession()).data.session?.access_token;
      let ok: boolean;
      let json: unknown;
      try {
        const response = await session.fetch(backend.apiUrl + path, {
          method,
          headers: {
            Authorization: `Bearer ${token ?? ''}`,
            ...(body && { 'Content-Type': 'application/json' }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
        ok = response.ok;
        json = await response.json();
      } catch {
        throw unreachable();
      }
      const result = ok ? meetupDetail.safeParse(json) : null;
      if (result?.success) return result.data;
      const refusal = errorResponse.safeParse(json);
      if (!refusal.success) throw new ApiError('server_error', 'Something went wrong. Please try again.');
      const { code, message, fields } = refusal.data.error;
      throw new ApiError(code, message, fields);
    })());

  return {
    myGroups: () => read(client.from('groups').select(MY_GROUPS_SELECT).order('name').retry(false), parseMyGroups),
    /** Name from the database; email from the sign-in itself, which the app doesn't save. */
    me: async () => {
      const [person, auth] = await Promise.all([
        read(client.from('users').select(ME_SELECT).eq('id', session.userId).single().retry(false), parseMe),
        session.guard(client.auth.getSession()),
      ]);
      return { name: person.displayName, email: auth.data.session?.user.email ?? '' };
    },
    groupMeetups: (groupId: string) =>
      read(client.from('meetups').select(GROUP_MEETUPS_SELECT)
        .eq('group_id', groupId).eq('mine.user_id', session.userId)
        .order('starts_at').order('id').retry(false), parseGroupMeetups),
    meetup: (id: string) =>
      read(client.from('meetups').select(MEETUP_DETAIL_SELECT).eq('id', id).maybeSingle().retry(false), (row) => {
        if (row === null) throw notFound();
        return parseMeetupDetail(row);
      }),
    create: async (input: unknown) =>
      write(endpoints.createMeetup.method, endpoints.createMeetup.path(), check(createMeetupRequest.safeParse(input))),
    edit: async (id: string, input: unknown) =>
      write(endpoints.editMeetup.method, endpoints.editMeetup.path(id), check(editMeetupRequest.safeParse(input))),
    cancel: (id: string) => write(endpoints.cancelMeetup.method, endpoints.cancelMeetup.path(id)),
    rsvp: (id: string) => write(endpoints.rsvp.method, endpoints.rsvp.path(id)),
    withdraw: (id: string) => write(endpoints.withdraw.method, endpoints.withdraw.path(id)),
  };
}
export type Api = ReturnType<typeof createApi>;
