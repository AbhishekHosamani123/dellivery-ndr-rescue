/** The rules behind the product pages: score, next step, pairs and price changes. Nothing here stores anything, so every rule can be tested. */

import type { Kind, Product } from './catalogue.ts';
import { ideas, LEAST_MARGIN, type Idea } from './growth.ts';
import type { ShopOrder } from './orders.ts';

const DAY = 86_400_000;
const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

// Prices

/** What is left of one sale. `thin` is less than the shop wants to keep. */
export const leftOf = ({ price, cost }: { price: number; cost: number }) => ({ rupees: price - cost, percent: Math.round(((price - cost) / price) * 100), thin: price * (1 - LEAST_MARGIN) < cost });

export interface ManyChange { /** Raises or lowers the price. */ percent?: number; /** Makes the new price end in 9. */ nine?: boolean; /** Pieces to add. Less than 0 takes some away. */ add?: number; /** The new number of pieces. */ stock?: number; hidden?: boolean }

/** What one product has after a change to many. The dashboard shows it before, and the server saves the same. */
export function afterChange({ price, stock, hidden }: { price: number; stock: number; hidden: boolean }, { percent, nine, add = 0, stock: set, hidden: hide = hidden }: ManyChange) {
  const wanted = Math.max(1, Math.round(price * (1 + (percent ?? 0) / 100)));
  return { price: percent && nine ? Math.max(9, Math.round((wanted + 1) / 10) * 10 - 1) : wanted, stock: Math.max(0, set ?? stock + add), hidden: hide };
}

// Health

export interface Facts {
  product: Product & { stock: number; cost: number };
  /** Pieces sold in the last 30 days, in the 30 days before, and in 90 days. */
  sold: number; before: number; quarter: number;
  /** Orders of the last 90 days that are finished, and how many of them came back. */
  ended: number; returned: number;
  rating: number; reviews: number;
  /** What several unhappy reviews have in common. */
  complaint: Topic | null;
  /** People who opened the product in 30 days, and how many of them ordered it. */
  viewers: number; buyers: number;
  /** The product or its price is less than two weeks old. */
  fresh: boolean;
}
/** What is normal in this shop: the share of visitors who order, the share of orders that come back, and how many pieces each kind sells in 30 days. */
export interface Usual { buys: number; returns: number; sells: Partial<Record<Kind, number>> }
export interface Part { name: string; /** Null when there is too little to judge. */ score: number | null; note: string }
export type State = 'good' | 'work' | 'risk';
export interface Step { kind: 'stock' | 'price' | 'text' | 'photo' | 'off'; label: string; why: string; /** The new stock or price. */ then?: number; /** Rupees in the next 30 days. An estimate, and null when nothing can be worked out. */ gain: number | null; /** How the estimate is made. */ how: string }

const LEAST_VISITORS = 20;
const LEAST_ENDED = 5;
/** Scores from here on are healthy, and scores below the second one are at risk. */
export const HEALTHY = 75;
export const AT_RISK = 50;
const score = (value: number) => Math.round(Math.min(100, Math.max(0, value)));
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export function usualOf(all: Facts[]): Usual {
  const share = (part: 'buyers' | 'returned', whole: 'viewers' | 'ended') => all.reduce((sum, one) => sum + one[part], 0) / (all.reduce((sum, one) => sum + one[whole], 0) || 1);
  const kinds = new Set(all.map(({ product }) => product.kind));
  return {
    buys: share('buyers', 'viewers'), returns: share('returned', 'ended'),
    sells: Object.fromEntries([...kinds].map((kind) => [kind, middle(all.filter(({ product, sold }) => product.kind === kind && sold).map(({ sold }) => sold))])),
  };
}

/** What shoppers want to find on a product's page. */
export const WANTED: [string, (product: Pick<Product, 'about' | 'photos' | 'colour' | 'material'>) => boolean][] = [
  ['a longer text', ({ about }) => about.length >= 60], ['a second photo', ({ photos }) => photos >= 2], ['the colour', ({ colour }) => !!colour], ['the material', ({ material }) => !!material],
];
const missingOn = (product: Product) => WANTED.filter(([, has]) => !has(product)).map(([name]) => name);
export function pageOf(product: Product): Part {
  const missing = missingOn(product);
  return { name: 'Page', score: 100 - missing.length * (100 / WANTED.length), note: missing.length ? `Missing: ${missing.join(', ')}.` : 'The text, photos, colour and material are there.' };
}

