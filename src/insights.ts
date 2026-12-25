/** What the steps and orders of shoppers say. Nothing here stores anything, so every rule can be tested. All lists must be in order of time. */

import { daysStart, istDate } from './dates.ts';
import type { ShopOrder } from './orders.ts';

/** The path to an order. Searching is not on it, because many people buy without it. */
export const STEPS = ['visit', 'view', 'cart', 'checkout', 'order'] as const;
export type EventKind = (typeof STEPS)[number] | 'search';
/** How someone came: with the link in an offer, from a search engine, or straight to the shop. */
export type Source = 'offer' | 'search' | 'direct';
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
  /** For a visit, when it is known. */
  source?: Source | null;
  sample: boolean;
}

/** Steps are kept for this many days. */
export const KEEP_DAYS = 90;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const INDIA = 5.5 * HOUR;

function groupBy<One, Key>(list: One[], keyOf: (one: One) => Key): Map<Key, One[]> {
  const groups = new Map<Key, One[]>();
  for (const one of list) {
    const group = groups.get(keyOf(one));
    if (group) group.push(one);
    else groups.set(keyOf(one), [one]);
  }
  return groups;
}
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
/** This share of the values is smaller. 0.5 gives the middle one. */
const quantile = (share: number, values: number[]): number | null => sorted(values)[Math.floor(values.length * share)] ?? null;

export interface Spread { /** Half of them took less, and half more. */ half: number | null; /** A quarter took longer than this. */ slow: number | null; groups: { label: string; count: number }[] }
const spread = (values: number[], groups: [label: string, below: number][]): Spread => ({
  half: quantile(0.5, values), slow: quantile(0.75, values),
  groups: groups.map(([label, below], index) => ({ label, count: values.filter((value) => value < below && value >= (groups[index - 1]?.[1] ?? 0)).length })),
});

// Visits

export interface Visit { who: string; start: number; end: number; steps: ShopEvent[]; /** They were here before. */ again: boolean }
/** After half an hour without a step, the next step starts a new visit. */
export function visits(events: ShopEvent[]): Visit[] {
  const all: Visit[] = [];
  const latest = new Map<string, Visit>();
  for (const event of events) {
    const open = latest.get(event.who);
    if (open && event.at - open.end < HOUR / 2) {
      open.end = event.at;
      open.steps.push(event);
      continue;
    }
    const visit = { who: event.who, start: event.at, end: event.at, steps: [event], again: !!open };
    latest.set(event.who, visit);
    all.push(visit);
  }
  return all;
}

// The path to an order

/** The place of a step in STEPS. Whoever searches has at least come to the shop. */
export const reached = (kind: EventKind) => Math.max(0, (STEPS as readonly string[]).indexOf(kind));

/**
 * How many people came as far as each step. Who skips a step counts for it too, because they went further:
 * someone who orders from a link was sure without the product page. So no step can be larger than the one before it.
 */
export function path(events: ShopEvent[]): number[] {
  const people = new Map<string, number>();
  for (const { who, kind } of events) people.set(who, Math.max(people.get(who) ?? 0, reached(kind)));
  return STEPS.map((_, step) => [...people.values()].filter((furthest) => furthest >= step).length);
}

/**
 * The step whose share fell most against the time before, or null when none fell clearly.
 * The share of a small group also changes by chance, so a fall must be more than twice as large as chance usually makes it.
 */
export function weakest(now: number[], before: number[]): number | null {
  let worst: number | null = null;
  let lowest = 1;
  for (let step = 1; step < now.length; step++) {
    const is = now[step] / now[step - 1];
    const was = before[step] / before[step - 1];
    const both = (now[step] + before[step]) / (now[step - 1] + before[step - 1]);
    const chance = Math.sqrt(both * (1 - both) * (1 / now[step - 1] + 1 / before[step - 1]));
    if (was - is > 2 * chance && is / was < lowest) [worst, lowest] = [step, is / was];
  }
  return worst;
}

export interface ProductPath { id: string; looked: number; added: number; ordered: number; /** Orders it would have if it sold as well as the others after a look. */ usual: number; /** Many look at it, and hardly anyone buys it. */ stuck: boolean }
/** The same path for each product, the most looked at first. */
export function pathByProduct(events: ShopEvent[]): ProductPath[] {
  const rows = [...groupBy(events.filter(({ product }) => product), ({ product }) => product!)].map(([id, steps]) => {
    const [, looked, added, , ordered] = path(steps);
    return { id, looked, added, ordered };
  });
  const sum = (key: 'looked' | 'ordered') => rows.reduce((total, row) => total + row[key], 0);
  return rows.map((row) => {
    const usual = (row.looked * sum('ordered')) / sum('looked');
    return { ...row, usual: Math.round(usual), stuck: usual >= 3 && row.ordered <= usual / 4 };
  }).sort((a, b) => b.looked - a.looked);
}

