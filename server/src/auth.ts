import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';

export type VerifyToken = (token: string) => Promise<string | null>;

/** Checks a Supabase session token's signature and expiry; returns the user ID. */
export function createVerifier(url: string, publishableKey: string): VerifyToken {
  const { auth } = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (token) => {
    const { data, error } = await auth.getClaims(token);
    // Supabase being unreachable is our problem, not a bad session.
    if (error && isAuthRetryableFetchError(error)) throw error;
    if (error || !data || data.claims.role !== 'authenticated') return null;
    return data.claims.sub;
  };
}