export function partsOf({ product, sold, before, ended, returned, rating, reviews, viewers, buyers, fresh }: Facts, usual: Usual): Part[] {
  const { stock } = product;
  const left = leftOf(product);
  const days = sold ? Math.floor((stock * 30) / sold) : Infinity;
  const early = fresh && !sold;
  return [
    // Two pieces are added on both sides, so that going from 1 sale to 2 does not look like a big change.
    { name: 'Sales', score: early ? null : sold ? score((70 * (sold + 2)) / (before + 2)) : 0, note: early ? 'The product or its price is new. Too early to judge.' : `${sold} sold in 30 days, ${before} in the 30 days before.` },
    { name: 'Stock', score: !stock ? 0 : early ? null : !sold ? 40 : days < 14 ? score((days / 14) * 100) : days <= 90 ? 100 : Math.max(40, score(100 - (days - 90) / 3)), note: !stock ? 'Sold out.' : early ? `${stock} in stock. Too early to say how long it lasts.` : !sold ? `${stock} in stock, and none sold in 30 days.` : `${stock} in stock. That lasts about ${many(days, 'day')}.` },
    { name: 'Returns', score: ended < LEAST_ENDED ? null : score(100 - (returned / ended) * 400), note: ended < LEAST_ENDED ? 'Too few finished orders to judge.' : `${returned} of ${ended} orders came back in 90 days.` },
    { name: 'Reviews', score: reviews < 2 ? null : score((rating - 1) * 25), note: reviews < 2 ? 'Too few reviews to judge.' : `${rating.toFixed(1)} out of 5 stars from ${reviews} reviews.` },
    { name: 'Profit', score: score(left.percent * 2.5), note: left.rupees > 0 ? `You keep ${rupees(left.rupees)} of each sale, or ${left.percent}%. From 40% this part is full.` : `You lose ${rupees(-left.rupees)} on each sale.` },
    { name: 'Visitors', score: viewers < LEAST_VISITORS || !usual.buys ? null : score((70 * buyers) / viewers / usual.buys), note: viewers < LEAST_VISITORS || !usual.buys ? 'Too few visitors to judge.' : `${buyers} of ${viewers} visitors ordered it. Usual in your shop: ${Math.round(usual.buys * viewers)}.` },
    pageOf(product),
  ];
}

export function healthOf(facts: Facts, usual: Usual): { score: number; state: State; parts: Part[]; step: Step | null } {
  const parts = partsOf(facts, usual);
  const known = parts.flatMap((part) => part.score ?? []);
  const average = Math.round(known.reduce((sum, one) => sum + one, 0) / known.length);
  const { stock, price, cost } = facts.product;
  const state = !stock || price <= cost || average < AT_RISK ? 'risk' : average < HEALTHY ? 'work' : 'good';
  return { score: average, state, parts, step: nextStep(facts, usual) };
}

/** What a stock or price idea could bring in the next 30 days. */
export function worthOf({ kind, now, then }: Pick<Idea, 'kind' | 'now' | 'then'>, { product, sold }: Pick<Facts, 'product' | 'sold'>, usual: Usual): Pick<Step, 'gain' | 'how'> {
  if (kind === 'stock') return { gain: Math.max(0, sold - now) * product.price, how: `About ${sold} would sell in the next 30 days, and you have ${now}. The other ${sold - now} at ${rupees(product.price)} each.` };
  const usualSales = usual.sells[product.kind] ?? 0;
  return usualSales > sold ? { gain: usualSales * then - sold * now, how: `If it then sells like your other products of this kind: ${usualSales} in 30 days at ${rupees(then)}, and not ${sold}.` } : { gain: null, how: 'No other product of this kind sells better, so there is nothing to compare with.' };
}

/** Adds stock before it runs out, or lowers the price of what does not sell. A new price gets two weeks before the next one. */
export function ideaFor({ product, sold, fresh }: Facts): Idea | undefined {
  const idea = ideas([product], { [product.id]: sold })[0] as Idea | undefined;
  return idea?.kind === 'price' && fresh ? undefined : idea;
}

