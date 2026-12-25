/** Talks to the server, and keeps what is on screen up to date. */

import { useCallback, useEffect, useRef, useState } from 'react';

export const LOGGED_OUT = 'logged-out';

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (response.status === 401 && path !== 'login') dispatchEvent(new Event(LOGGED_OUT));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

/** Loads `path` now and again every `seconds`. While a new path loads, the old data stays on screen. */
export function useLive<T>(path: string | null, seconds = 60) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const latest = useRef(path);
  latest.current = path;
  const load = useCallback(async () => {
    const asked = latest.current;
    if (!asked) return;
    try {
      const fresh = await api<T>(asked);
      if (asked !== latest.current) return;
      setData((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh));
      setError('');
    } catch (problem) {
      if (asked === latest.current) setError((problem as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(() => document.hidden || load(), seconds * 1000);
    return () => clearInterval(timer);
  }, [path, load, seconds]);
  return { data, error, reload: load };
}
