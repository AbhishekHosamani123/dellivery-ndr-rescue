import { describe, expect, it } from 'vitest';
import { explain, goalProblem, goalText, measure, partsOf, pointsOf, progress, suggestGoals, totalOf, type Measures } from '../src/score.ts';
import type { ShopOrder } from '../src/orders.ts';
import type { LiveProduct } from '../src/shop.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-12-25T12:00:00+05:30');
const products = [{ id: 'linen', name: 'Linen Shirt', kind: 'shirts', group: 'clothing', price: 1000, cost: 600, stock: 7, hidden: false }] as unknown as LiveProduct[];
const costs = { courier: 0, cash: 0, packing: 0, fixed: 0 };
let number = 0;
const order = (customer: string, daysAgo: number, more: Partial<ShopOrder> = {}): ShopOrder => ({
  id: `SH-${++number}`, at: now - daysAgo * DAY, name: 'Demo', city: 'Pune', customer, lines: [{ id: 'linen', qty: 1, price: 1000 }], subtotal: 1000, shipping: 0, codFee: 0, total: 1000,
  status: 'delivered', chat: null, awb: null, history: [{ status: 'new', at: now - daysAgo * DAY }, { status: 'packed', at: now - daysAgo * DAY + HOUR }, { status: 'delivered', at: now - daysAgo * DAY + 30 * HOUR }], sample: false, ...more,
});

const middle: Measures = { sales: 95, salesBefore: 100, profit: 19, arrived: 33, returned: 7, ended: 40, covered: 80, ending: 'Linen Shirt', customers: 10, again: 2, reviews: 10, stars: 3.75, quick: 29, packed: 40, waiting: 0 };
const score = (measures: Measures) => totalOf(pointsOf(partsOf(measures)))!;

describe('the score', () => {
  it('gives each part its points on a straight line', () => {
    // Half of the way in every part, so half of the points.
    expect(pointsOf(partsOf(middle))).toEqual({ sales: 10, profit: 10, deliveries: 8, stock: 8, loyalty: 5, reviews: 5, speed: 5 });
    expect(score(middle)).toBe(51);
  });
  it('goes from 0 to 100', () => {
    expect(score({ ...middle, sales: 200, profit: 100, arrived: 40, covered: 100, again: 9, stars: 5, quick: 40 })).toBe(100);
    expect(score({ ...middle, sales: 10, profit: -5, arrived: 1, covered: 0, again: 0, stars: 1, quick: 0, waiting: 4 })).toBe(0);
  });
  it('can only rise when a part gets better', () => {
    const better: [keyof Measures, number][] = [['sales', 1], ['profit', 1], ['arrived', 1], ['covered', 2], ['again', 1], ['stars', 0.1], ['reviews', 1], ['quick', 1], ['waiting', -1]];
    for (const [key, step] of better) {
      let last = -1;
      for (let measures: Measures = { ...middle, sales: 60, profit: 0, arrived: 20, covered: 40, again: 0, stars: 2, reviews: 1, quick: 10, waiting: 9 }, times = 0; times < 20; times++) {
        measures = { ...measures, [key]: Math.max(0, (measures[key] as number) + step) };
        if (key === 'sales') measures.profit = measures.sales / 5; // The same margin, or a rise in sales alone would lower it.
        expect(score(measures)).toBeGreaterThanOrEqual(last);
        last = score(measures);
      }
    }
  });
  it('leaves out what nobody can judge yet, instead of guessing', () => {
    const parts = partsOf({ ...middle, salesBefore: 0, reviews: 0, ended: 0 });
    expect(parts.filter(({ points }) => points === null).map(({ id }) => id)).toEqual(['sales', 'deliveries', 'reviews']);
    expect(totalOf(pointsOf(parts))).toBe(Math.round(((10 + 8 + 5 + 5) / 55) * 100));
    expect(totalOf({})).toBeNull();
  });
  it('says what moved it', () => {
    const before = pointsOf(partsOf(middle));
    expect(explain({ ...before, deliveries: 2, speed: 4 }, before)).toBe('Down 7 points. Most of it comes from Deliveries, with 6 points less.');
    expect(explain({ ...before, stock: 9 }, before)).toBe('Up 1 point. Most of it comes from Stock, with 1 point more.');
    expect(explain(before, before)).toBeNull();
    expect(explain({ ...before, reviews: 0 }, { ...before, reviews: null })).toBe('Down 5 points. Reviews counts differently now.');
  });
});

