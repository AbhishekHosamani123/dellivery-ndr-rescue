/**
 * What shoppers do before they buy, and what it tells the merchant. The rules are in insights.ts.
 *
 * Everything belongs to `who`, a random number made by the shopper's browser. It works like a key to their own orders,
 * so it never leaves the server: a page only gets the first letters of its hash.
 */

import { maskContacts } from './address.ts';
import type { CartLine } from './catalogue.ts';
import { daysStart } from './dates.ts';
import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import { KEEP_DAYS, pathReport, reached, repeatReport, searchReport, timeReport, visits, type EventKind, type Shopper, type ShopEvent } from './insights.ts';
import { sampleSteps } from './samples.ts';
import { DAY, Store } from './shop.ts';

export type { EventKind, ShopEvent, Source } from './insights.ts';

/** One row holds a pack of up to 100 steps, because every row that is read or written uses up the free plan. */
const SCHEMA = 'CREATE TABLE IF NOT EXISTS steps (pack INTEGER PRIMARY KEY, until INTEGER, size INTEGER, list TEXT);';
const PACK = 100;
/** Older steps make room for new ones, also before 90 days are over. */
const KEEP_PACKS = 200;
const MINUTE = 60_000;

export class Tracking extends Store {
  /** Our copy of the stored steps. */
  private stored?: ShopEvent[];
  private made = { until: '', steps: [] as ShopEvent[] };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  /** Writes down a step, unless the same person did just the same in the last minute. */
  track(who: string, kind: EventKind, { product = null, text = null, found = null, source = null }: Partial<Pick<ShopEvent, 'product' | 'text' | 'found' | 'source'>> = {}): void {
    const at = Date.now();
    const step: ShopEvent = { at, who, kind, product, text: text && maskContacts(text.trim().slice(0, 60)).toLowerCase(), found, source, sample: false };
    const steps = this.realSteps();
    const before = steps.findLast((one) => one.who === who && one.kind === kind && one.product === step.product && one.text === step.text);
    if (before && before.at > at - MINUTE) return;
    steps.push(step);
    const json = JSON.stringify(step);
    if (this.rows(`UPDATE steps SET until = ?, size = size + 1, list = list || ',' || ? WHERE pack = (SELECT max(pack) FROM steps) AND size < ? RETURNING pack`, at, json, PACK).length) return;
    this.sql.exec('INSERT INTO steps (until, size, list) VALUES (?, 1, ?)', at, json);
    this.sql.exec('DELETE FROM steps WHERE until < ? OR pack <= last_insert_rowid() - ?', at - KEEP_DAYS * DAY, KEEP_PACKS);
  }

  private realSteps = () => (this.stored ??= JSON.parse(`[${this.rows('SELECT list FROM steps ORDER BY pack').map(({ list }) => list).join()}]`) as ShopEvent[]);

  /** The steps of made-up shoppers are worked out from the sample orders. Storing them would cost thousands of rows. */
  private madeUpSteps(): ShopEvent[] {
    if (!this.samplesOn()) return [];
    this.addSamples();
    const until = this.get('sampled_until')!;
    if (this.made.until !== until) this.made = { until, steps: sampleSteps(this.ordersSince(Date.now() - KEEP_DAYS * DAY).filter(({ sample }) => sample), KEEP_DAYS, Date.now()) };
    return this.made.steps;
  }

  /** Every step of the last days, oldest first. At most 90 days are kept. */
  events(days: number): ShopEvent[] {
    const since = Date.now() - days * DAY;
    return [...this.madeUpSteps(), ...this.realSteps()].filter(({ at }) => at >= since).sort((a, b) => a.at - b.at);
  }

  // What the insight pages ask for

  pathToOrder(days: number) {
    return { samples: this.samplesOn(), ...pathReport(this.events(KEEP_DAYS), days, Date.now()) };
  }

  /** Whole weeks up to now, so that every weekday has the same chance. */
  bestTimes(weeks: number, what: 'orders' | 'visits') {
    const now = Date.now();
    const times = what === 'orders' ? this.ordersSince(now - weeks * 7 * DAY).map(({ at }) => at) : visits(this.events(weeks * 7)).map(({ start }) => start);
    return { samples: this.samplesOn(), ...timeReport(what, times, now) };
  }

  searched(days: number) {
    return { samples: this.samplesOn(), ...searchReport(this.events(days).filter(({ at }) => at >= daysStart(days))) };
  }

  repeatBuyers() {
    return { samples: this.samplesOn(), ...repeatReport(this.ordersSince(0), Date.now()) };
  }

  /** Who did something in the last half hour, the newest first. Made-up shoppers are never here. */
  async liveShoppers(): Promise<{ now: number; shoppers: Shopper[] }> {
    const now = Date.now();
    const here = visits(this.realSteps()).filter(({ end }) => end > now - 30 * MINUTE).reverse();
    const products = here.length ? this.products() : [];
    return { now, shoppers: await Promise.all(here.map(async ({ who, start, end, again, steps }) => {
      const key = (await sha256(who)).slice(0, 12);
      const cart = JSON.parse((this.rows('SELECT lines FROM carts WHERE who = ?', who)[0]?.lines ?? '[]') as string) as CartLine[];
      return {
        key, name: this.contact(who)?.name || `Shopper ${key.slice(0, 4).toUpperCase()}`, start, end, again, source: steps[0].source ?? null,
        came: Math.max(...steps.map(({ kind }) => reached(kind))), product: steps.findLast(({ product }) => product)?.product ?? null,
        items: cart.reduce((sum, { qty }) => sum + qty, 0), worth: cart.reduce((sum, { id, qty }) => sum + (products.find((one) => one.id === id)?.price ?? 0) * qty, 0),
        steps: steps.map(({ at, kind, product, text, found }) => ({ at, kind, product, text, found })),
      };
    })) };
  }
}
