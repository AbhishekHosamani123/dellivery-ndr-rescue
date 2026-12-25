/** The rules for cash on delivery: the courier collects it at the door, and pays it to the shop some days later. */

import { istDate } from './dates.ts';
import type { ShopOrder } from './orders.ts';

/** `soon`: not expected yet. `due`: should arrive now. `late`: over two days late. `short`: less arrived than was collected. */
export type PayoutState = 'soon' | 'due' | 'late' | 'paid' | 'short';
export interface PayoutDay { day: string; orders: number; collected: number; due: string; state: PayoutState; received: number | null; missing: number; sample: boolean }

const GRACE_DAYS = 2;
const plus = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The day a parcel was handed over and paid for, or null when the courier has no cash for it. */
export function cashDay({ status, paid, history }: Pick<ShopOrder, 'status' | 'paid' | 'history'>): string | null {
  const handed = history.find((step) => step.status === 'delivered');
  return status === 'delivered' && !paid && handed ? istDate(handed.at) : null;
}

/** Made-up orders were paid on time, except on a few days, so the page has something to show. */
function sampleReceived(day: string, totals: number[], late: number): number | null {
  if (late < 1) return null;
  const collected = totals.reduce((sum, total) => sum + total, 0);
  return Number(day.slice(8)) % 9 === 4 && totals.length > 1 ? collected - totals[0] : collected;
}

/** One row for each delivery day, newest first. `received` holds what the merchant typed in, by day. `wait` is how many days the courier takes. */
export function payoutDays(orders: ShopOrder[], received: Record<string, number>, wait: number, now: number): PayoutDay[] {
  const days = new Map<string, ShopOrder[]>();
  for (const order of orders) {
    const day = cashDay(order);
    if (day) days.set(day, [...(days.get(day) ?? []), order]);
  }
  const today = istDate(now);
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, list]) => {
    const due = plus(day, wait);
    const collected = list.reduce((sum, { total }) => sum + total, 0);
    const sample = list.every((order) => order.sample);
    const got = received[day] ?? (sample ? sampleReceived(day, list.map(({ total }) => total), (Date.parse(today) - Date.parse(due)) / 86_400_000) : null);
    const state = got !== null ? (got < collected ? 'short' : 'paid') : today < due ? 'soon' : today <= plus(due, GRACE_DAYS) ? 'due' : 'late';
    return { day, orders: list.length, collected, due, state, received: got, missing: got === null ? 0 : Math.max(0, collected - got), sample };
  });
}

/** The one or two orders whose amounts add up to exactly what is missing. Most often the courier forgot these. */
export function likelyMissing(orders: { id: string; total: number }[], missing: number): string[] {
  if (missing <= 0) return [];
  const one = orders.find(({ total }) => total === missing);
  if (one) return [one.id];
  for (const [index, a] of orders.entries()) {
    const b = orders.slice(index + 1).find(({ total }) => a.total + total === missing);
    if (b) return [a.id, b.id];
  }
  return [];
}
