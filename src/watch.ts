/** The watchlist: what the merchant keeps an eye on, and when they want to hear about it. Nothing here stores anything. */

import { daysStart } from './dates.ts';
import type { ShopOrder } from './orders.ts';

export type WatchKind = 'product' | 'city';
export interface Wishes {
  /** Tell when fewer pieces than this are left. Only for products, like `out`. */
  under: number | null;
  /** Tell when the sales of 30 days are this many per cent below the 30 days before. */
  fall: number | null;
  out: boolean;
}
export type Wish = keyof Wishes;
export const LIMITS = { under: { least: 1, most: 1000, start: 5 }, fall: { least: 5, most: 100, start: 30 } };
export const FIRST_WISHES: Record<WatchKind, Wishes> = { product: { under: LIMITS.under.start, fall: null, out: true }, city: { under: null, fall: LIMITS.fall.start, out: false } };

/** Puts new wishes over the old ones. Returns the problem as text. */
export function readWishes(kind: WatchKind, given: Record<string, unknown>, old: Wishes): Wishes | string {
  const next = { ...old };
  for (const key of ['under', 'fall'] as const) {
    const value = given[key];
    if (value === undefined) continue;
    const { least, most } = LIMITS[key];
    if (value !== null && (!Number.isInteger(value) || (value as number) < least || (value as number) > most)) return `Please type a whole number from ${least} to ${most.toLocaleString('en-IN')}.`;
    next[key] = value as number | null;
  }
  if (typeof given.out === 'boolean') next.out = given.out;
  return kind === 'city' && (next.under !== null || next.out) ? 'A city has no stock. Choose when its sales fall.' : next;
}

const DAY = 86_400_000;
const DAYS = 30;

/** Sales per day of the last 30 days, and of the 30 days before. Today is the last day. */
export function salesOf(kind: WatchKind, id: string, orders: ShopOrder[], now: number) {
  const start = daysStart(DAYS, now);
  const [days, before] = [new Array<number>(DAYS).fill(0), new Array<number>(DAYS).fill(0)];
  let [pieces, ordersBefore, last, sample] = [0, 0, null as number | null, false];
  for (const { at, city, status, lines, subtotal, discount = 0, sample: madeUp } of orders) {
    const own = lines.filter((line) => line.id === id);
    if (kind === 'city' ? city.trim().toLowerCase() !== id.toLowerCase() : !own.length) continue;
    last = at;
    if (status === 'returned' || status === 'cancelled' || at < start - DAYS * DAY) continue;
    // A discount counts for each product of the order by its price.
    const sales = (kind === 'city' ? subtotal : own.reduce((sum, { price, qty }) => sum + price * qty, 0)) * (1 - discount / subtotal);
    const day = Math.floor((at - start) / DAY);
    if (day >= 0) { days[day] += Math.round(sales); pieces += own.reduce((sum, { qty }) => sum + qty, 0); } else { before[day + DAYS] += Math.round(sales); ordersBefore++; }
    sample ||= madeUp;
  }
  return { days, before, pieces, ordersBefore, last, sample };
}

/** Fewer orders than this in the 30 days before say nothing about a fall. */
const LEAST_ORDERS = 3;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

/** Which wishes are true now, as the title and the text of an alert. */
export function trueNow(name: string, wishes: Wishes, { days, before, ordersBefore }: { days: number[]; before: number[]; ordersBefore: number }, stock: number | null): { wish: Wish; title: string; detail: string }[] {
  const [now, then] = [sum(days), sum(before)];
  const fell = Math.round((1 - now / then) * 100);
  return [
    ...(wishes.out && stock === 0 ? [{ wish: 'out' as const, title: `${name} is sold out`, detail: 'It is on your watchlist. Shoppers cannot buy it now.' }] : []),
    ...(wishes.under !== null && stock && stock < wishes.under ? [{ wish: 'under' as const, title: `${name}: only ${stock} left`, detail: `It is on your watchlist, with fewer than ${wishes.under} pieces.` }] : []),
    ...(wishes.fall !== null && ordersBefore >= LEAST_ORDERS && fell > wishes.fall ? [{ wish: 'fall' as const, title: `${name}: sales fell by ${fell}%`, detail: `${rupees(now)} in the last 30 days, and ${rupees(then)} in the 30 days before.` }] : []),
  ];
}
