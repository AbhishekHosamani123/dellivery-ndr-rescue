import { describe, expect, it } from 'vitest';
import { bytesOf, pieceKey, sendFilm, type Film, type Store } from '../src/routes/video.ts';

const film: Film = { size: 10, piece: 4, name: 'a' };
const all = Uint8Array.from({ length: 10 }, (_, index) => index);
const kept = (skip = -1) => ({
  async get(key: string) {
    if (key === 'video:film') return film;
    const index = [0, 1, 2].find((one) => pieceKey(film, one) === key);
    return index === undefined || index === skip ? null : all.slice(index * 4, index * 4 + 4).buffer;
  },
}) as unknown as Store;
const bytes = async (response: Response) => [...new Uint8Array(await response.arrayBuffer())];

describe('the demo video', () => {
  it('reads what the browser asks for', () => {
    expect(bytesOf('bytes=0-', 10)).toEqual([0, 9]);
    expect(bytesOf('bytes=2-5', 10)).toEqual([2, 5]);
    expect(bytesOf('bytes=-3', 10)).toEqual([7, 9]);
    expect(bytesOf('bytes=8-99', 10)).toEqual([8, 9]);
    for (const wrong of ['bytes=10-', 'bytes=5-2', 'bytes=-', 'bytes=0-1,4-5', 'words']) expect(bytesOf(wrong, 10)).toBeNull();
  });

  it('sends one piece at a time, and together they are the whole film', async () => {
    const got: number[] = [];
    while (got.length < film.size) {
      const answer = await sendFilm(kept(), `bytes=${got.length}-`);
      expect(answer.status).toBe(206);
      const part = await bytes(answer);
      expect(answer.headers.get('content-range')).toBe(`bytes ${got.length}-${got.length + part.length - 1}/10`);
      got.push(...part);
    }
    expect(got).toEqual([...all]);
    expect(await bytes(await sendFilm(kept(), 'bytes=5-6'))).toEqual([5, 6]);
  });

  it('sends the whole film when no part is asked for', async () => {
    const answer = await sendFilm(kept(), undefined);
    expect(answer.status).toBe(200);
    expect(await bytes(answer)).toEqual([...all]);
  });

  it('says when something is not there', async () => {
    expect((await sendFilm(kept(), 'bytes=10-')).status).toBe(416);
    expect((await sendFilm(kept(1), 'bytes=5-')).status).toBe(404);
    expect((await sendFilm({ get: async () => null } as unknown as Store, undefined)).status).toBe(404);
  });
});
