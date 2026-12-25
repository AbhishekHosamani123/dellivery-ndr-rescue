import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/catalogue.ts';
import { movers, salesChange, verdict } from '../src/dip.ts';
import type { OrderStatus, ShopOrder } from '../src/orders.ts';
import { cityDetail, cityName, cityRows, extraReturns, returnsReport } from '../src/parcels.ts';
import { COSTS, everyHundred, helps, profitPerDay, returnLoss, split, statement } from '../src/profit.ts';
import { sampleDay } from '../src/samples.ts';

const add = (numbers: number[]) => numbers.reduce((sum, number) => sum + number, 0);
/** A shirt for ₹1,000 that costs ₹500, and a bag for ₹300 that costs ₹200. */
const products = [{ id: 'shirt', name: 'Shirt', kind: 'shirt' as const, cost: 500 }, { id: 'bag', name: 'Bag', kind: 'bag' as const, cost: 200 }];
const costOf = (id: string) => products.find((product) => product.id === id)!.cost;
const PRICE = { shirt: 1000, bag: 300 };
const order = (items: Partial<Record<keyof typeof PRICE, number>>, status: OrderStatus = 'delivered', more: Partial<ShopOrder> & { paid?: 'test' } = {}): ShopOrder => {
  const lines = (Object.entries(items) as [keyof typeof PRICE, number][]).map(([id, qty]) => ({ id, qty, price: PRICE[id] }));
  const subtotal = add(lines.map(({ price, qty }) => price * qty));
  return { id: 'x', at: 0, name: 'Asha', city: 'Pune', lines, subtotal, shipping: 0, codFee: 15, total: subtotal + 15, status, chat: null, awb: null, history: [{ status, at: 0 }], sample: false, ...more };
};
const costs = { courier: 70, cash: 35, packing: 10, fixed: 3000 };
/** 180 days of made-up orders, to check that sums are exact with many numbers too. */
const now = Date.parse('2026-12-24T20:00:00+05:30');
const samples = Array.from({ length: 180 }, (_, ago) => sampleDay(new Date(now - ago * 86_400_000).toISOString().slice(0, 10), ago, now));
const real = PRODUCTS.map(({ id, name, kind, price }) => ({ id, name, kind, cost: Math.round(price * 0.55) }));

