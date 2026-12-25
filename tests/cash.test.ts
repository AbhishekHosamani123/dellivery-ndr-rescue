import { describe, expect, it } from 'vitest';
import type { ShopOrder } from '../src/orders.ts';
import { cashDay, likelyMissing, payoutDays } from '../src/payouts.ts';

const at = (day: string) => Date.parse(`${day}T18:00:00+05:30`);
const order = (id: string, day: string, total: number, more: Partial<ShopOrder> = {}): ShopOrder => ({
  id, at: at(day), name: 'Asha', city: 'Pune', lines: [], subtotal: total, shipping: 0, codFee: 0, total, status: 'delivered', chat: null, awb: null,
  history: [{ status: 'new', at: at(day) - 90_000_000 }, { status: 'delivered', at: at(day) }], sample: false, ...more,
});
const NOW = at('2026-12-25');

describe('cash from the courier', () => {
  it('counts a parcel on the Indian day it was handed over', () => {
    expect(cashDay(order('A', '2026-12-10', 500))).toBe('2026-12-10');
    expect(cashDay(order('A', '2026-12-10', 500, { status: 'returned' }))).toBeNull();
    expect(cashDay(order('A', '2026-12-10', 500, { paid: 'test' }))).toBeNull();
  });
  it('knows when the money should arrive', () => {
    const days = payoutDays([order('A', '2026-12-24', 700), order('B', '2026-12-18', 500), order('C', '2026-12-18', 250), order('D', '2026-12-10', 900)], {}, 7, NOW);
    expect(days.map(({ day, orders, collected, due, state }) => [day, orders, collected, due, state])).toEqual([
      ['2026-12-24', 1, 700, '2026-12-31', 'soon'],
      ['2026-12-18', 2, 750, '2026-12-25', 'due'],
      ['2026-12-10', 1, 900, '2026-12-17', 'late'],
    ]);
  });
  it('compares what arrived with what was collected', () => {
    const list = [order('A', '2026-12-10', 500), order('B', '2026-12-10', 250)];
    expect(payoutDays(list, { '2026-12-10': 750 }, 7, NOW)[0]).toMatchObject({ state: 'paid', missing: 0 });
    expect(payoutDays(list, { '2026-12-10': 500 }, 7, NOW)[0]).toMatchObject({ state: 'short', missing: 250 });
  });
  it('shows made-up days as paid once they are due, and never a mixed day', () => {
    const made = (id: string, day: string) => order(id, day, 400, { sample: true });
    expect(payoutDays([made('S', '2026-12-10')], {}, 7, NOW)[0]).toMatchObject({ state: 'paid', sample: true });
    expect(payoutDays([made('S', '2026-12-22')], {}, 7, NOW)[0].state).toBe('soon');
    expect(payoutDays([made('S', '2026-12-10'), order('A', '2026-12-10', 100)], {}, 7, NOW)[0]).toMatchObject({ state: 'late', sample: false });
  });
  it('finds the orders the courier forgot', () => {
    const orders = [{ id: 'A', total: 500 }, { id: 'B', total: 250 }, { id: 'C', total: 320 }];
    expect(likelyMissing(orders, 250)).toEqual(['B']);
    expect(likelyMissing(orders, 570)).toEqual(['B', 'C']);
    expect(likelyMissing(orders, 99)).toEqual([]);
    expect(likelyMissing(orders, 0)).toEqual([]);
  });
});
