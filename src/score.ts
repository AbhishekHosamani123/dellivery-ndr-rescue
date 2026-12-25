/** The shop's score out of 100, and the goals for a month. Nothing here stores anything, so every rule can be tested. */

import { daysStart, istDate } from './dates.ts';
import { asOf, buyer, count, DAY, grouped, isEnded, isSale, paid, rupees, share, sum, type StockedProduct } from './figures.ts';
import type { ShopOrder } from './orders.ts';
import { statement, type Costs } from './profit.ts';

const PERIOD = 30;
/** Stock should last this long. */
const SAFE_DAYS = 14;
const ENOUGH_REVIEWS = 5;

/** What the score is made of, always from the last 30 days. */
export interface Measures {
  sales: number; salesBefore: number; profit: number;
  arrived: number; returned: number; ended: number;
  /** How much of what sells in two weeks is in stock, in percent. */
  covered: number;
  /** What runs out first, among the products that sell. */
  ending: string | null;
  customers: number; again: number;
  reviews: number; stars: number;
  /** Orders that were packed within a day, out of all that were packed or should have been. */
  quick: number; packed: number;
  /** Customers who wait for an answer from a person. */
  waiting: number;
}

export function measure({ orders, products, costs, reviews, waiting, now }: { orders: ShopOrder[]; products: StockedProduct[]; costs: Costs; reviews: { stars: number; at: number }[]; waiting: number; now: number }): Measures {
  const known = asOf(orders, now);
  const [start, earlier] = [daysStart(PERIOD, now), daysStart(PERIOD * 2, now)];
  const current = known.filter(({ at }) => at >= start);
  const { total, products: rows } = statement(current, products, costs, PERIOD);
  const selling = rows.flatMap(({ id, name, units, sales }) => { const { stock, hidden } = products.find((product) => product.id === id)!; return units && !hidden ? [{ name, sales, left: (stock * PERIOD) / units }] : []; });
  const buyers = grouped(known.filter(isSale), buyer);
  const written = reviews.filter(({ at }) => at <= now);
  const packing = current.flatMap(({ at, history, status }) => {
    const packed = history.find((step) => step.status === 'packed');
    return packed ? [packed.at - at] : status === 'new' && now - at > DAY ? [now - at] : [];
  });
  return {
    sales: total.sales, salesBefore: sum(known.filter((order) => isSale(order) && order.at >= earlier && order.at < start).map(paid)), profit: total.profit,
    arrived: current.filter(({ status }) => status === 'delivered').length, returned: total.returns, ended: current.filter(isEnded).length,
    covered: share(sum(selling.map(({ sales, left }) => sales * Math.min(1, left / SAFE_DAYS))), sum(selling.map(({ sales }) => sales))),
    ending: selling.filter(({ left }) => left < SAFE_DAYS).sort((a, b) => b.sales * (SAFE_DAYS - b.left) - a.sales * (SAFE_DAYS - a.left))[0]?.name ?? null,
    customers: buyers.length, again: buyers.filter(([, list]) => list.length > 1).length,
    reviews: written.length, stars: sum(written.map(({ stars }) => stars)) / (written.length || 1),
    quick: packing.filter((time) => time <= DAY).length, packed: packing.length, waiting,
  };
}

/** 0 at `from`, 1 at `to`, and in a straight line between them. */
const scale = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));

