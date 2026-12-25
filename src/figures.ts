/** How the owner report, the briefing and the score count and write a figure, so that all three agree. */

import type { Product } from './catalogue.ts';
import type { ShopOrder } from './orders.ts';

export const DAY = 86_400_000;
export type StockedProduct = Product & { stock: number; cost: number; hidden: boolean };

export const sum = (values: number[]) => values.reduce((all, one) => all + one, 0);
export const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
export const rupees = (amount: number) => `${Math.round(amount) < 0 ? '−' : ''}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
export const count = (number: number, one: string, many = `${one}s`) => `${number.toLocaleString('en-IN')} ${number === 1 ? one : many}`;
export function grouped<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups];
}
/** "A, B and C", with the first few names only. */
export const names = (all: string[], most = 3) => {
  const shown = all.length > most ? [...all.slice(0, most), `${all.length - most} more`] : all;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown.join();
};
export const dayWord = (date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', ...options });

/** A returned or cancelled order brings no sales. */
export const isSale = ({ status }: ShopOrder) => status !== 'returned' && status !== 'cancelled';
/** The delivery was tried: the parcel arrived, came back, or failed. */
export const isEnded = ({ status }: ShopOrder) => status === 'delivered' || status === 'returned' || status === 'failed';
/** What the shopper paid for the products. Delivery and cash fees are not sales. */
export const paid = ({ subtotal, discount = 0 }: ShopOrder) => subtotal - discount;
export const buyer = ({ customer, id }: ShopOrder) => customer ?? id;

/** When each shopper bought for the first time. Every later order comes from a returning customer. */
export function firstSales(orders: ShopOrder[]): Map<string, number> {
  const first = new Map<string, number>();
  for (const order of orders.filter(isSale)) first.set(buyer(order), Math.min(order.at, first.get(buyer(order)) ?? Infinity));
  return first;
}

/** Sales for each day from `start` on, which is midnight in India. */
export function dayTotals(orders: ShopOrder[], start: number, days: number): number[] {
  const totals = Array<number>(days).fill(0);
  for (const order of orders) {
    const day = Math.floor((order.at - start) / DAY);
    if (isSale(order) && day >= 0 && day < days) totals[day] += paid(order);
  }
  return totals;
}

/** The orders as they were at that moment, each with the step it had reached by then. */
export const asOf = (orders: ShopOrder[], at: number): ShopOrder[] => orders.filter((order) => order.at <= at).map((order) => {
  const history = order.history.filter((step) => step.at <= at);
  return { ...order, history, status: history.at(-1)?.status ?? 'new' };
});
