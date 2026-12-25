/** When each product runs out, when to order it, and how much. Nothing here stores anything, so every rule can be tested. */

import type { Kind } from './catalogue.ts';
import { istDate, weekday } from './dates.ts';
import { safePercent } from './growth.ts';

const DAY = 86_400_000;
/** 8 weeks, so that every weekday counts 8 times. */
export const SEEN_DAYS = 56;
export const HALF = SEEN_DAYS / 2;
/** Added to both sides of a comparison, so that a handful of pieces does not look like a trend. */
const FEW = 10;
const MOST_TREND = 0.3;
/** About 8 of 10 results lie within this many standard deviations of the middle. */
const SPREAD = 1.28;
const SOON = 14;
const MUCH = 120;
const FURTHEST = 365;

/** `out` means there was nothing to sell from morning to night. */
export interface SalesDay { date: string; sold: number; out: boolean }
export interface Demand {
  /** Pieces we expect to sell on an average day. */
  perDay: number;
  /** The last 4 weeks against the 4 weeks before: 1.2 is 20% more. */
  trend: number;
  /** Pieces sold in the days we looked at. The fewer, the wider the range. */
  seen: number;
  /** In stock for the last 30 days, and nobody bought it. */
  quiet: boolean;
}
export interface Rule { lead: number; safety: number }
/** What we assume until the merchant types the real days. */
export const RULE: Rule = { lead: 7, safety: 3 };
export interface Coming { pieces: number; due: string }

export type Need = 'now' | 'soon' | 'enough' | 'much';
export const NEEDS: Record<Need, { name: string; about: string }> = {
  now: { name: 'Order now', about: 'Order today. New stock would arrive too late otherwise.' },
  soon: { name: 'Soon', about: 'The last day to order is in the next 14 days.' },
  enough: { name: 'Enough', about: 'Nothing to order for now.' },
  much: { name: 'Too much', about: 'Not sold for 30 days, or enough for more than 120 days.' },
};

export type Band = 'out' | 'week' | 'two' | 'month' | 'quarter' | 'long';
export const BANDS: Record<Band, string> = { out: 'Sold out', week: 'Under 7 days', two: '7 to 14 days', month: '15 to 45 days', quarter: '46 to 120 days', long: 'More than 120 days' };

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);
const open = (days: SalesDay[]) => days.filter(({ out }) => !out);
const soldIn = (days: { sold: number }[]) => sum(days.map(({ sold }) => sold));
export const addDays = (date: string, days: number) => istDate(Date.parse(date), days);
const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Pieces a day over the last 8 weeks, raised or lowered by the recent trend. Days without stock are left out, because nobody could buy. */
export function demand(days: SalesDay[]): Demand {
  const seen = open(days.slice(-SEEN_DAYS));
  const [before, recent] = [open(days.slice(-SEEN_DAYS, -HALF)), open(days.slice(-HALF))];
  const inFourWeeks = (part: SalesDay[]) => (soldIn(part) * HALF) / part.length;
  const enough = before.length >= HALF / 2 && recent.length >= HALF / 2;
  const trend = enough ? Math.min(1 + MOST_TREND, Math.max(1 - MOST_TREND, (inFourWeeks(recent) + FEW) / (inFourWeeks(before) + FEW))) : 1;
  return { perDay: seen.length ? (soldIn(seen) / seen.length) * trend : 0, trend, seen: soldIn(seen), quiet: days.length >= 30 && days.slice(-30).every(({ sold, out }) => !sold && !out) };
}

/** Each weekday against an average day, Sunday first. It comes from the whole shop, because one product sells too few pieces to show it. */
export function weekPattern(days: { date: string; sold: number }[]): number[] {
  const average = soldIn(days) / days.length;
  return [0, 1, 2, 3, 4, 5, 6].map((number) => {
    const same = days.filter(({ date }) => weekday(date) === number);
    return (soldIn(same) + FEW) / (average * same.length + FEW);
  });
}

/** How far the real number may be from `expected`, when that comes from `seen` pieces. */
const spread = (expected: number, seen: number) => SPREAD * Math.sqrt(expected + expected ** 2 / Math.max(1, seen));
export const range = (expected: number, seen: number) => ({ low: Math.max(0, Math.floor(expected - spread(expected, seen))), high: Math.ceil(expected + spread(expected, seen)) });

/** Two counts may differ this much by chance alone. */
export const usualGap = (one: number, other: number) => SPREAD * Math.sqrt(one + other);