/** `read` gives the part of the points from 0 to 1, or null when there is nothing to judge yet. */
const PARTS: { id: string; name: string; most: number; about: string; how: string; read: (measures: Measures) => { value: number; now: string; step: string; link: string } | null }[] = [
  {
    id: 'sales', name: 'Sales trend', most: 20, about: 'Do you sell more than before?', how: 'Sales of the last 30 days against the 30 days before. 20% more gives all points, 30% less gives none.',
    read: ({ sales, salesBefore }) => {
      if (!salesBefore) return null;
      const change = share(sales - salesBefore, salesBefore);
      return { value: scale(change, -30, 20), now: Math.round(change) ? `${Math.abs(Math.round(change))}% ${change > 0 ? 'more' : 'less'} than the 30 days before` : 'The same as the 30 days before', step: 'Send an offer to customers who left a cart or went quiet', link: 'campaigns' };
    },
  },
  {
    id: 'profit', name: 'Profit', most: 20, about: 'How much of your sales do you keep?', how: 'What is left of every ₹100 after all your costs. ₹40 or more gives all points.',
    read: ({ sales, profit }) => (sales ? { value: scale(share(profit, sales), 0, 40), now: `${rupees(share(profit, sales))} of every ₹100 is left`, step: 'Raise the price of the product that earns least', link: 'money' } : null),
  },
  {
    id: 'deliveries', name: 'Deliveries', most: 15, about: 'Do your parcels reach the customer?', how: 'The share of finished parcels that arrived. 95% gives all points, 70% gives none.',
    read: ({ arrived, ended }) => (ended ? { value: scale(share(arrived, ended), 70, 95), now: `${Math.round(share(arrived, ended))}% of parcels arrived`, step: 'See which products and cities come back most', link: 'returns' } : null),
  },
  {
    id: 'stock', name: 'Stock', most: 15, about: 'Can customers buy what sells?', how: 'How much of what usually sells in two weeks is in stock now. 100% gives all points, 60% gives none.',
    read: ({ sales, covered, ending }) => (sales ? { value: scale(covered, 60, 100), now: `${Math.floor(covered)}% of the next two weeks is in stock`, step: ending ? `Restock ${ending}` : 'Keep two weeks of stock of what sells', link: 'stock/plan' } : null),
  },
  {
    id: 'loyalty', name: 'Loyal customers', most: 10, about: 'Do people buy again?', how: 'The share of all customers who ordered more than once. 40% gives all points.',
    read: ({ customers, again }) => (customers ? { value: scale(share(again, customers), 0, 40), now: `${Math.round(share(again, customers))}% ordered more than once`, step: 'Write to the customers who bought once', link: 'campaigns/once' } : null),
  },
  {
    id: 'reviews', name: 'Reviews', most: 10, about: 'Do customers like what they get?', how: `Your average stars. 4.5 gives all points, 3 gives none. With fewer than ${ENOUGH_REVIEWS} reviews you get only a part of the points.`,
    read: ({ reviews, stars }) => (reviews ? { value: scale(stars, 3, 4.5) * Math.min(1, reviews / ENOUGH_REVIEWS), now: `${stars.toFixed(1)} of 5 stars from ${count(reviews, 'review')}`, step: 'Read the reviews with few stars, and fix what they name', link: 'reviews' } : null),
  },
  {
    id: 'speed', name: 'Speed', most: 10, about: 'Do you pack and answer fast?', how: 'The share of orders packed within a day. 95% gives all points, 50% gives none. Each customer who waits for an answer takes one point away.',
    read: ({ quick, packed, waiting }) => (packed || waiting ? {
      value: Math.max(0, (packed ? scale(share(quick, packed), 50, 95) : 1) - waiting / 10),
      now: [packed ? `${Math.round(share(quick, packed))}% packed within a day` : '', waiting ? `${count(waiting, 'customer')} ${waiting === 1 ? 'waits' : 'wait'} for an answer` : ''].filter(Boolean).join(', '),
      ...(waiting ? { step: 'Answer the customers who wait', link: 'deliveries' } : { step: 'Pack every order within a day', link: 'orders/new' }),
    } : null),
  },
];

/** Points by part. A part without data has none and does not count. */
export type Points = Record<string, number | null>;

export const partsOf = (measures: Measures) => PARTS.map(({ read, ...part }) => {
  const found = read(measures);
  return { ...part, points: found && Math.round(found.value * part.most), now: found?.now ?? 'Nothing to judge yet', step: found?.step ?? null, link: found?.link ?? null };
});
export type ScorePart = ReturnType<typeof partsOf>[number];
export const pointsOf = (parts: Pick<ScorePart, 'id' | 'points'>[]): Points => Object.fromEntries(parts.map(({ id, points }) => [id, points]));

/** The points out of what the known parts can give, or null when nothing is known. */
export function totalOf(points: Points): number | null {
  const known = PARTS.filter(({ id }) => typeof points[id] === 'number');
  return known.length ? Math.round(share(sum(known.map(({ id }) => points[id]!)), sum(known.map(({ most }) => most)))) : null;
}

/** Says how the score changed, and names the part that moved it most. `time` can say in which time. */
export function explain(now: Points, before: Points, time = ''): string | null {
  const change = (totalOf(now) ?? 0) - (totalOf(before) ?? 0);
  if (!change) return null;
  const moved = PARTS.map(({ id, name }) => ({ name, by: (now[id] ?? 0) - (before[id] ?? 0), known: typeof now[id] === typeof before[id] }));
  const most = moved.filter(({ by, known }) => known && Math.sign(by) === Math.sign(change)).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0];
  const cause = most ? `Most of it comes from ${most.name}, with ${count(Math.abs(most.by), 'point')} ${change > 0 ? 'more' : 'less'}.` : `${moved.find(({ known }) => !known)?.name ?? 'Another part'} counts differently now.`;
  return `${change > 0 ? 'Up' : 'Down'} ${count(Math.abs(change), 'point')}${time}. ${cause}`;
}

export interface Goals { /** In rupees, for one month. */ sales: number | null; /** In percent. */ margin: number | null; returns: number | null; arrived: number | null }
export const GOALS: Record<keyof Goals, { label: string; from: number; to: number; problem: string }> = {
  sales: { label: 'Sales in a month', from: 1000, to: 100_000_000, problem: 'Type monthly sales between ₹1,000 and ₹10,00,00,000.' },
  margin: { label: 'Left of every ₹100', from: 1, to: 90, problem: 'Type how much should be left of every ₹100, from ₹1 to ₹90.' },
  returns: { label: 'Parcels that come back, at most', from: 0, to: 50, problem: 'Type a return rate from 0% to 50%.' },
  arrived: { label: 'Parcels that arrive', from: 50, to: 100, problem: 'Type a delivery success from 50% to 100%.' },
};
/** Every goal is a whole number within its limits, or null. */
export const goalProblem = (goals: Record<keyof Goals, unknown>): string | null =>
  (Object.keys(GOALS) as (keyof Goals)[]).filter((key) => goals[key] !== null && !(Number.isInteger(goals[key]) && Number(goals[key]) >= GOALS[key].from && Number(goals[key]) <= GOALS[key].to)).map((key) => GOALS[key].problem)[0] ?? null;

