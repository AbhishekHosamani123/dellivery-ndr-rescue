/** Keeps what the courier paid to the shop for parcels that were paid in cash. */

import type { Env } from './desk.ts';
import { cashDay, likelyMissing, payoutDays } from './payouts.ts';
import { Products } from './products.ts';
import { DAY } from './shop.ts';

const SHOWN_DAYS = 60;
const USUAL_WAIT = 7;

export class Cash extends Products {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec('CREATE TABLE IF NOT EXISTS payouts (day TEXT PRIMARY KEY, amount INTEGER, at INTEGER)');
  }

  cash() {
    const wait = Number(this.get('payout_days') ?? USUAL_WAIT);
    const received = Object.fromEntries(this.rows('SELECT day, amount FROM payouts').map((row) => [row.day as string, row.amount as number]));
    // An order can be delivered some days after it was placed.
    const days = payoutDays(this.ordersSince(Date.now() - (SHOWN_DAYS + 15) * DAY), received, wait, Date.now()).slice(0, SHOWN_DAYS);
    const sum = (...states: string[]) => days.filter(({ state }) => states.includes(state)).reduce((total, { collected }) => total + collected, 0);
    return {
      wait, days, samples: days.some(({ sample }) => sample),
      totals: {
        waiting: sum('soon', 'due', 'late'), due: sum('due', 'late'), late: sum('late'),
        missing: days.reduce((total, one) => total + one.missing, 0),
        received: days.reduce((total, one) => total + (one.received ?? 0), 0),
      },
    };
  }

  /** The orders behind one day, and the ones the courier probably forgot. */
  cashOf(day: string) {
    const start = Date.parse(`${day}T00:00:00+05:30`);
    const orders = this.ordersSince(start - 15 * DAY).filter((order) => cashDay(order) === day).map(({ id, city, total, awb }) => ({ id, city, total, awb }));
    const missing = this.cash().days.find((one) => one.day === day)?.missing ?? 0;
    return { orders, likely: likelyMissing(orders, missing) };
  }

  /** `amount` null takes the entry back. */
  setPayout(day: string, amount: number | null): void {
    if (amount === null) this.sql.exec('DELETE FROM payouts WHERE day = ?', day);
    else this.sql.exec('INSERT OR REPLACE INTO payouts VALUES (?, ?, ?)', day, amount, Date.now());
  }

  setPayoutWait(days: number): void {
    this.set('payout_days', String(days));
  }
}
