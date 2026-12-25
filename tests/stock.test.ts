import { describe, expect, it } from 'vitest';
import { addDays, advice, bandOf, demand, lookBack, plan, range, weekPattern, type SalesDay } from '../src/restock.ts';
import type { ShopOrder } from '../src/orders.ts';
import { shelves } from '../src/stocklog.ts';

const today = '2026-12-25';
/** Days up to today, oldest first. */
const days = (sold: number[], out: (index: number) => boolean = () => false): SalesDay[] => sold.map((number, index) => ({ date: addDays(today, index - sold.length + 1), sold: number, out: out(index) }));
const each = (count: number, sold: number) => Array.from({ length: count }, () => sold);
const FLAT = each(7, 1);
const item = { stock: 20, price: 100, coming: [], perDay: 1, trend: 1, seen: 56, quiet: false, lead: 7, safety: 3 };

describe('how much a product sells', () => {
  it('is the pieces of 8 weeks for each day', () => {
    expect(demand(days(each(56, 1)))).toEqual({ perDay: 1, trend: 1, seen: 56, quiet: false });
  });
  it('follows a trend, but by 30% at most', () => {
    const { perDay, trend } = demand(days([...each(28, 0), ...each(28, 1)]));
    expect(trend).toBe(1.3);
    expect(perDay).toBeCloseTo(0.65); // Half a piece a day, and 30% more.
  });
  it('does not call two or three pieces a trend', () => {
    const { trend } = demand(days([...each(27, 0), 1, ...each(25, 0), 1, 1, 1]));
    expect(trend).toBeCloseTo(13 / 11);
  });
  it('leaves out the days on which nobody could buy', () => {
    expect(demand(days([...each(28, 1), ...each(28, 0)], (index) => index >= 28))).toMatchObject({ perDay: 1, trend: 1, quiet: false });
  });
  it('knows a product that nobody buys, but gives a new one time', () => {
    expect(demand(days(each(56, 0)))).toMatchObject({ perDay: 0, quiet: true });
    expect(demand(days(each(5, 0))).quiet).toBe(false);
  });
  it('takes the busy weekdays from the whole shop', () => {
    // In one week 45 pieces on Saturday and 10 on every other day, so 15 on average. 10 are added to both sides: 55 / 25 and 20 / 25.
    const week = weekPattern([45, 10, 10, 10, 10, 10, 10].map((sold, index) => ({ date: addDays('2026-12-19', index), sold })));
    expect(week.map((factor) => factor.toFixed(2))).toEqual(['0.80', '0.80', '0.80', '0.80', '0.80', '0.80', '2.20']);
  });
  it('gives a wider range when it has seen less', () => {
    expect(range(30, 56)).toEqual({ low: 21, high: 39 });
    expect(range(30, 5)).toEqual({ low: 11, high: 49 });
    expect(range(0, 0)).toEqual({ low: 0, high: 0 });
  });
  it('checks its own estimate from 4 weeks ago', () => {
    expect(lookBack([days(each(84, 1)), days([...each(56, 1), ...each(28, 0)])])).toEqual({ expected: 56, sold: 28, inside: 1, products: 2 });
  });
});

describe('the restock plan', () => {
  it('counts back from the day it runs out', () => {
    // 20 pieces last 20 days. The supplier needs 7, and 3 are kept to be safe: 10 days are left to order.
    // On day 7 there are 13 pieces, and they must last until day 40 (7 + 3 + 30): 33 - 13 = 20.
    expect(plan(item, FLAT, today, 30)).toMatchObject({ days: 20, need: 'soon', by: '2027-01-04', pieces: 20, risk: 0, sells: { expected: 30, low: 21, high: 39 } });
  });
  it('says what is lost when the order comes too late', () => {
    // Sold out after 5 days, and new stock takes 7: two days without sales. Then 33 days have to be covered.
    expect(plan({ ...item, stock: 5 }, FLAT, today, 30)).toMatchObject({ days: 5, need: 'now', by: today, pieces: 33, risk: 200 });
  });
  it('counts what is on the way', () => {
    const waiting = plan({ ...item, stock: 0, coming: [{ pieces: 50, due: '2026-12-29' }] }, FLAT, today, 30);
    expect(waiting).toMatchObject({ days: 0, need: 'enough', by: '2027-02-06', pieces: 0 }); // It arrives on day 4 and lasts until day 53.
    expect(waiting.left.slice(3, 6)).toEqual([0, 49, 48]);
  });
  it('expects a late delivery tomorrow', () => {
    expect(plan({ ...item, stock: 0, coming: [{ pieces: 10, due: '2026-12-20' }] }, FLAT, today, 30).left[1]).toBe(9);
  });
  it('sells more on busy weekdays', () => {
    // The 25th is a Friday. Saturday and Sunday take 2 pieces each, so 5 pieces are gone on Tuesday, not on Wednesday.
    expect(plan({ ...item, stock: 5 }, [2, 1, 1, 1, 1, 1, 2], today, 30).days).toBe(3);
    expect(plan({ ...item, stock: 5 }, FLAT, today, 30).days).toBe(5);
  });
  it('calls stock that does not move too much', () => {
    expect(plan({ ...item, stock: 121 }, FLAT, today, 30).need).toBe('much');
    expect(plan({ ...item, stock: 120 }, FLAT, today, 30).need).toBe('enough');
    expect(plan({ ...item, stock: 3, quiet: true, perDay: 0.01 }, FLAT, today, 30).need).toBe('much');
    expect(plan({ ...item, stock: 0, quiet: true, perDay: 0 }, FLAT, today, 30)).toMatchObject({ need: 'enough', pieces: 0, by: null });
  });
  it('gives an early and a late day', () => {
    // 1.28 × √(15 + 15² / 56) = 5.6, so up to 20.6 pieces may be sold by day 15. And 1.28 × √(29 + 29² / 56) = 8.5, so at least 20.5 by day 29.
    expect(plan(item, FLAT, today, 30)).toMatchObject({ early: 15, late: 29 });
  });
});