/** A little better than the last 30 days, in round numbers. */
export const suggestGoals = ({ sales, profit, arrived, returned, ended }: Measures): Goals => ({
  sales: sales ? Math.ceil((sales * 1.1) / 5000) * 5000 : null,
  margin: profit > 0 ? Math.min(GOALS.margin.to, Math.round(share(profit, sales)) + 2) : null,
  returns: ended ? Math.min(GOALS.returns.to, Math.max(2, Math.round(share(returned, ended)) - 1)) : null,
  arrived: ended ? Math.min(98, Math.max(GOALS.arrived.from, Math.round(share(arrived, ended)) + 1)) : null,
});

/** In the first days of a month, one good or bad day would change the forecast too much. */
const EARLY_DAYS = 3;
export const monthStart = (now: number) => Date.parse(`${istDate(now).slice(0, 7)}-01T00:00:00+05:30`);

export interface Progress { goal: keyof Goals; label: string; target: number; now: number | null; state: 'good' | 'behind' | 'early'; text: string; /** Sales at the end of the month, if every day goes on like the days so far. */ reach?: number; /** How much of the month is over, in percent. Only for sales, which add up. */ gone?: number }

/** Everything on the page. */
export interface ScoreReport {
  /** Null while there is nothing to judge. */
  score: number | null; parts: ScorePart[]; samples: boolean;
  /** Against the week before. */
  change: { by: number; why: string | null } | null;
  /** `later` is a day on which nobody looked, so it was worked out afterwards. */
  history: { day: string; score: number; later: boolean; why: string | null }[];
  goals: Goals; progress: Progress[]; suggested: Goals;
}

/** `month` are the orders since the first of the month. */
export function progress(goals: Goals, month: ShopOrder[], products: StockedProduct[], costs: Costs, now: number): Progress[] {
  const start = monthStart(now);
  const gone = (now - start) / DAY;
  const length = Math.round((monthStart(start + 32 * DAY) - start) / DAY);
  const { total } = statement(month, products, costs, gone);
  const ended = month.filter(isEnded).length;
  const list: Progress[] = [];
  if (goals.sales) {
    const target = goals.sales;
    const reach = (total.sales / gone) * length;
    const early = gone < EARLY_DAYS;
    const state = total.sales >= target || (!early && reach >= target) ? 'good' : early ? 'early' : 'behind';
    const daily = (target - total.sales) / Math.max(1, length - gone);
    const text = total.sales >= target ? `You reached it, with ${rupees(total.sales)} so far.`
      : early ? `${rupees(total.sales)} so far. It is too early in the month to say where it ends.`
      : `At this speed you reach ${rupees(reach)} by the end of the month.${state === 'behind' ? ` To reach your goal you need ${rupees(daily)} a day. So far it is ${rupees(total.sales / gone)}.` : ''}`;
    list.push({ goal: 'sales', label: GOALS.sales.label, target, now: total.sales, state, text, ...(!early && { reach }), gone: share(gone, length) });
  }
  const rate = (goal: 'margin' | 'returns' | 'arrived', now: number | null, better: 'up' | 'down', say: (value: number) => string) => {
    const target = goals[goal];
    if (target === null) return;
    const met = now !== null && (better === 'up' ? Math.round(now) >= target : Math.round(now) <= target);
    list.push({ goal, label: GOALS[goal].label, target, now, state: now === null ? 'early' : met ? 'good' : 'behind', text: now === null ? 'Nothing to count yet this month.' : say(Math.round(now)) });
  };
  rate('margin', total.sales ? share(total.profit, total.sales) : null, 'up', (value) => `₹${value} of every ₹100 is left this month.`);
  rate('returns', ended ? share(total.returns, ended) : null, 'down', (value) => `${value}% came back this month, or ${total.returns} of ${count(ended, 'parcel')}.`);
  rate('arrived', ended ? share(month.filter(({ status }) => status === 'delivered').length, ended) : null, 'up', (value) => `${value}% of ${count(ended, 'parcel')} arrived this month.`);
  return list;
}

/** The goals as one sentence for the AI apps, or an empty text. */
export const goalText = ({ sales, margin, returns, arrived }: Goals) => [
  sales && `${rupees(sales)} in sales a month`, margin && `₹${margin} left of every ₹100`, returns !== null && `at most ${returns}% of parcels coming back`, arrived && `${arrived}% of parcels arriving`,
].filter(Boolean).join(', ');
