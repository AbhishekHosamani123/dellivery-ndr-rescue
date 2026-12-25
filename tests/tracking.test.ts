/** Runs the real shop on a small database in memory. */

import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { ctx: unknown; env: unknown; constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; } } }));
const { Shop } = await import('../src/owner.ts');
const { DatabaseSync } = await import('node:sqlite' as string); // As text, because the types of Node are not installed.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const [asha, ravi] = ['11111111-aaaa-4aaa-8aaa-111111111111', '22222222-bbbb-4bbb-8bbb-222222222222'];
let db: { exec: (query: string) => void; prepare: (query: string) => { all: (...values: unknown[]) => Record<string, unknown>[] } };
let shop: InstanceType<typeof Shop>;

/** Like a server that starts again: the memory is empty, the database is not. */
function start() {
  const exec = (query: string, ...values: unknown[]) => {
    const rows = /;\s*\S/.test(query) ? (db.exec(query), []) : db.prepare(query).all(...values);
    return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  shop = new Shop({ storage: { sql: { exec }, transactionSync: (run: () => void) => run() }, blockConcurrencyWhile: () => {} } as never, {} as never);
}
const stored = () => db.prepare('SELECT size FROM steps ORDER BY pack').all().map(({ size }) => size);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-25T18:00:00+05:30') });
  db = new DatabaseSync(':memory:');
  start();
  shop.showSamples(false);
});

it('counts the same step once a minute, and still knows it after a restart', () => {
  shop.track(asha, 'view', { product: 'linen-shirt' });
  shop.track(asha, 'view', { product: 'linen-shirt' });
  shop.track(asha, 'view', { product: 'red-tote' });
  shop.track(ravi, 'view', { product: 'linen-shirt' });
  start();
  shop.track(asha, 'view', { product: 'linen-shirt' });
  expect(shop.events(1)).toHaveLength(3);
  vi.advanceTimersByTime(MINUTE);
  shop.track(asha, 'view', { product: 'linen-shirt' });
  expect(shop.events(1).map(({ who, product }) => [who, product]).at(-1)).toEqual([asha, 'linen-shirt']);
  expect(shop.events(1)).toHaveLength(4);
});

it('stores a hundred steps in one row, and forgets them after 90 days', () => {
  for (let index = 0; index < 205; index++) shop.track(asha, 'view', { product: `product-${index}` });
  expect(stored()).toEqual([100, 100, 5]);
  start();
  expect(shop.events(90).map(({ product }) => product)).toEqual(Array.from({ length: 205 }, (_, index) => `product-${index}`));
  vi.advanceTimersByTime(91 * DAY);
  for (let index = 0; index < 96; index++) shop.track(asha, 'view', { product: `later-${index}` });
  expect(stored()).toEqual([100, 1]);
  expect(shop.events(90)).toHaveLength(96);
});

it('keeps phone numbers and addresses out of the searches', () => {
  shop.track(asha, 'search', { text: 'Red Saree call 9876543210', found: 0 });
  expect(shop.searched({ days: 7, now: Date.now() }).wishes).toEqual([expect.objectContaining({ found: 0, times: 1, text: expect.not.stringContaining('9876543210') })]);
});

it('shows who is here now, without the number of their browser', async () => {
  shop.track(asha, 'visit', { source: 'offer' });
  vi.advanceTimersByTime(40 * MINUTE);
  shop.track(ravi, 'view', { product: 'linen-shirt' });
  const { shoppers } = await shop.liveShoppers();
  expect(shoppers).toEqual([expect.objectContaining({ name: expect.stringMatching(/^Shopper [0-9A-F]{4}$/), came: 1, product: 'linen-shirt', items: 0, worth: 0, again: false })]);
  expect(JSON.stringify(shoppers)).not.toContain(ravi.slice(0, 8));
});
