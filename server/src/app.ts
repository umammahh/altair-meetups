import {
  createMeetupRequest, editMeetupRequest, type ErrorCode, type ErrorResponse, errorResponse, meetupAction, meetupDetail,
} from '@altair/contract';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { VerifyToken } from './auth.ts';
import type { Db } from './db.ts';
import { createMeetups, Refused } from './meetups.ts';

const STATUS = {
  invalid_input: 400,
  unauthenticated: 401,
  not_creator: 403,
  not_found: 404,
  meetup_cancelled: 409,
  meetup_started: 409,
  server_error: 500,
} as const satisfies Record<ErrorCode, number>;

type Issues = { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
class Invalid extends Error {
  readonly fields: { path: string; message: string }[];
  constructor({ issues }: Issues) {
    super('Some details need fixing');
    this.fields = issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
  }
}

export function createApp({ db, verifyToken }: { db: Db; verifyToken: VerifyToken }) {
  const meetups = createMeetups(db);
  const app = new Hono<{ Variables: { userId: string } }>();

  const fail = (code: ErrorCode, message: string, fields?: ErrorResponse['error']['fields']) =>
    Response.json(errorResponse.parse({ error: { code, message, ...(fields && { fields }) } }), {
      status: STATUS[code],
    });
  // Every reply is checked against the contract before it leaves.
  const reply = (body: unknown, status = 200) =>
    Response.json(meetupDetail.parse(body), { status });

  app.get('/health', (c) => c.json({ ok: true }));

  app.use('/meetups/*', async (c, next) => {
    const token = /^Bearer (\S+)$/i.exec(c.req.header('Authorization') ?? '')?.[1];
    const userId = token ? await verifyToken(token) : null;
    if (!userId) throw new Refused('unauthenticated', 'Please sign in again');
    c.set('userId', userId);
    await next();
  });
  app.use('/meetups/*', bodyLimit({
    maxSize: 16 * 1024,
    onError: () => fail('invalid_input', 'The request is too large'),
  }));

  const idFrom = (param: string) => {
    const parsed = meetupAction.safeParse({ meetupId: param });
    if (!parsed.success) throw new Invalid(parsed.error);
    return parsed.data.meetupId;
  };

  const jsonFrom = (request: { json(): Promise<unknown> }) => request.json().catch(() => {
    throw new Refused('invalid_input', 'The request is not valid JSON');
  });

  app.post('/meetups', async (c) => {
    const parsed = createMeetupRequest.safeParse(await jsonFrom(c.req));
    if (!parsed.success) throw new Invalid(parsed.error);
    return reply(await meetups.create(c.get('userId'), parsed.data), 201);
  });
  app.patch('/meetups/:id', async (c) => {
    const id = idFrom(c.req.param('id'));
    const parsed = editMeetupRequest.safeParse(await jsonFrom(c.req));
    if (!parsed.success) throw new Invalid(parsed.error);
    return reply(await meetups.edit(c.get('userId'), id, parsed.data));
  });
  app.post('/meetups/:id/cancel', async (c) =>
    reply(await meetups.cancel(c.get('userId'), idFrom(c.req.param('id')))));
  app.put('/meetups/:id/rsvp', async (c) =>
    reply(await meetups.rsvp(c.get('userId'), idFrom(c.req.param('id')))));
  app.delete('/meetups/:id/rsvp', async (c) =>
    reply(await meetups.withdraw(c.get('userId'), idFrom(c.req.param('id')))));

  app.notFound(() => fail('not_found', 'Not found'));

  app.onError((error, c) => {
    if (error instanceof Invalid) return fail('invalid_input', error.message, error.fields);
    if (error instanceof Refused) {
      return fail(error.code, error.message,
        error.field ? [{ path: error.field, message: error.message }] : undefined);
    }
    // Log what kind of fault it was, never the values: Postgres puts whole
    // rows, exact coordinates included, in an error's detail.
    const { name, code } = error as Error & { code?: string };
    console.error(`${c.req.method} ${c.req.path}: ${name} ${code ?? ''}`.trim());
    return fail('server_error', 'Something went wrong. Please try again.');
  });

  return app;
}