describe('profit', () => {
  const orders = [
    order({ shirt: 1, bag: 2 }, 'delivered', { discount: 160 }), // 1600 - 160 + 15 - 900 - 70 - 35 - 10 = 440
    order({ shirt: 1 }, 'returned'), // -175 - 10 = -185
    order({ bag: 1 }, 'cancelled'),
    order({ bag: 1 }, 'shipped', { shipping: 99, codFee: 0, paid: 'test' }), // Paid online: 300 + 99 - 200 - 70 - 10 = 119
  ];
  const result = statement(orders, products, costs, 30);
  it('goes from sales down to what is left', () => {
    expect(result.total).toEqual({ orders: 4, cancelled: 1, returns: 1, gross: 1900, discounts: 160, sales: 1740, fees: 114, cost: 1100, courier: 140, cash: 35, packing: 30, lost: 175, fixed: 3000, profit: 440 - 185 + 119 - 3000 });
    expect(statement(orders, products, costs, 7).total.fixed).toBe(700);
  });
  it('shares the discount and the costs of a parcel between its products', () => {
    // First parcel: 100 of the discount and 162 of the other costs go to the shirt, 60 and 98 to the bags.
    expect(result.products).toEqual([
      { id: 'bag', name: 'Bag', kind: 'bag', units: 3, sales: 840, profit: 102 + 119, returned: 0 },
      { id: 'shirt', name: 'Shirt', kind: 'shirt', units: 1, sales: 900, profit: 338 - 185, returned: 1 },
    ]);
  });
  it('adds up to the rupee, whichever way it is grouped', () => {
    const { total, products: rows, kinds, cities } = statement(samples.flat().map((one, index) => ({ ...one, discount: index % 3 ? 0 : Math.round(one.subtotal / 7) })), real, costs, 90);
    expect(total.sales).toBe(total.gross - total.discounts);
    expect(total.profit).toBe(total.sales + total.fees - total.cost - total.courier - total.cash - total.packing - total.lost - total.fixed);
    for (const list of [rows, kinds, cities]) {
      expect(add(list.map(({ profit }) => profit)) - total.fixed).toBe(total.profit);
      expect(add(list.map(({ sales }) => sales))).toBe(total.sales);
    }
  });
  it('gives each day its profit, and all days make the profit of the statement', () => {
    // 440 and -66 are left on the two days, and each day carries half of the ₹200 for two days.
    expect(profitPerDay([[orders[0]], orders.slice(1)], products, costs)).toEqual([340, -166]);
    const days = samples.slice(0, 7);
    expect(add(profitPerDay(days, real, { ...costs, fixed: 10_000 }))).toBe(statement(days.flat(), real, { ...costs, fixed: 10_000 }, 7).total.profit);
  });
  it('splits amounts without losing a rupee', () => {
    expect(split(100, [1, 1, 1])).toEqual([33, 34, 33]);
    expect(split(-70, [300, 100])).toEqual([-52, -18]);
    expect(split(5, [])).toEqual([]);
  });
  it('says where every ₹100 goes', () => {
    const { total } = statement(orders, products, { ...costs, fixed: 0 }, 30);
    // 1100 for products, 140 courier, 35 cash, 30 packing, 175 returns and 374 left are 1854 in all.
    expect(everyHundred(total)).toEqual([{ id: 'cost', rupees: 59 }, { id: 'courier', rupees: 8 }, { id: 'cash', rupees: 2 }, { id: 'packing', rupees: 2 }, { id: 'lost', rupees: 9 }, { id: 'profit', rupees: 20 }]);
    expect(add(everyHundred(result.total).map(({ rupees }) => rupees))).toBe(100);
  });
  it('knows what a return really costs', () => {
    // Delivered it would have left 1000 + 15 - 500 - 70 - 35 - 10 = 400. Now it is -185.
    expect(returnLoss(orders[1], costOf, costs)).toBe(585);
  });
  it('lists what would help most, the biggest first', () => {
    expect(helps(orders, products, costs, result)).toEqual([{ id: 'returns', count: 1, rupees: 293 }, { id: 'buying', count: 0, rupees: 55 }, { id: 'courier', count: 2, rupees: 20 }]);
    const costly = statement(orders, products, { ...costs, courier: 400 }, 30);
    // The bags now lose money: 440 - 330 and 119 - 330 are left of the two parcels.
    expect(helps(orders, products, { ...costs, courier: 400 }, costly).find(({ id }) => id === 'losing')).toMatchObject({ count: add(costly.products.map(({ profit }) => (profit < 0 ? 1 : 0))), rupees: -add(costly.products.map(({ profit }) => Math.min(0, profit))) });
  });
});

