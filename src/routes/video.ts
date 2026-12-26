/** The demo video. It is kept in KV in small pieces, because one value there may have at most 25 MB. */

import { Hono } from 'hono';
import type { App } from '../http.ts';

export interface Film { size: number; piece: number; name: string }
export interface Store { get(key: string, type: 'json'): Promise<unknown>; get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null> }

export const pieceKey = (film: Film, index: number) => `video:${film.name}:${index}`;

/** The first and the last byte to send, or null when the browser asks for something that is not there. */
export function bytesOf(range: string, size: number): [number, number] | null {
  const [, from = '', to = ''] = /^bytes=(\d*)-(\d*)$/.exec(range.trim()) ?? [];
  if (!from && !to) return null;
  const first = from ? Number(from) : Math.max(0, size - Number(to));
  const last = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return first <= last && first < size ? [first, last] : null;
}

export async function sendFilm(store: Store, range: string | undefined): Promise<Response> {
  const film = await store.get('video:film', 'json') as Film | null;
  if (!film) return new Response('There is no video here.', { status: 404 });
  const headers: Record<string, string> = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=3600' };
  if (!range) {
    let index = 0;
    const body = new ReadableStream<Uint8Array>({
      async pull(out) {
        const piece = index * film.piece < film.size ? await store.get(pieceKey(film, index++), 'arrayBuffer') : null;
        if (piece) out.enqueue(new Uint8Array(piece)); else out.close();
      },
    }, { highWaterMark: 0 });
    return new Response(body, { headers: { ...headers, 'content-length': String(film.size) } });
  }
  const wanted = bytesOf(range, film.size);
  if (!wanted) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${film.size}` } });
  // One answer never crosses the end of a piece. The browser then asks for the rest by itself.
  const index = Math.floor(wanted[0] / film.piece);
  const start = index * film.piece;
  const last = Math.min(wanted[1], start + film.piece - 1);
  const piece = await store.get(pieceKey(film, index), 'arrayBuffer');
  if (!piece) return new Response('This part of the video is missing.', { status: 404 });
  return new Response(piece.slice(wanted[0] - start, last - start + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${wanted[0]}-${last}/${film.size}` } });
}

export const video = new Hono<App>();

video.get('/demo.mp4', (c) => sendFilm(c.env.OAUTH_KV, c.req.header('range')));