/** How long people thought about each product they ordered since then, from their first look at it. After an order, the next look starts a new count. */
export function timeToOrder(events: ShopEvent[], since: number): Spread {
  const first = new Map<string, number>();
  const times: number[] = [];
  for (const { who, product, kind, at } of events) {
    const key = `${who} ${product}`;
    if (kind === 'view' && !first.has(key)) first.set(key, at);
    if (kind !== 'order' || !first.has(key)) continue;
    if (at >= since) times.push(at - first.get(key)!);
    first.delete(key);
  }
  return spread(times, [['Within an hour', HOUR], ['Within a day', DAY], ['1 to 3 days', 3 * DAY], ['3 to 7 days', 7 * DAY], ['More than a week', Infinity]]);
}

/** How people first came, and how many of them ordered. */
export function sources(events: ShopEvent[]): { source: Source | null; people: number; ordered: number }[] {
  const people = [...groupBy(events, ({ who }) => who).values()].map((steps) => ({ source: steps.find(({ source }) => source)?.source ?? null, ordered: steps.some(({ kind }) => kind === 'order') }));
  return [...groupBy(people, ({ source }) => source)].map(([source, from]) => ({ source, people: from.length, ordered: from.filter(({ ordered }) => ordered).length })).sort((a, b) => b.people - a.people);
}

/** The last days, compared with the same number of days before when the steps go back that far. The page repeats `days`, because it still shows the old answer while a new one loads. */
export function pathReport(events: ShopEvent[], days: number, now: number) {
  const start = daysStart(days, now);
  const steps = events.filter(({ at }) => at >= start);
  const people = path(steps);
  const before = daysStart(days * 2, now) < daysStart(KEEP_DAYS) ? null : path(events.filter(({ at }) => at < start && at >= daysStart(days * 2, now)));
  return { days, people, before, weakest: before && weakest(people, before), products: pathByProduct(steps), time: timeToOrder(events, start), sources: sources(steps) };
}

// The best time

/** The weekday (0 is Monday) and the hour in India. */
export function indianHour(at: number): [day: number, hour: number] {
  const hours = Math.floor((at + INDIA) / HOUR);
  return [(Math.floor(hours / 24) + 3) % 7, hours % 24]; // Computers count from 1 January 1970, a Thursday.
}

/** Seven days with 24 hours each. */
export function week(times: number[]): number[][] {
  const days = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const [day, hour] of times.map(indianHour)) days[day][hour]++;
  return days;
}

export interface BusyTime { day: number; hour: number; count: number; /** When this time comes next. */ next: number }
/** The busiest two hours in a row of the three best days, best first. Never two on one day, because they would only be neighbours. */
export function bestWindows(days: number[][], now: number): BusyTime[] {
  const [today, thisHour] = indianHour(now);
  const midnight = Math.floor((now + INDIA) / DAY) * DAY - INDIA;
  return days.map((hours, day) => {
    const pairs = hours.slice(1).map((count, hour) => hours[hour] + count);
    const count = Math.max(...pairs);
    const hour = pairs.indexOf(count);
    const ahead = (day - today + 7) % 7;
    return { day, hour, count, next: midnight + (ahead || hour > thisHour ? ahead : 7) * DAY + hour * HOUR };
  }).filter(({ count }) => count).sort((a, b) => b.count - a.count).slice(0, 3);
}

export function timeReport(what: 'orders' | 'visits', times: number[], now: number) {
  const days = week(times);
  return { what, total: times.length, days, best: bestWindows(days, now) };
}

// Searches

const SMALL_WORDS = ['a', 'an', 'and', 'for', 'in', 'of', 'the', 'with'];
/** "Red bags" and "a red bag" are the same wish, and so are "t-shirt" and "tshirt". */
const wishOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => !SMALL_WORDS.includes(word))
  .map((word) => word.replace(/(?<=ss|sh|ch|x)es$|(?<=[^s])s$/, '')).join('');

/** People who `bought` ordered within a day after the search. */
export interface Searched { times: number; people: number; bought: number }
export interface Wish extends Searched { text: string; /** Other ways in which people typed it. */ also: string[]; /** Products that the newest search found. */ found: number }

/** What people look for, with the same wishes together, the most typed first. */
export function searchReport(events: ShopEvent[]): { hits: Searched; misses: Searched; wishes: Wish[] } {
  const orders = groupBy(events.filter(({ kind }) => kind === 'order'), ({ who }) => who);
  const searches = events.filter(({ kind, text }) => kind === 'search' && text);
  const people = (list: ShopEvent[]) => new Set(list.map(({ who }) => who)).size;
  const count = (list: ShopEvent[]): Searched => ({
    times: list.length, people: people(list), bought: people(list.filter(({ who, at }) => orders.get(who)?.some((order) => order.at >= at && order.at - at < DAY))),
  });
  const wishes = [...groupBy(searches, ({ text }) => wishOf(text!)).values()].map((list) => {
    const [text, ...also] = [...groupBy(list, (search) => search.text!)].sort((a, b) => b[1].length - a[1].length).map(([spelling]) => spelling);
    return { text, also, found: list.at(-1)!.found ?? 0, ...count(list) };
  });
  return { hits: count(searches.filter(({ found }) => found)), misses: count(searches.filter(({ found }) => !found)), wishes: wishes.sort((a, b) => b.times - a.times) };
}