describe('cities', () => {
  it('writes a city always the same way', () => {
    expect([' new  delhi', 'PUNE', 'Navi-mumbai'].map(cityName)).toEqual(['New Delhi', 'Pune', 'Navi-Mumbai']);
  });
  it('counts what arrived on the first try, and compares with the time before', () => {
    const failed = (status: OrderStatus) => ({ history: [{ status: 'failed' as const, at: 0 }, { status, at: 0 }] });
    const rows = cityRows([order({ shirt: 1 }), order({ shirt: 1 }, 'delivered', failed('delivered')), order({ bag: 1 }, 'returned', failed('returned')), order({ bag: 1 }, 'new', { city: 'Agra' })], [order({ bag: 2 }), order({ bag: 1 }, 'delivered', { city: 'Kochi' })]);
    expect(rows[0]).toEqual({ city: 'Pune', orders: 3, sales: 2000, ended: 3, firstTry: 1, failed: 2, returned: 1, cancelled: 0, share: 2000 / 2300, ordersBefore: 1, salesBefore: 600, risky: false });
    expect(rows.map(({ city, orders, salesBefore }) => [city, orders, salesBefore])).toEqual([['Pune', 3, 600], ['Agra', 1, 0], ['Kochi', 0, 300]]);
  });
  it('marks a city only with enough returns, and clearly more than elsewhere', () => {
    expect(extraReturns({ returned: 3, ended: 5 }, { returned: 4, ended: 20 })).toBeCloseTo(8 / 9); // 3 of 5 here, 1 of 15 elsewhere.
    expect(extraReturns({ returned: 2, ended: 2 }, { returned: 2, ended: 20 })).toBe(0);
    expect(extraReturns({ returned: 3, ended: 5 }, { returned: 3, ended: 9 })).toBe(0);
    expect(extraReturns({ returned: 3, ended: 60 }, { returned: 9, ended: 80 })).toBe(0);
    // Elsewhere 10 of 134 came back, so 2 of 26 would be usual here. One more can be chance.
    expect(extraReturns({ returned: 3, ended: 26 }, { returned: 13, ended: 160 })).toBe(0);
    expect(extraReturns({ returned: 6, ended: 26 }, { returned: 16, ended: 160 })).toBeCloseTo(1 - (26 * 10) / 134 / 6);
  });
  it('shows best products, problems and pincodes of one city', () => {
    const to = { phone: '910000000000', email: null, address: 'Lane 1', pincode: '411001' };
    const detail = cityDetail([order({ shirt: 1, bag: 1 }, 'delivered', { to, discount: 130 }), order({ bag: 1 }, 'returned', { to, awb: 'A1', history: [{ status: 'failed', at: 0 }] })], { A1: 'ADDRESS_ISSUE' });
    expect(detail).toEqual({
      products: [{ id: 'shirt', units: 1, sales: 900 }, { id: 'bag', units: 1, sales: 270 }],
      problems: [{ id: 'ADDRESS_ISSUE', count: 1 }], pincodes: [{ pincode: '411001', orders: 2, returned: 1 }],
    });
  });
});

describe('returns', () => {
  const orders = [
    ...Array.from({ length: 3 }, (_, index) => order({ shirt: 1 }, 'returned', { city: 'Agra', awb: index ? null : 'A1' })), ...Array.from({ length: 2 }, () => order({ shirt: 1 }, 'delivered', { city: 'Agra' })),
    order({ shirt: 1, bag: 1 }, 'returned'), ...Array.from({ length: 14 }, () => order({ bag: 1 })), order({ bag: 1 }, 'new'),
  ];
  const report = returnsReport(orders, { A1: 'CUSTOMER_REFUSED' }, () => 585);
  it('adds up by city, product and reason', () => {
    expect(report.total).toEqual({ ended: 20, returned: 4, courier: 700, sales: 4300, loss: 2340 });
    expect(report.cities).toEqual([{ id: 'Agra', ended: 5, returned: 3, loss: 1755 }, { id: 'Pune', ended: 15, returned: 1, loss: 585 }]);
    expect(report.products).toEqual([{ id: 'shirt', ended: 6, returned: 4, loss: 1755 + 450 }, { id: 'bag', ended: 15, returned: 1, loss: 135 }]);
    expect(report.reasons).toEqual([{ id: '', ended: 3, returned: 3, loss: 1755 }, { id: 'CUSTOMER_REFUSED', ended: 1, returned: 1, loss: 585 }]);
  });
  it('names the three steps that would have saved most', () => {
    // Shirts: no other parcel came back, so all 2,205. Agra: 8/9 of 1,755. The refused parcel: all of it.
    expect(report.savings.map(({ kind, id, rupees }) => [kind, id, rupees])).toEqual([['product', 'shirt', 2205], ['city', 'Agra', 1560], ['reason', 'CUSTOMER_REFUSED', 585]]);
  });
});

