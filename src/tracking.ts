/** What shoppers do in the shop, step by step. Everything here belongs to a random browser number, not to a name. */

import type { Env } from './desk.ts';
import { DAY, Store } from './shop.ts';

export type EventKind = 'visit' | 'view' | 'search' | 'cart' | 'checkout' | 'order';
export interface ShopEvent {
  at: number;
  who: string;
  kind: EventKind;
  /** For view, cart and order. */
  product: string | null;
  /** The words of a search. */
  text: string | null;
  /** How many products a search found. */
  found: number | null;
  sample: boolean;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, at INTEGER, who TEXT, kind TEXT, product TEXT, text TEXT, found INTEGER, sample INTEGER);
CREATE INDEX IF NOT EXISTS events_at ON events (at);
`;

export class Tracking extends Store {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  track(who: string, kind: EventKind, { product = null, text = null, found = null }: { product?: string | null; text?: string | null; found?: number | null } = {}): void {
    this.sql.exec('INSERT INTO events (at, who, kind, product, text, found, sample) VALUES (?, ?, ?, ?, ?, ?, 0)', Date.now(), who, kind, product, text, found);
  }

  /** Every step of the last days, oldest first. */
  events(days: number): ShopEvent[] {
    return this.rows('SELECT * FROM events WHERE at >= ? AND sample <= ? ORDER BY at', Date.now() - days * DAY, this.samplesOn() ? 1 : 0)
      .map((row) => ({ at: row.at as number, who: row.who as string, kind: row.kind as EventKind, product: row.product as string | null, text: row.text as string | null, found: row.found as number | null, sample: !!row.sample }));
  }
}
