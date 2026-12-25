/** Why sales went up or down. The steps make the change exactly, to the rupee. */

import type { ShopOrder } from './orders.ts';
import type { Part } from './profit.ts';
import { usualGap } from './restock.ts';

const money = (value: number) => `₹${Math.abs(value).toLocaleString('en-IN')}`;

/** Everything that was ordered, and what was taken off it until sales are left. */
export function salesOf(orders: ShopOrder[]) {
  const sum = (list: ShopOrder[], of: (order: ShopOrder) => number) => list.reduce((total, order) => total + of(order), 0);
  const ended = (as: string) => sum(orders.filter(({ status }) => status === as), ({ subtotal, discount = 0 }) => subtotal - discount);
  const [gross, discounts, cancelled, returned] = [sum(orders, ({ subtotal }) => subtotal), sum(orders, ({ discount = 0 }) => discount), ended('cancelled'), ended('returned')];
  return { orders: orders.length, gross, discounts, cancelled, returned, sales: gross - discounts - cancelled - returned };
}

export type Step = 'orders' | 'size' | 'discounts' | 'cancelled' | 'returned';
/** `orders` is what the missing or added orders were worth at the old average. `size` is the rest of the change in what was ordered. */
export function salesChange(orders: ShopOrder[], ordersBefore: ShopOrder[]) {
  const [now, before] = [salesOf(orders), salesOf(ordersBefore)];
  const number = before.orders ? Math.round(((now.orders - before.orders) * before.gross) / before.orders) : now.gross;
  const steps: { id: Step; rupees: number }[] = [
    { id: 'orders', rupees: number },
    { id: 'size', rupees: now.gross - before.gross - number },
    { id: 'discounts', rupees: before.discounts - now.discounts },
    { id: 'cancelled', rupees: before.cancelled - now.cancelled },
    { id: 'returned', rupees: before.returned - now.returned },
  ];
  return { now, before, change: now.sales - before.sales, steps, /** So many orders more or less are normal for this shop. */ usual: Math.ceil(usualGap(now.orders, before.orders)) };
}
export type SalesChange = ReturnType<typeof salesChange>;

/** What a step is called when it brings money, and when it takes money. */
const WORDS: Record<Step, [string, string]> = {
  orders: ['more orders', 'fewer orders'], size: ['bigger orders', 'smaller orders'], discounts: ['fewer discounts', 'more discounts'],
  cancelled: ['fewer cancelled orders', 'more cancelled orders'], returned: ['fewer returns', 'more returns'],
};

/** The change in one or two sentences: how much, the biggest reason, and what worked against it. */
export function verdict({ now, before, change, steps }: SalesChange, days: number): string {
  if (!before.sales) return `There were no sales in the ${days} days before, so there is nothing to compare with yet.`;
  const percent = Math.round((change / before.sales) * 100);
  if (!percent) return `Sales are about the same as in the ${days} days before: ${money(now.sales)}.`;
  const biggest = (up: boolean) => steps.filter(({ rupees }) => (up ? rupees > 0 : rupees < 0)).sort((a, b) => Math.abs(b.rupees) - Math.abs(a.rupees))[0];
  const [reason, against] = [biggest(change > 0), biggest(change < 0)];
  const name = ({ id, rupees }: { id: Step; rupees: number }) => WORDS[id][rupees > 0 ? 0 : 1];
  const other = against && Math.abs(against.rupees) >= Math.abs(change) / 5 ? ` ${name(against)[0].toUpperCase()}${name(against).slice(1)} worked against it (${money(against.rupees)}).` : '';
  return `Sales went ${change > 0 ? 'up' : 'down'} by ${money(change)} (${Math.abs(percent)}%). The biggest reason is ${name(reason)} (${money(reason.rupees)}).${other}`;
}

/** What we know about a product, each as before and now: the average price of a piece, the days without stock, and how often it was looked at. */
export interface Clue { price: [number, number]; out: [number, number]; /** Null when views were not counted in both periods. */ views: [number, number] | null }
export type Cause = 'out' | 'price' | 'returns' | 'views';
const PRICE_STEP = 0.05;
const VIEWS_STEP = 0.2;
const LEAST_VIEWS = 10;
/** Returned pieces and days without stock are named when they explain at least this part of the pieces sold more or less. */
const LEAST_PART = 1 / 3;
/** Among many products, some always move a lot by chance. So the gap that counts as chance is wider here: only 1 in 20 goes beyond it. */
const WIDER = 1.5;

/** Every product whose sales changed, the biggest change first, with everything in its data that points the same way. `days` is the length of each time. */
export function movers(now: Part[], before: Part[], clues: Record<string, Clue>, days: number) {
  const ids = [...new Set([...now, ...before].map(({ id }) => id))];
  return ids.map((id) => {
    const [was, is] = [before, now].map((rows) => rows.find((row) => row.id === id));
    const change = (is?.sales ?? 0) - (was?.sales ?? 0);
    const units: [number, number] = [was?.units ?? 0, is?.units ?? 0];
    const back: [number, number] = [was?.returned ?? 0, is?.returned ?? 0];
    const { price, out, views } = clues[id];
    /** How far something went up when sales fell, or went down when they rose. */
    const moved = ([from, to]: [number, number]) => (change < 0 ? to - from : from - to);
    const explains = (pieces: number) => pieces > 0 && units[0] !== units[1] && pieces >= Math.abs(units[1] - units[0]) * LEAST_PART;
    const causes: { id: Cause; was: number; is: number }[] = [];
    if (explains((moved(out) / days) * Math.max(...units))) causes.push({ id: 'out', was: out[0], is: out[1] });
    if (price[0] && price[1] && moved(price) >= price[0] * PRICE_STEP) causes.push({ id: 'price', was: Math.round(price[0]), is: Math.round(price[1]) });
    if (explains(moved(back))) causes.push({ id: 'returns', was: back[0], is: back[1] });
    if (views && views[0] >= LEAST_VIEWS && -moved(views) >= views[0] * VIEWS_STEP) causes.push({ id: 'views', was: views[0], is: views[1] });
    return { id, name: (is ?? was)!.name, change, sales: is?.sales ?? 0, salesBefore: was?.sales ?? 0, units, causes, /** So few pieces more or less happen without any reason. */ chance: Math.abs(units[1] - units[0]) <= usualGap(...units) * WIDER };
  }).filter(({ change }) => change).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}
export type Mover = ReturnType<typeof movers>[number];

/** What a piece of each product cost on average. */
export function averagePrices(orders: ShopOrder[]): Record<string, number> {
  const sums = new Map<string, { money: number; pieces: number }>();
  for (const { id, price, qty } of orders.flatMap(({ lines }) => lines)) sums.set(id, { money: (sums.get(id)?.money ?? 0) + price * qty, pieces: (sums.get(id)?.pieces ?? 0) + qty });
  return Object.fromEntries([...sums].map(([id, sum]) => [id, sum.money / sum.pieces]));
}