/** The one thing to do next, or null when the product is fine. */
export function nextStep(facts: Facts, usual: Usual): Step | null {
  const { product, sold, quarter, ended, returned, viewers, buyers, complaint } = facts;
  const { price, cost, stock } = product;
  if (price <= cost) return { kind: 'off', label: 'Take it off sale', why: `Each sale loses ${rupees(cost - price)}. Take it off sale until the price is right.`, gain: sold * (cost - price), how: `${many(sold, 'sale')} in 30 days, and ${rupees(cost - price)} lost on each.` };
  const idea = ideaFor(facts);
  if (idea) return { kind: idea.kind, label: idea.kind === 'stock' ? `Add ${idea.then - idea.now}` : `Set ${rupees(idea.then)}`, why: idea.why, then: idea.then, ...worthOf(idea, facts, usual) };
  if (!stock) {
    const then = Math.ceil(quarter / 2); // 90 days of sales, for the next 45 days.
    return quarter
      ? { kind: 'stock', label: `Add ${then}`, why: `Sold out. It sold ${quarter} in 90 days.`, then, gain: Math.round(quarter / 3) * price, how: `${quarter} sold in 90 days, so about ${Math.round(quarter / 3)} in 30 days at ${rupees(price)} each.` }
      : { kind: 'off', label: 'Take it off sale', why: 'Sold out, and nobody ordered it in 90 days.', gain: null, how: 'It earns nothing now.' };
  }
  const missing = missingOn(product);
  const missed = viewers < LEAST_VISITORS ? 0 : Math.round(usual.buys * viewers - buyers);
  const back = ended < LEAST_ENDED ? 0 : Math.round((returned - usual.returns * ended) / 3); // In 30 of the 90 days.
  if (!complaint && !missing.length && missed < 1 && back < 1) return null;
  const photo = !complaint && back < 1 && missing[0] === 'a second photo';
  return {
    kind: photo ? 'photo' : 'text', label: photo ? 'Add a photo' : 'Write a better text',
    why: complaint ? `Several reviews complain about the ${complaint}. Say it honestly in the text.`
      : back >= 1 ? `${returned} of ${ended} orders came back. Say in the text how it fits and how it looks.`
        : missing.length ? `Missing: ${missing.join(', ')}.` : `Only ${buyers} of ${viewers} visitors ordered it.`,
    gain: Math.max(missed, back) * price || null,
    how: Math.max(missed, back) < 1 ? 'Shoppers order more when they know what they get. We cannot say how much.'
      : missed > back ? `If as many visitors ordered it as usual in your shop: ${missed} more in 30 days at ${rupees(price)} each.`
        : `If no more of it came back than usual in your shop: ${back} less in 30 days at ${rupees(price)} each.`,
  };
}

// Reviews

export type Topic = 'size' | 'colour' | 'fabric' | 'comfort';
const TOPICS: [Topic, RegExp][] = [
  ['size', /\b(sizes?|small|tight|large|loose|big|fits?|fitting|chhot[ai]|bada)\b/i], ['colour', /\b(colou?rs?|fades?|faded|darker|lighter|rang)\b/i],
  ['fabric', /\b(fabric|cloth|kapda|thin|rough|threads?|stitch(ing)?|leather|strap|material)\b/i], ['comfort', /\b(comfort(able)?|itchy|hurts?|bites?|hard|heavy|sole)\b/i],
];
/** How many reviews with 3 stars or less write about each topic. */
export function topicsIn(reviews: { stars: number; text: string }[]): { topic: Topic; times: number }[] {
  const unhappy = reviews.filter(({ stars }) => stars <= 3);
  return TOPICS.map(([topic, words]) => ({ topic, times: unhappy.filter(({ text }) => words.test(text)).length })).sort((a, b) => b.times - a.times);
}
/** What at least two unhappy reviews of a product share. */
export function complaintIn(reviews: { stars: number; text: string }[]): Topic | null {
  const [{ topic, times }] = topicsIn(reviews);
  return times >= 2 ? topic : null;
}

// Bought together

export interface Pair { a: string; b: string; /** Orders with both. */ times: number; /** How much more often than by chance. */ lift: number }
/** From this many orders on, a pair is more than a first sign. */
export const CLEAR_TIMES = 8;
/** Seen often enough, and clearly more often than by chance. */
export const isStrong = ({ times, lift }: Pair) => times >= 3 && lift >= 1.5;