/** Walks forward one day at a time: takes off what should sell, and adds what is on the way. `cover` is for how many days the order should last. */
export function plan(item: { stock: number; price: number; coming: Coming[] } & Demand & Rule, week: number[], today: string, cover: number) {
  const { stock, price, perDay, seen, quiet, lead, safety } = item;
  const coming = item.coming.map(({ pieces, due }) => ({ pieces, day: Math.max(1, daysFrom(today, due)) }));
  const lastArrival = Math.max(0, ...coming.map(({ day }) => day));
  const first = weekday(today);
  /** Stock left, and pieces wanted so far, at the end of each day. */
  const left = [stock];
  const wanted = [0];
  for (let day = 1; day <= FURTHEST; day++) {
    const sells = perDay * week[(first + day) % 7];
    wanted.push(wanted[day - 1] + sells);
    left.push(Math.max(0, left[day - 1] + sum(coming.filter((one) => one.day === day).map(({ pieces }) => pieces)) - sells));
  }
  const find = (when: (pieces: number, day: number) => boolean) => { const day = left.findIndex(when); return day < 0 ? null : day; };
  const days = find((pieces) => !pieces);
  /** When it is empty after everything on the way has arrived. */
  const end = find((pieces, day) => !pieces && day >= lastArrival);
  const orderIn = perDay && end !== null ? end - lead - safety : null;
  const need: Need = stock && (quiet || (perDay && (days === null || days > MUCH))) ? 'much' : orderIn === null || orderIn > SOON ? 'enough' : orderIn > 0 ? 'soon' : 'now';
  const later = sum(coming.filter(({ day }) => day > lead).map(({ pieces }) => pieces));
  const pieces = Math.max(0, Math.ceil(wanted[lead + safety + cover] - wanted[lead] - left[lead] - later));
  return {
    /** Days until it is sold out, with an early and a late guess. Null is more than a year. */
    days, early: find((_, day) => wanted[day] + spread(wanted[day], seen) >= stock), late: find((_, day) => wanted[day] - spread(wanted[day], seen) >= stock),
    need, by: orderIn === null ? null : addDays(today, Math.max(0, orderIn)),
    pieces: need === 'now' || need === 'soon' ? pieces : 0,
    sells: { expected: Math.round(wanted[cover]), ...range(wanted[cover], seen) },
    /** Sales that are lost even when the order goes out today. */
    risk: end !== null && end < lead ? Math.round((wanted[lead] - wanted[end]) * price) : 0,
    left,
  };
}
export type Plan = ReturnType<typeof plan>;

export const bandOf = (stock: number, days: number | null): Band =>
  !stock ? 'out' : days === null || days > MUCH ? 'long' : days < 7 ? 'week' : days <= 14 ? 'two' : days <= 45 ? 'month' : 'quarter';

export type Advice = { do: 'order'; pieces: number; by: string } | { do: 'wait'; pieces: number; due: string } | { do: 'cheaper'; price: number } | { do: 'stop' } | { do: 'fine' };

/** One next step for a product. A lower price is only advised when each sale still earns enough. */
export function advice({ price, cost, coming }: { price: number; cost: number; coming: Coming[] }, { need, pieces, by }: Pick<Plan, 'need' | 'pieces' | 'by'>): Advice {
  if (pieces && by) return { do: 'order', pieces, by };
  if (coming.length) return { do: 'wait', pieces: sum(coming.map((one) => one.pieces)), due: coming.map(({ due }) => due).sort()[0] };
  if (need !== 'much') return { do: 'fine' };
  return safePercent({ price, cost }) >= 10 ? { do: 'cheaper', price: Math.round(price * 0.9) } : { do: 'stop' };
}

/** One product on the stock pages. `known` is true when the merchant typed the supplier's days. */
export interface StockRow extends Demand, Rule, Omit<Plan, 'left'> {
  id: string; name: string; kind: Kind; hidden: boolean; stock: number; price: number; cost: number;
  coming: Coming[]; known: boolean; sold7: number; sold30: number; band: Band; advice: Advice;
}

/** Makes the same estimate as it would have been 4 weeks ago, and puts it next to what was really sold since. Each product brings 12 weeks. */
export function lookBack(products: SalesDay[][]) {
  const result = { expected: 0, sold: 0, inside: 0, products: products.length };
  for (const days of products) {
    const { perDay, seen } = demand(days.slice(0, -HALF));
    const since = open(days.slice(-HALF));
    const expected = perDay * since.length;
    const { low, high } = range(expected, seen);
    const sold = soldIn(since);
    result.expected += expected;
    result.sold += sold;
    if (sold >= low && sold <= high) result.inside++;
  }
  return { ...result, expected: Math.round(result.expected) };
}
