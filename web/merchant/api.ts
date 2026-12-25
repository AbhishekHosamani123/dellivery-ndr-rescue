/** Talks to the server, and keeps what is on screen up to date. */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export const LOGGED_OUT = 'logged-out';
const CHANGED = 'changed';

/** The last answer for every path, so that a page that was open before shows at once. */
const answers = new Map<string, unknown>();
/** Requests on their way. Pieces that need the same path at the same time share one. */
const running = new Map<string, Promise<unknown>>();

let held = 0;
let missed = false;
/** Something has changed, so every page loads its data again. */
export function tellPages() {
  if (held) missed = true;
  else dispatchEvent(new Event(CHANGED));
}
/** Pages do not refresh while `work` runs, so that a button can finish its movement before its row goes away. */
export async function quietly(work: () => Promise<void>): Promise<void> {
  held++;
  try { await work(); } finally {
    held--;
    if (!held && missed) { missed = false; tellPages(); }
  }
}

let waiting = 0;
const WAITING = 'waiting';
const wait = (change: 1 | -1) => { waiting += change; dispatchEvent(new Event(WAITING)); };
/** Some page waits for data that it asked for just now. A refresh does not count. */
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
  if (method !== 'GET' && path.startsWith('ops/')) {
    running.clear(); // What was asked before the change is old now.
    tellPages();
  }
  return data;
}

function ask<T>(path: string): Promise<T> {
  const request = (running.get(path) as Promise<T> | undefined) ?? api<T>(path);
  running.set(path, request);
  const done = () => { if (running.get(path) === request) running.delete(path); };
  request.then(done, done);
  return request;
}

/**
 * Loads `path` now, after every change, when the tab comes back, and every minute. Every load costs part of the
 * free daily limit, so give fewer `seconds` only where a person waits for news. While a new path loads, the old data stays on screen.
 */
export function useLive<T>(path: string | null, seconds = 60) {
  const [data, setData] = useState(() => answers.get(path ?? '') as T | undefined);
  const [error, setError] = useState('');
  const latest = useRef(path);
  latest.current = path;
  const newest = useRef<Promise<T>>(null);
  const load = useCallback(async () => {
    const asked = latest.current;
    if (!asked) return;
    const request = ask<T>(asked);
    newest.current = request;
    try {
      const fresh = await request;
      if (request !== newest.current) return; // A newer answer is on its way.
      answers.set(asked, fresh);
      setData((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh));
      setError('');
    } catch (problem) {
      if (request === newest.current) setError((problem as Error).message);
    }
  }, []);
  useEffect(() => {
    if (!path) return setData(undefined);
    if (answers.has(path)) setData(answers.get(path) as T);
    wait(1);
    load().finally(() => wait(-1));
    const look = () => { if (!document.hidden) load(); };
    const timer = setInterval(look, seconds * 1000);
    document.addEventListener('visibilitychange', look);
    addEventListener(CHANGED, load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
      removeEventListener(CHANGED, load);
    };
  }, [path, load, seconds]);
  return { data, error, reload: load };
}
