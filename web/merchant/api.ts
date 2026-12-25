/** Talks to the server, and keeps what is on screen up to date. */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REFRESH_MS = 5000;
export const LOGGED_OUT = 'logged-out';

/** The last answer for every path, so that a page that was open before shows at once. */
const answers = new Map<string, unknown>();

let waiting = 0;
const WAITING = 'waiting';
const wait = (change: 1 | -1) => { waiting += change; dispatchEvent(new Event(WAITING)); };
/** Some page waits for data that it asked for just now. The refresh every few seconds does not count. */
export const useWaiting = () => useSyncExternalStore((tell) => { addEventListener(WAITING, tell); return () => removeEventListener(WAITING, tell); }, () => waiting > 0);

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (response.status === 401 || path === 'logout') answers.clear();
  if (response.status === 401 && path !== 'login') dispatchEvent(new Event(LOGGED_OUT));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

/** Loads `path` now and every few seconds. While a new path loads, the old data stays on screen. */
export function useLive<T>(path: string | null) {
  const [data, setData] = useState(() => answers.get(path ?? '') as T | undefined);
  const [error, setError] = useState('');
  const latest = useRef(path);
  latest.current = path;
  const load = useCallback(async () => {
    const asked = latest.current;
    if (!asked) return;
    try {
      const fresh = await api<T>(asked);
      answers.set(asked, fresh);
      if (asked !== latest.current) return;
      setData((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh));
      setError('');
    } catch (problem) {
      if (asked === latest.current) setError((problem as Error).message);
    }
  }, []);
  useEffect(() => {
    if (!path) return;
    if (answers.has(path)) setData(answers.get(path) as T);
    wait(1);
    load().finally(() => wait(-1));
    const timer = setInterval(() => document.hidden || load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [path, load]);
  return { data, error, reload: load };
}
