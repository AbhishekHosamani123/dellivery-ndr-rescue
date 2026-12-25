/** Runs the real shop class with a database in memory, so a test can follow a rule from the timer to its result. */

import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import type { Env } from '../src/desk.ts';
import type { News } from '../src/news.ts';
import type { ShopOrder } from '../src/orders.ts';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; }
  },
}));
const { Shop } = await import('../src/owner.ts');

/** What the delivery desk would answer. */
export const desk = { waiting: [] as { awb: string; attempted_at: string }[], needsOps: 0, started: [] as string[] };

/** The shop with its protected parts open, as only a test needs them. */
class OpenShop extends Shop {
  put(order: ShopOrder): void { this.save(order); }
  read = (query: string, ...values: SqlStorageValue[]) => this.sql.exec(query, ...values).toArray();
}

export function openShop() {
  const db = new DatabaseSync(':memory:');
  let alarm: number | null = null;
  const sql = {
    exec(query: string, ...values: SqlStorageValue[]) {
      const several = /;\s*\S/.test(query);
      if (several) db.exec(query);
      const rows = several ? [] : db.prepare(query).all(...values);
      return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  /** What an open dashboard of each role hears. */
  const heard: Record<string, (News | null)[]> = { owner: [], orders: [] };
  const lines = Object.keys(heard).map((role) => ({ role, send: (text: string) => heard[role].push(JSON.parse(text)) }));
  const ctx = {
    getWebSockets: () => lines, getTags: ({ role }: { role: string }) => [role],
    storage: { sql, transactionSync: (run: () => void) => run(), getAlarm: async () => alarm, setAlarm: async (at: number) => { alarm = at; } },
    blockConcurrencyWhile: (run: () => Promise<void>) => run(), waitUntil: () => {},
  };
  const stub = {
    setUp: async () => {}, metrics: async () => ({ needsOps: desk.needsOps }), list: async () => ({ rows: desk.waiting }),
    start: async (awb: string) => { desk.started.push(awb); return { id: `chat-${awb}` }; }, outcomes: async () => ({}),
  };
  const env = { TMS_API_KEY: 'test', DESK: { idFromName: () => '', get: () => stub }, AI: { run: async () => { throw new Error('No model here.'); } } };
  const shop = new OpenShop(ctx as unknown as DurableObjectState, env as unknown as Env);
  shop.showSamples(false);
  return { shop, alarm: () => alarm, heard };
}