// Customers who come back

export interface Customer { id: string; name: string; city: string; orders: { id: string; at: number; paid: number }[] }
/** Everyone who bought something, with their orders. Cancelled and returned orders do not count, as everywhere in the dashboard. */
export const customersOf = (orders: ShopOrder[]): Customer[] =>
  [...groupBy(orders.filter(({ status }) => status !== 'cancelled' && status !== 'returned'), ({ customer, id }) => customer ?? id)].map(([id, own]) => {
    const { name, city } = own.at(-1)!;
    return { id, name, city, orders: own.map(({ id: order, at, subtotal, discount = 0 }) => ({ id: order, at, paid: subtotal - discount })) };
  });

const monthOf = (at: number) => istDate(at).slice(0, 7);
const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5)) - Number(from.slice(5));

export interface Month { month: string; people: number; /** How many had ordered again by the end of the next month, of the month after it, and so on until now. */ again: number[] }
/** One row for each month in which people ordered for the first time. */
export const months = (customers: Customer[], now: number): Month[] =>
  [...groupBy(customers, ({ orders }) => monthOf(orders[0].at))].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, people]) => {
    const waited = people.flatMap(({ orders }) => (orders[1] ? monthsBetween(month, monthOf(orders[1].at)) : []));
    return { month, people: people.length, again: Array.from({ length: monthsBetween(month, monthOf(now)) }, (_, index) => waited.filter((wait) => wait <= index + 1).length) };
  });

const pauses = ({ orders }: Customer) => orders.slice(1).map(({ at }, index) => (at - orders[index].at) / DAY);

/** Days from the first order to the second, for everyone who came back. */
export const daysToSecond = (customers: Customer[]): Spread =>
  spread(customers.flatMap((one) => pauses(one)[0] ?? []), [['In the first week', 7], ['1 to 2 weeks', 14], ['2 to 4 weeks', 28], ['1 to 2 months', 60], ['Later', Infinity]]);

/** What people paid since then, and how much of it came from people who had ordered before. */
export function salesFromRepeat(customers: Customer[], since: number) {
  const sum = (from: number) => customers.reduce((total, { orders }) => total + orders.slice(from).reduce((paid, order) => paid + (order.at >= since ? order.paid : 0), 0), 0);
  return { all: sum(0), repeat: sum(1) };
}

/** After this many days without an order, a customer belongs to the group "Gone quiet", which gets another offer. */
const QUIET_AFTER = 60;
export interface Due { customer: Customer; /** Days they usually leave between two orders. */ usual: number; /** Days since the last one. */ since: number }
/**
 * People with two orders or more who would usually have ordered again by now, the best customers first.
 * With three orders or more their own pause counts, otherwise the usual one of the shop.
 */
export function due(customers: Customer[], now: number): Due[] {
  const back = customers.filter(({ orders }) => orders.length > 1);
  const shop = quantile(0.5, back.flatMap(pauses))!;
  return back.map((customer) => ({
    customer, since: (now - customer.orders.at(-1)!.at) / DAY,
    usual: Math.max(1, customer.orders.length > 2 ? quantile(0.5, pauses(customer))! : shop),
  })).filter(({ since, usual }) => since >= usual && since <= QUIET_AFTER).sort((a, b) => b.customer.orders.length - a.customer.orders.length || b.since - a.since);
}

/** Leaves out `id`, because it works like a key to the customer's own orders. */
export function repeatReport(orders: ShopOrder[], now: number) {
  const customers = customersOf(orders);
  return {
    customers: customers.length, again: customers.filter((one) => one.orders.length > 1).length,
    months: months(customers, now), second: daysToSecond(customers), sales: salesFromRepeat(customers, daysStart(90, now)),
    due: due(customers, now).map(({ customer: { name, city, orders: own }, usual, since }) => (
      { name, city, orders: own.length, spent: own.reduce((sum, { paid }) => sum + paid, 0), usual: Math.round(usual), since: Math.floor(since), last: own.at(-1)!.id })),
  };
}

// Who is here now

/** `key` is the start of a hash, never the number of the browser itself. */
export interface Shopper {
  key: string; name: string; start: number; end: number; again: boolean; source: Source | null;
  /** The furthest step of this visit: a place in STEPS. */
  came: number;
  /** The last product they touched. */
  product: string | null;
  /** What is in the cart now. */
  items: number; worth: number;
  steps: Pick<ShopEvent, 'at' | 'kind' | 'product' | 'text' | 'found'>[];
}

// For the pages and the AI tools

/** What a route answers: the report, and whether made-up shoppers are in it. */
export type Report<Rule extends (...input: never[]) => object> = ReturnType<Rule> & { samples: boolean };

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const clock = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`;

export const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
/** 8 minutes, 3 hours or 2 days. */
export function duration(ms: number): string {
  const [unit, size] = ms < 1.5 * HOUR ? ['minute', HOUR / 60] : ms < 1.5 * DAY ? ['hour', HOUR] : ['day', DAY];
  return Math.max(1, Math.round(ms / size)).toLocaleString('en-IN', { style: 'unit', unit, unitDisplay: 'long' });
}
