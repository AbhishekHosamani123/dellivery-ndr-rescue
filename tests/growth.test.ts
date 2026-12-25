import { describe, expect, it } from 'vitest';
import { PRODUCTS, priceCart } from '../src/catalogue.ts';
import { couponOff, fill, GROUPS, health, ideas, LEAST_MARGIN, messageProblem, money, people, productFor, RETURN_COST, safePercent } from '../src/growth.ts';
import type { ShopOrder } from '../src/orders.ts';
import { leftOut } from '../src/offers.ts';
import { sampleDay, sampleVisits } from '../src/samples.ts';

const DAY = 86_400_000;
const now = Date.parse('2026-12-24T12:00:00+05:30');
const products = PRODUCTS.map((product) => ({ ...product, stock: 20, hidden: false, cost: Math.round(product.price * 0.55) }));
const [first, second] = products;
const order = (customer: string, daysAgo: number, more: Partial<ShopOrder> = {}): ShopOrder => ({
  id: `SH-${customer}-${daysAgo}`, at: now - daysAgo * DAY, name: 'Asha Rao', city: 'Pune', customer, lines: [{ id: first.id, qty: 1, price: first.price }],
  subtotal: first.price, shipping: 0, codFee: 15, total: first.price + 15, status: 'delivered', chat: null, awb: null, history: [], sample: false, ...more,
});
const cart = (who: string, minutesAgo: number, checkout = false) => ({ who, name: 'Asha Rao', city: 'Pune', sample: false, lines: [{ id: second.id, qty: 1 }], at: now - minutesAgo * 60_000, checkout });
const groupsOf = (...input: [ShopOrder[], ReturnType<typeof cart>[]?]) => Object.fromEntries(people(input[0], input[1] ?? [], [], now).map(({ id, group }) => [id, group]));

describe('customer groups', () => {
  it('sorts people by how they buy', () => {
    const groups = groupsOf([order('one', 5), order('two', 5), order('two', 9), order('old', 70), ...[1, 2, 3, 4].map((day) => order('fan', day))]);
    expect(groups).toEqual({ one: 'once', two: 'repeat', old: 'sleeping', fan: 'best' });
  });
  it('finds left carts, but leaves people alone who are still shopping or have ordered since', () => {
    expect(groupsOf([order('bought', 0)], [cart('left', 30), cart('last-step', 30, true), cart('shopping', 2), cart('bought', 60), cart('long-ago', 60 * 24 * 9)]))
      .toEqual({ left: 'cart', 'last-step': 'checkout', shopping: null, bought: 'once', 'long-ago': null });
  });
  it('does not count returned and cancelled orders as bought', () => {
    const [person] = people([order('a', 3, { status: 'returned' }), order('a', 4, { status: 'cancelled' })], [], [], now);
    expect(person).toMatchObject({ orders: 0, spent: 0, group: null });
  });
  it('gives sample shoppers a spread of groups', () => {
    const orders = Array.from({ length: 180 }, (_, ago) => sampleDay(new Date(now - ago * DAY).toISOString().slice(0, 10), ago, now)).flat();
    const visits = sampleVisits('2026-12-24', now);
    const all = people(orders, visits.filter(({ kind }) => kind !== 'view').map((one) => ({ ...one, sample: true, checkout: one.kind === 'checkout' })), visits.filter(({ kind }) => kind === 'view').map((one) => ({ ...one, sample: true, product: one.lines[0].id, times: 3 })), now);
    for (const group of Object.keys(GROUPS)) expect(all.filter((person) => person.group === group).length, group).toBeGreaterThan(3);
    const names = new Map(all.map(({ id, name }) => [id, name]));
    expect(new Set(names.values()).size).toBe(names.size);
  });
});

describe('offers', () => {
  it('never allows a discount that leaves too little', () => {
    for (const cost of [100, 300, 500, 599]) {
      const percent = safePercent({ price: 599, cost });
      if (percent) expect((599 * (1 - percent / 100) - cost) / (599 * (1 - percent / 100))).toBeGreaterThanOrEqual(LEAST_MARGIN - 1e-9);
      expect((599 * (1 - (percent + 1) / 100) - cost) / (599 * (1 - (percent + 1) / 100))).toBeLessThan(cost ? LEAST_MARGIN : 2);
    }
    expect(safePercent({ price: 100, cost: 120 })).toBe(0);
  });
  it('leaves out products on which a coupon would lose money', () => {
    const result = couponOff(10, [{ product: first, qty: 2 }, { product: { ...second, cost: second.price }, qty: 1 }]);
    expect(result).toEqual({ discount: Math.round(first.price / 10) * 2, without: [second.name] });
  });
  it('takes the discount off the total only', () => {
    const { subtotal, discount, total, shipping, codFee } = priceCart([{ id: first.id, qty: 1 }], products, () => 50);
    expect([subtotal, discount, total]).toEqual([first.price, 50, first.price - 50 + shipping + codFee]);
  });
  it('offers what the person left, and never another product in its place', () => {
    const [person] = people([], [cart('left', 30)], [], now);
    expect(productFor(person, products, {})!.id).toBe(second.id);
    const gone = productFor(person, products.map((one) => (one.id === second.id ? { ...one, stock: 0 } : one)), {});
    expect(gone!.id).toBe(second.id);
    expect(leftOut({ resting: false, out: false, channels: ['shop'], product: gone, percent: 5 })).toBe('soldout'); // The message says “your product”.
  });
  it('checks and fills in messages', () => {
    for (const { message } of Object.values(GROUPS)) expect(messageProblem(message)).toBeNull();
    expect(messageProblem('Hi {name}')).toContain('{product}');
    expect(messageProblem('{product} {offer} {code} {phone}')).toContain('{phone}');
    const values = { product: 'Bag', offer: '10%', code: 'A-1', until: '3 January' };
    expect(fill('Hi {name}, {offer} off {product}: {code}, {until}', { ...values, name: 'Asha Rao' })).toBe('Hi Asha, 10% off Bag: A-1, 3 January');
    expect(fill('Hi {name}', { ...values, name: 'Demo Customer' })).toBe('Hi there');
  });
});

describe('ideas and money', () => {
  it('suggests stock before it runs out, and a lower price for what does not sell', () => {
    const list = ideas([{ ...first, stock: 2 }, { ...second, stock: 30 }, { ...products[2], stock: 0, hidden: true }], { [first.id]: 10 });
    expect(list.map(({ kind, product, then }) => [kind, product, then])).toEqual(expect.arrayContaining([['stock', first.id, 15], ['price', second.id, Math.round(second.price * 0.9)]]));
    expect(list).toHaveLength(2);
  });
  it('adds up profit, discounts and returns', () => {
    const { total, products: rows } = money([order('a', 1, { discount: 50 }), order('b', 1, { status: 'returned' }), order('c', 1, { status: 'cancelled' })], products);
    expect(total).toMatchObject({ sales: first.price - 50, discounts: 50, returns: 1, cancelled: 1, lost: RETURN_COST, profit: first.price - 50 - first.cost - RETURN_COST });
    expect(rows).toEqual([expect.objectContaining({ id: first.id, units: 1, returned: 1 })]);
  });
  it('scores an empty shop without failing', () => {
    const { score, parts } = health({ sales: 0, salesBefore: 0, delivered: 0, ended: 0, profit: 0, products: 0, low: 0, customers: 0, returning: 0 });
    expect(Number.isFinite(score)).toBe(true);
    expect(parts.every((part) => part.score >= 0 && part.score <= 100)).toBe(true);
  });
});