describe('what the score is made of', () => {
  it('reads the last 30 days as they were at that moment', () => {
    const orders = [order('a', 40), order('a', 3), order('b', 2, { status: 'returned', history: [{ status: 'new', at: now - 2 * DAY }, { status: 'packed', at: now - DAY + HOUR }, { status: 'returned', at: now - HOUR }] }), order('c', 1.5, { status: 'new', history: [{ status: 'new', at: now - 1.5 * DAY }] })];
    const today = measure({ orders, costs, products, reviews: [{ stars: 5, at: now - DAY }], waiting: 0, now });
    // Sold: the order of a, and the new one of c. The parcel of b came back and was packed late, and c still waits after a day.
    expect(today).toMatchObject({ sales: 2000, salesBefore: 1000, profit: 625, arrived: 1, returned: 1, ended: 2, customers: 2, again: 1, reviews: 1, stars: 5, quick: 1, packed: 3 });
    const dayBefore = measure({ orders, costs, products, reviews: [{ stars: 5, at: now - DAY }], waiting: 0, now: now - 2.5 * DAY });
    // At that moment only the parcel of a was on its way.
    expect(dayBefore).toMatchObject({ sales: 1000, arrived: 0, ended: 0, reviews: 0, quick: 1, packed: 1 });
  });
  it('counts how much of the next two weeks is in stock', () => {
    // 30 pieces in 30 days are 14 in two weeks, and 7 are there.
    const orders = [order('a', 3, { lines: [{ id: 'linen', qty: 30, price: 1000 }], subtotal: 30_000, total: 30_000 })];
    expect(measure({ orders, costs, products, reviews: [], waiting: 0, now })).toMatchObject({ covered: 50, ending: 'Linen Shirt' });
    expect(measure({ orders, costs, products: [{ ...products[0], stock: 14 }], reviews: [], waiting: 0, now })).toMatchObject({ covered: 100, ending: null });
  });
});

describe('goals', () => {
  const none = { sales: null, margin: null, returns: null, arrived: null };
  /** Noon on 25 December: 24.5 of 31 days are gone. */
  const month = [order('a', 3, { lines: [{ id: 'linen', qty: 49, price: 1000 }], subtotal: 49_000, total: 49_000 })];
  it('says where this month ends at the present speed', () => {
    const [behind] = progress({ ...none, sales: 70_000 }, month, products, costs, now);
    expect(behind).toMatchObject({ state: 'behind', now: 49_000, reach: 62_000 });
    expect(behind.text).toBe('At this speed you reach ₹62,000 by the end of the month. To reach your goal you need ₹3,231 a day. So far it is ₹2,000.');
    expect(progress({ ...none, sales: 60_000 }, month, products, costs, now)[0].state).toBe('good');
    expect(progress({ ...none, sales: 40_000 }, month, products, costs, now)[0].text).toBe('You reached it, with ₹49,000 so far.');
  });
  it('waits with a forecast in the first days', () => {
    const early = Date.parse('2026-12-02T12:00:00+05:30');
    expect(progress({ ...none, sales: 60_000 }, [order('a', 23.2)], products, costs, early)[0]).toMatchObject({ state: 'early', text: '₹1,000 so far. It is too early in the month to say where it ends.' });
  });
  it('checks the rates of this month', () => {
    const list = progress({ sales: null, margin: 45, returns: 5, arrived: 90 }, [...Array.from({ length: 9 }, () => order('a', 2)), order('b', 2, { status: 'returned' })], products, costs, now);
    // 9 × 400 − 175 = 3425 of 9000.
    expect(list.map(({ goal, state, text }) => [goal, state, text])).toEqual([
      ['margin', 'behind', '₹38 of every ₹100 is left this month.'], ['returns', 'behind', '10% came back this month, or 1 of 10 parcels.'], ['arrived', 'good', '90% of 10 parcels arrived this month.'],
    ]);
    expect(progress({ ...none, returns: 5 }, [], products, costs, now)[0]).toMatchObject({ state: 'early', now: null });
  });
  it('takes only sensible goals', () => {
    expect(goalProblem({ sales: 400_000, margin: 45, returns: 0, arrived: 100 })).toBeNull();
    expect(goalProblem(none)).toBeNull();
    expect(goalProblem({ ...none, sales: 10 })).toContain('monthly sales');
    expect(goalProblem({ ...none, margin: 'a lot' })).toContain('every ₹100');
    expect(goalProblem({ ...none, returns: 5.5 })).toContain('return rate');
  });
  it('suggests a little more than now, and puts goals into one sentence', () => {
    expect(suggestGoals({ ...middle, sales: 361_898, profit: 160_683 })).toEqual({ sales: 400_000, margin: 46, returns: 17, arrived: 84 });
    expect(goalText({ sales: 400_000, margin: null, returns: 0, arrived: 95 })).toBe('₹4,00,000 in sales a month, at most 0% of parcels coming back, 95% of parcels arriving');
    expect(goalText(none)).toBe('');
  });
});