describe('why sales changed', () => {
  const before = [order({ shirt: 1 }, 'returned'), order({ shirt: 2 })];
  const after = [order({ shirt: 1 }, 'delivered', { discount: 100 }), order({ bag: 4 }), order({ bag: 2 }, 'cancelled')];
  const change = salesChange(after, before);
  it('splits the change into steps that add up', () => {
    // One order more at the old average of 1,500. But 2,800 were ordered, not 4,500. Cancelled: 600. Not returned again: 1,000.
    expect(change.steps).toEqual([{ id: 'orders', rupees: 1500 }, { id: 'size', rupees: -1700 }, { id: 'discounts', rupees: -100 }, { id: 'cancelled', rupees: -600 }, { id: 'returned', rupees: 1000 }]);
    expect(change).toMatchObject({ change: 100, now: { sales: 2100 }, before: { sales: 2000 } });
  });
  it('adds up to the rupee for every week of the samples', () => {
    for (let week = 0; week < 24; week++) {
      const [is, was] = [samples.slice(week * 7, week * 7 + 7).flat(), samples.slice(week * 7 + 7, week * 7 + 14).flat()];
      const { change: total, steps } = salesChange(is, was);
      expect(add(steps.map(({ rupees }) => rupees))).toBe(total);
      expect(total).toBe(statement(is, real, COSTS, 7).total.sales - statement(was, real, COSTS, 7).total.sales);
    }
  });
  it('says it in one or two sentences', () => {
    expect(verdict(change, 7)).toBe('Sales went up by ₹100 (5%). The biggest reason is more orders (₹1,500). Smaller orders worked against it (₹1,700).');
    expect(verdict(salesChange(before, after), 7)).toBe('Sales went down by ₹100 (5%). The biggest reason is more returns (₹1,000). Bigger orders worked against it (₹1,133).');
    expect(verdict(salesChange(before, before), 30)).toBe('Sales are about the same as in the 30 days before: ₹2,000.');
    expect(verdict(salesChange(after, []), 30)).toContain('nothing to compare with yet');
  });
  it('finds what points the same way for each product', () => {
    const row = (id: string, units: number, sales: number, returned = 0) => ({ id, name: id, units, sales, profit: 0, returned });
    const [first, second, third, fourth] = movers([row('shirt', 4, 4400), row('bag', 30, 9000), row('belt', 12, 1200, 5), row('cap', 3, 300)], [row('shirt', 20, 20000), row('bag', 10, 3000, 2), row('belt', 24, 2400), row('cap', 4, 400)], {
      shirt: { price: [1000, 1100], out: [0, 5], views: [100, 70] }, bag: { price: [300, 300], out: [3, 0], views: null }, belt: { price: [100, 100], out: [0, 1], views: null }, cap: { price: [100, 100], out: [0, 0], views: [5, 1] },
    }, 7);
    expect(first).toMatchObject({ id: 'shirt', change: -15600, units: [20, 4], chance: false, causes: [{ id: 'out', was: 0, is: 5 }, { id: 'price', was: 1000, is: 1100 }, { id: 'views', was: 100, is: 70 }] });
    // Two pieces fewer came back. That is too little for 20 pieces more.
    expect(second).toMatchObject({ id: 'bag', change: 6000, causes: [{ id: 'out', was: 3, is: 0 }] });
    // Five of the 12 missing pieces came back. One day of 7 without stock explains fewer than 4 of them.
    expect(third).toMatchObject({ id: 'belt', change: -1200, causes: [{ id: 'returns', was: 0, is: 5 }] });
    expect(fourth).toMatchObject({ id: 'cap', change: -100, chance: true, causes: [] });
    const alone = (now: number) => movers([row('cap', now, now * 100)], [row('cap', 0, 0)], { cap: { price: [100, 100], out: [0, 0], views: null } }, 7)[0].chance;
    expect([alone(2), alone(4)]).toEqual([true, false]);
  });
});