/** Every two products that were in one order, strongest first. `baskets` is how many orders had two products or more. */
export function pairsIn(orders: Pick<ShopOrder, 'lines' | 'status'>[]): { baskets: number; pairs: Pair[] } {
  const baskets = orders.filter(({ status }) => status !== 'cancelled').map(({ lines }) => [...new Set(lines.map(({ id }) => id))].sort()).filter((ids) => ids.length > 1);
  const alone = new Map<string, number>();
  const both = new Map<string, Pair>();
  for (const ids of baskets) {
    ids.forEach((a, index) => {
      alone.set(a, (alone.get(a) ?? 0) + 1);
      for (const b of ids.slice(index + 1)) both.set(`${a} ${b}`, { a, b, times: (both.get(`${a} ${b}`)?.times ?? 0) + 1, lift: 0 });
    });
  }
  // By chance, the baskets with `a` would hold `b` as often as all baskets do.
  const pairs = [...both.values()].map((pair) => ({ ...pair, lift: (pair.times * baskets.length) / (alone.get(pair.a)! * alone.get(pair.b)!) }));
  return { baskets: baskets.length, pairs: pairs.sort((a, b) => b.times * Math.log(b.lift) - a.times * Math.log(a.lift)) };
}

export interface Choice { a: string; b: string; shown: boolean }
export const isSame = (one: { a: string; b: string }, other: { a: string; b: string }) => one.a === other.a && one.b === other.b;
/** Products to show beside one: the merchant's own pairs first, then the strongest ones he did not switch off. `ready` are on sale and in stock. */
export function partnersOf(id: string, choices: Choice[], pairs: Pair[], ready: Set<string>): string[] {
  const list = [...choices.filter(({ shown }) => shown), ...pairs.filter((pair) => isStrong(pair) && !choices.some((choice) => isSame(choice, pair)))];
  return [...new Set(list.filter(({ a, b }) => a === id || b === id).map(({ a, b }) => (a === id ? b : a)))].filter((other) => ready.has(other)).slice(0, 3);
}

// What a change brought

const LOOK_DAYS = 14;
export interface Outcome { /** Days since the change, 14 at most. */ days: number; /** Pieces sold per day. */ before: number; after: number | null }
/** Compares the sales per day before and after a change. It shows what happened, and does not prove why. */
export function outcomeOf({ at, product }: { at: number; product: string }, orders: ShopOrder[], now: number): Outcome {
  const days = Math.min(LOOK_DAYS, Math.floor((now - at) / DAY));
  const perDay = (from: number, length: number) => orders.filter((order) => order.at >= from && order.at < from + length * DAY && order.status !== 'cancelled' && order.status !== 'returned')
    .reduce((sum, { lines }) => sum + lines.reduce((pieces, line) => pieces + (line.id === product ? line.qty : 0), 0), 0) / length;
  return { days, before: perDay(at - LOOK_DAYS * DAY, LOOK_DAYS), after: days >= LOOK_DAYS ? perDay(at, LOOK_DAYS) : null };
}

// Texts

export interface Copy { name: string; about: string }
export const TONES = { simple: 'Simple', friendly: 'Friendly', premium: 'Premium' } as const;
export const LANGUAGES = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi' } as const;
export type Tone = keyof typeof TONES;
export type WriterLanguage = keyof typeof LANGUAGES;

export interface Piece { text: string; changed: boolean }
/** Splits `next` into pieces: words that `old` has in the same order, and words that are new. */
export function changedWords(old: string, next: string): Piece[] {
  const [a, b] = [old, next].map((text) => text.split(/\s+/).filter(Boolean));
  const same = (one: string, other: string) => one.toLowerCase().replace(/[.,]/g, '') === other.toLowerCase().replace(/[.,]/g, '');
  // long[i][j] is how many words the ends of both texts share, from word i and word j on.
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = same(a[i], b[j]) ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
  const pieces: Piece[] = [];
  const add = (text: string, changed: boolean) => {
    const last = pieces.at(-1);
    if (last?.changed === changed) last.text += ` ${text}`;
    else pieces.push({ text, changed });
  };
  for (let i = 0, j = 0; j < b.length; ) {
    if (i < a.length && same(a[i], b[j])) { add(b[j++], false); i++; }
    else if (i < a.length && long[i + 1][j] >= long[i][j + 1]) i++;
    else add(b[j++], true);
  }
  return pieces;
}
