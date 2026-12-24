import { describe, expect, it } from 'vitest';
import { maskContacts } from '../src/address.ts';
import { priceCart, PRODUCTS, productById } from '../src/catalogue.ts';
import { NEXT } from '../src/orders.ts';
import { sampleDay } from '../src/samples.ts';

const now = Date.parse('2026-12-24T12:00:00+05:30');

describe('sample orders', () => {
  it('gives the same orders for the same day', () => {
    expect(sampleDay('2026-11-02', 52, now)).toEqual(sampleDay('2026-11-02', 52, now));
  });
  it('marks every order as a sample, with a correct total and a possible history', () => {
    const orders = Array.from({ length: 60 }, (_, ago) => sampleDay(new Date(now - ago * 86_400_000).toISOString().slice(0, 10), ago, now)).flat();
    expect(orders.length).toBeGreaterThan(150);
    for (const order of orders) {
      expect(order.sample).toBe(true);
      expect(order.id).toMatch(/^SAMPLE-/);
      expect(order.total).toBe(priceCart(order.lines).total);
      expect(order.lines.every(({ id }) => productById(id))).toBe(true);
      expect(order.history.at(-1)!.status).toBe(order.status);
      const moves = order.history.slice(1).map((step, index) => [order.history[index].status, step.status]);
      // A sample can come back from the courier without a chat.
      for (const [from, to] of moves) expect(NEXT[from as 'new'].includes(to as 'new') || (from === 'shipped' && to === 'returned')).toBe(true);
    }
    expect(new Set(orders.map(({ id }) => id)).size).toBe(orders.length);
  });
  it('never dates a step in the future', () => {
    for (const order of [0, 1, 2].flatMap((ago) => sampleDay(`2026-12-${24 - ago}`, ago, now)).filter(({ at }) => at <= now)) {
      expect(Math.max(...order.history.map(({ at }) => at))).toBeLessThanOrEqual(now);
    }
  });
});

describe('orders', () => {
  it('uses the prices of the shop, and leaves out products it is not given', () => {
    const [first, second] = PRODUCTS;
    const { items, subtotal } = priceCart([{ id: first.id, qty: 2 }, { id: second.id, qty: 1 }], [{ ...first, price: 10 }]);
    expect(items).toHaveLength(1);
    expect(subtotal).toBe(20);
  });
  it('has no way out of a finished order', () => {
    expect([...NEXT.delivered, ...NEXT.returned, ...NEXT.cancelled]).toEqual([]);
  });
});

it('hides contact details in shop questions, but keeps the budget', () => {
  expect(maskContacts('gift under 3000, call 9876543210 or a@b.in')).toBe('gift under 3000, call [PHONE] or [EMAIL]');
});
