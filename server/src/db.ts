import type pg from 'pg';

export type Work<T> = (tx: pg.PoolClient) => Promise<T>;

/**
 * The only way the server reaches the database: one transaction, acting for
 * one verified user.
 *
 * Connections are reused, so the identity must not outlive the request:
 *   1. It is set with `is_local = true`, so Postgres itself discards it at
 *      commit or rollback. No clean-up code has to run.
 *   2. Every request sets its own identity before running anything else.
 *   3. If a transaction can't be ended cleanly, the connection is destroyed
 *      instead of going back to the pool.
 * With no identity set, auth.uid() is null and every policy denies.
 */
export function createDb(pool: pg.Pool) {
  return {
    async withUser<T>(userId: string, work: Work<T>): Promise<T> {
      const client = await pool.connect();
      let broken: Error | undefined;
      // Without a listener, a connection dropped mid-request would raise an
      // unhandled 'error' event and stop the whole server.
      const onError = (e: Error) => { broken = e; };
      client.on('error', onError);
      try {
        await client.query('begin');
        // auth.uid() looks at the older claim.sub setting first, so blank it.
        await client.query(
          `select set_config('request.jwt.claim.sub', '', true),
                  set_config('request.jwt.claims', $1, true)`,
          [JSON.stringify({ sub: userId, role: 'authenticated' })],
        );
        const result = await work(client);
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(onError);
        throw error;
      } finally {
        client.off('error', onError);
        client.release(broken);
      }
    },
  };
}
export type Db = ReturnType<typeof createDb>;
