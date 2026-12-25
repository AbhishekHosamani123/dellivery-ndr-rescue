/** Works out what each product sold, and how much stock there was, on every past day. */

import { istDate } from './dates.ts';
import type { ShopOrder } from './orders.ts';
import type { SalesDay } from './restock.ts';

export type Why = 'order' | 'back' | 'merchant' | 'arrived';
/** One change of the stock. `stock` is what was there after it. */
export interface Move { id: number; at: number; product: string; change: number; stock: number; why: Why }
export interface ShelfDay extends SalesDay {
  /** At the end of the day. */
  stock: number;
  /** Few pieces left, at the start or the end of the day. */
  low: boolean;
  /** From before the log began: worked out from sales, so new stock of that time is missing. */
  guess: boolean;
}

/** One product in the stock history. `levels` has one letter for each day: o is sold out, l is low, i is in stock. */
export interface HistoryRow { id: string; name: string; hidden: boolean; stock: number; out: number; low: number; lostPieces: number; lost: number; levels: string; left: number[]; sold: number[] }

/**
 * Goes back one day at a time from the stock that is there now, oldest day first in the result.
 * `log.since` is when we began to write down every change. Before that, only orders are known. `from` is a product's first day.
 */
export function shelves(products: { id: string; stock: number; from: string }[], orders: ShopOrder[], log: { since: number; moves: Pick<Move, 'at' | 'product' | 'change'>[] }, dates: string[], low: number): Record<string, ShelfDay[]> {
  const [sold, changed] = [new Map<string, number>(), new Map<string, number>()];
  const add = (to: Map<string, number>, id: string, at: number, pieces: number) => { const key = `${id} ${istDate(at)}`; to.set(key, (to.get(key) ?? 0) + pieces); };
  for (const { at, status, lines } of orders) {
    if (status === 'returned' || status === 'cancelled') continue; // These pieces are back in stock.
    for (const { id, qty } of lines) {
      add(sold, id, at, qty);
      if (at < log.since) add(changed, id, at, -qty);
    }
  }
  for (const { at, product, change } of log.moves) add(changed, product, at, change);
  return Object.fromEntries(products.map(({ id, stock, from }) => {
    const days: ShelfDay[] = [];
    let end = stock;
    for (const date of dates.filter((day) => day >= from).reverse()) {
      const start = end - (changed.get(`${id} ${date}`) ?? 0);
      days.unshift({ date, sold: sold.get(`${id} ${date}`) ?? 0, stock: end, out: !start && !end, low: Math.min(start, end) <= low, guess: date < istDate(log.since) });
      end = start;
    }
    return [id, days];
  }));
}