describe('advice', () => {
  const product = { price: 1000, cost: 500, coming: [] };
  it('gives one next step', () => {
    expect(advice(product, { need: 'soon', pieces: 24, by: '2027-01-03' })).toEqual({ do: 'order', pieces: 24, by: '2027-01-03' });
    expect(advice(product, { need: 'enough', pieces: 0, by: '2027-02-03' })).toEqual({ do: 'fine' });
    expect(advice({ ...product, coming: [{ pieces: 5, due: '2027-01-09' }, { pieces: 4, due: '2027-01-02' }] }, { need: 'enough', pieces: 0, by: null })).toEqual({ do: 'wait', pieces: 9, due: '2027-01-02' });
  });
  it('lowers a price only when enough is left on each sale', () => {
    expect(advice(product, { need: 'much', pieces: 0, by: null })).toEqual({ do: 'cheaper', price: 900 });
    expect(advice({ ...product, cost: 800 }, { need: 'much', pieces: 0, by: null })).toEqual({ do: 'stop' });
  });
  it('sorts products into bands by the days they last', () => {
    expect([[0, 0], [5, 6], [5, 7], [5, 14], [5, 15], [5, 45], [5, 46], [5, 120], [5, 121], [5, null]].map(([stock, last]) => bandOf(stock!, last)))
      .toEqual(['out', 'week', 'two', 'two', 'month', 'month', 'quarter', 'quarter', 'long', 'long']);
  });
});

describe('stock on past days', () => {
  const at = (time: string) => Date.parse(`2026-12-${time}+05:30`);
  const order = (time: string, qty: number, status: ShopOrder['status'] = 'delivered') => ({ at: at(time), status, lines: [{ id: 'tee', qty, price: 100 }] }) as ShopOrder;
  const dates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', today];
  it('goes back from the stock of now', () => {
    // The log began on the 23rd at noon. Then 5 pieces came, and 2 were sold on the 25th, so 3 are left. Before that, only the order of the 22nd is known.
    const log = { since: at('23T12:00:00'), moves: [{ at: at('23T15:00:00'), product: 'tee', change: 5 }, { at: at('25T09:00:00'), product: 'tee', change: -2 }] };
    const { tee } = shelves([{ id: 'tee', stock: 3, from: '2026-12-01' }], [order('22T10:00:00', 4), order('22T11:00:00', 9, 'returned'), order('25T09:00:00', 2)], log, dates, 4);
    expect(tee.map(({ stock }) => stock)).toEqual([4, 0, 5, 5, 3]);
    expect(tee.map(({ sold }) => sold)).toEqual([0, 4, 0, 0, 2]);
    expect(tee.map(({ low }) => low)).toEqual([true, true, true, false, true]);
    expect(tee.map(({ guess }) => guess)).toEqual([true, true, false, false, false]);
  });
  it('calls a day sold out only when there was nothing all day', () => {
    const log = { since: at('01T00:00:00'), moves: [{ at: at('22T10:00:00'), product: 'tee', change: -1 }, { at: at('25T09:00:00'), product: 'tee', change: 6 }] };
    const { tee } = shelves([{ id: 'tee', stock: 6, from: '2026-12-22' }], [], log, dates, 4);
    expect(tee.map(({ date, out }) => [date.slice(8), out])).toEqual([['22', false], ['23', true], ['24', true], ['25', false]]);
  });
});
