import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from './api.ts';
import { SessionEnded } from './session.ts';

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T; refreshing: boolean };

/** Loads data for a screen. Late answers for an older request are ignored. */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const latest = useRef(0);

  const run = useCallback(async () => {
    const request = ++latest.current;
    setState((s) => (s.status === 'ready' ? { ...s, refreshing: true } : { status: 'loading' }));
    try {
      const data = await load();
      if (request === latest.current) setState({ status: 'ready', data, refreshing: false });
    } catch (error) {
      if (request !== latest.current || error instanceof SessionEnded) return;
      setState({ status: 'error', message: messageOf(error) });
    }
  }, deps);

  useEffect(() => {
    setState({ status: 'loading' });
    void run();
    return () => { latest.current++; };
  }, [run]);

  return { state, reload: run };
}
