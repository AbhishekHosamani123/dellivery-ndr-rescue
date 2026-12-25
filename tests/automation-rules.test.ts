import { describe, expect, it } from 'vitest';
import type { ShopOrder } from '../src/orders.ts';
import { did, fresh, readSettings, replay, RULE_IDS, RULES, safePrice, startMode, startSettings, type Facts, type Found, type RuleId } from '../src/rules.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-12-24T12:00:00+05:30');

let made = 0;
function order(values: Partial<ShopOrder> & { ago?: number } = {}): ShopOrder {
  const { ago = 0, ...rest } = values;
  const at = now - ago;
  const id = `SH-${++made}`;
  return { id, at, name: 'Asha Rao', city: 'Pune', lines: [{ id: 'linen-shirt', qty: 1, price: 600 }], subtotal: 600, shipping: 0, codFee: 0, total: 600, status: 'new', chat: null, awb: id, history: [{ status: rest.status ?? 'new', at }], sample: false, ...rest };
}
const shirt = { id: 'linen-shirt', name: 'White Linen Shirt', price: 600, cost: 300, stock: 20, hidden: false };
const facts = (values: Partial<Facts> = {}): Facts => ({ now, orders: [], products: [shirt], moves: [], assigned: [], team: [], failed: [], left: [], leftMost: 0, reach: [], reviews: [], off: [], ...values });
const find = (id: RuleId, values: Partial<Facts>, set = startSettings(id)) => RULES[id].find(facts(values), set);

describe('the library of rules', () => {
  it('switches only alerts on at the start', () => {
    const on = RULE_IDS.filter((id) => startMode(id) !== 'off');
    expect(on).toEqual(['order-waits', 'city-returns', 'few-left', 'bad-review', 'sales-fell', 'goal']);
    expect(on.every((id) => RULES[id].tells)).toBe(true);
  });

  it('shows each setting in its sentence, and starts within the limits', () => {
    for (const id of RULE_IDS) {
      const { when, then, settings } = RULES[id];
      const shown = [...`${when} ${then}`.matchAll(/\{(\w+)\}/g)].map(([, key]) => key);
      expect(shown.sort()).toEqual(Object.keys(settings).sort());
      for (const { least, most, start } of Object.values(settings)) expect(start >= least && start <= most).toBe(true);
    }
  });

  it('checks new settings', () => {
    expect(readSettings('order-waits', { hours: 12, other: 1 }, { hours: 24 })).toEqual({ hours: 12 });
    expect(readSettings('order-waits', { hours: 1 }, { hours: 24 })).toMatch(/2 to 72/);
    expect(readSettings('order-waits', { hours: 2.5 }, { hours: 24 })).toMatch(/whole number/);
    expect(readSettings('order-waits', { hours: 'x' }, { hours: 24 })).toMatch(/whole number/);
  });

  it('tells what was done in the past tense', () => {
    expect(did('Give order SH-1 to Ravi')).toBe('Gave order SH-1 to Ravi');
    expect(did('Put the shirt back on sale')).toBe('Put the shirt back on sale');
  });
});

describe('what the rules find', () => {
  it('tells about late orders once, and again when one more is late', () => {
    const [old, late, young] = [order({ ago: 50 * HOUR }), order({ ago: 25 * HOUR }), order({ ago: 2 * HOUR })];
    const [found, more] = find('order-waits', { orders: [old, late, young] });
    expect(found).toMatchObject({ thing: late.id, what: '2 orders wait to be packed', why: 'The oldest has waited 2 days.' });
    expect(more).toBeUndefined();
    expect(find('order-waits', { orders: [young, order({ ago: 50 * HOUR, status: 'packed' })] })).toEqual([]);
  });

  it('gives orders to the person with the fewest, up to the most', () => {
    const orders = [1, 2, 3].map((hours) => order({ ago: hours * HOUR }));
    const team = [{ id: 'a', name: 'Asha', open: 1 }, { id: 'r', name: 'Ravi', open: 0 }];
    const found = find('share-orders', { orders, team }, { minutes: 30, most: 2 });
    expect(found.map(({ act }) => act)).toEqual([
      { do: 'assign', order: orders[0].id, member: 'r' }, { do: 'assign', order: orders[1].id, member: 'a' }, { do: 'assign', order: orders[2].id, member: 'r' },
    ]);
    expect(find('share-orders', { orders, team: [{ id: 'a', name: 'Asha', open: 2 }] }, { minutes: 30, most: 2 })).toEqual([]);
    expect(find('share-orders', { orders, team, assigned: orders.map(({ id }) => id) })).toEqual([]);
  });

  it('asks for a call only before a big order is packed', () => {
    const orders = [order({ total: 3000 }), order({ total: 2999 }), order({ total: 9000, status: 'packed' })];
    expect(find('big-order', { orders }).map(({ thing }) => thing)).toEqual([orders[0].id]);
  });

  it('starts a rescue chat when nobody has written in time', () => {
    const failed = [{ awb: 'SH-9', at: now - 31 * 60_000 }, { awb: 'SH-8', at: now - 10 * 60_000 }];
    expect(find('rescue', { failed }).map(({ act }) => act)).toEqual([{ do: 'rescue', awb: 'SH-9' }]);
  });

  it('names a city from which many parcels come back', () => {
    const orders = ['returned', 'returned', 'delivered', 'delivered', 'delivered'].map((status) => order({ status: status as 'returned', city: 'Pune', ago: DAY }));
    expect(find('city-returns', { orders })[0]).toMatchObject({ thing: 'pune', why: '2 of 5 in 30 days.' });
    expect(find('city-returns', { orders: orders.slice(0, 4) })).toEqual([]);
  });

  it('tells about few pieces, and again when none are left', () => {
    expect(find('few-left', { products: [{ ...shirt, stock: 5 }] })[0]).toMatchObject({ thing: 'linen-shirt', what: 'White Linen Shirt: only 5 left' });
    expect(find('few-left', { products: [{ ...shirt, stock: 0 }] })[0]).toMatchObject({ thing: 'linen-shirt out', what: 'White Linen Shirt is sold out' });
    expect(find('few-left', { products: [{ ...shirt, stock: 6 }, { ...shirt, stock: 0, hidden: true }] })).toEqual([]);
  });

  it('counts how long the stock lasts', () => {
    const orders = [order({ lines: [{ id: 'linen-shirt', qty: 30, price: 600 }] }), order({ status: 'returned', lines: [{ id: 'linen-shirt', qty: 90, price: 600 }] })];
    expect(find('order-more', { orders, products: [{ ...shirt, stock: 9 }] })[0]).toMatchObject({ why: '9 left and 30 sold in 30 days. That lasts 9 days.', act: { title: 'Order more of White Linen Shirt', days: 9 } });
    expect(find('order-more', { orders, products: [{ ...shirt, stock: 10 }] })).toEqual([]);
  });

  it('puts back on sale only what it took off itself', () => {
    expect(find('sold-out', { products: [{ ...shirt, stock: 0 }] })[0].act).toEqual({ do: 'sale', product: 'linen-shirt', on: false });
    const back = { products: [{ ...shirt, stock: 4, hidden: true }] };
    expect(find('sold-out', { ...back, off: ['linen-shirt'] })[0].act).toEqual({ do: 'sale', product: 'linen-shirt', on: true });
    expect(find('sold-out', back)).toEqual([]);
  });

  it('never makes a slow product cheaper than the safe price', () => {
    const orders = [order({ ago: 40 * DAY })];
    const price = (values: object) => find('slow', { orders, products: [{ ...shirt, ...values }] })[0]?.act;
    expect(price({})).toEqual({ do: 'price', product: 'linen-shirt', from: 600, to: 570 });
    expect(safePrice(500)).toBe(589);
    expect(price({ cost: 500 })).toEqual({ do: 'price', product: 'linen-shirt', from: 600, to: 589 });
    expect(price({ cost: 510 })).toBeUndefined();
    expect(price({ stock: 4 })).toBeUndefined();
    expect(price({ since: now - 10 * DAY })).toBeUndefined();
    expect(find('slow', { orders: [order({ ago: 5 * DAY })] })).toEqual([]);
  });

  it('prepares an offer that the products can afford', () => {
    const left = [5, 6, 7, 1].map((hours) => now - hours * HOUR);
    expect(find('left-checkout', { left, leftMost: 20 })[0]).toMatchObject({ act: { do: 'offer', percent: 5 }, why: '3 shoppers went away at the last step.' });
    expect(find('left-checkout', { left, leftMost: 3 })[0].act).toEqual({ do: 'offer', percent: 3 });
    expect(find('left-checkout', { left, leftMost: 0 })).toEqual([]);
    expect(find('left-checkout', { left: left.slice(1), leftMost: 20 })).toEqual([]);
  });

  it('asks for a review after some days, but not weeks later', () => {
    const orders = [2, 3, 9, 10].map((days) => order({ status: 'delivered', ago: days * DAY }));
    const reach = orders.map(({ id }) => ({ order: id, product: 'linen-shirt', by: 'WhatsApp' }));
    expect(find('ask-review', { orders, reach }).map(({ thing }) => thing)).toEqual([orders[1].id, orders[2].id]);
  });

  it('adds a task for a bad review', () => {
    const reviews = [{ id: 1, product: 'linen-shirt', stars: 1, at: now }, { id: 2, product: 'linen-shirt', stars: 3, at: now }, { id: 3, product: 'linen-shirt', stars: 1, at: now - 8 * DAY }];
    const found = find('bad-review', { reviews });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ what: '1 star for White Linen Shirt', act: { do: 'task' } });
  });

  it('compares two full weeks', () => {
    const week = (from: number, count: number) => Array.from({ length: count }, (_, index) => order({ ago: (from + index) * DAY }));
    expect(find('sales-fell', { orders: [...week(8, 6), ...week(1, 3)] })[0]).toMatchObject({ what: 'Sales fell by 50% in a week', link: 'dip' });
    expect(find('sales-fell', { orders: [...week(8, 6), ...week(1, 5)] })).toEqual([]);
    expect(find('sales-fell', { orders: week(8, 4) })).toEqual([]);
  });

  it('tells when the month passes the goal', () => {
    const orders = [order({ ago: 2 * DAY, subtotal: 900, discount: 100 }), order({ ago: 40 * DAY, subtotal: 5000 }), order({ status: 'returned', subtotal: 5000 })];
    expect(find('goal', { orders }, { amount: 800 })[0]).toMatchObject({ thing: '2026-12', why: '₹800 so far, from 1 order.' });
    expect(find('goal', { orders }, { amount: 801 })).toEqual([]);
  });
});

describe('the pause and the limit of a day', () => {
  const found = (thing: string): Found => ({ thing, what: 'Take it off sale', why: '', link: '' });
  const before = (thing: string, ago: number, state: 'waiting' | 'done' | 'refused' | 'undone' = 'done') => ({ thing, at: now - ago, state });

  it('leaves the same thing alone within the pause', () => {
    expect(fresh('few-left', [found('a')], [before('a', 6 * DAY)], now)).toEqual([]);
    expect(fresh('few-left', [found('a'), found('b')], [before('a', 8 * DAY), before('b', DAY)], now).map(({ thing }) => thing)).toEqual(['a']);
  });

  it('waits for an answer, and respects a no for 30 days', () => {
    expect(fresh('sold-out', [found('a')], [before('a', 90 * DAY, 'waiting')], now)).toEqual([]);
    for (const state of ['refused', 'undone'] as const) {
      expect(fresh('sold-out', [found('a')], [before('a', 29 * DAY, state)], now)).toEqual([]);
      expect(fresh('sold-out', [found('a')], [before('a', 31 * DAY, state)], now)).toHaveLength(1);
    }
  });

  it('stops at the daily limit, which starts again at midnight in India', () => {
    const many = Array.from({ length: 30 }, (_, index) => found(`p${index}`));
    expect(fresh('few-left', many, [], now)).toHaveLength(RULES['few-left'].daily);
    expect(fresh('few-left', many, [before('x', HOUR), before('y', 13 * HOUR)], now)).toHaveLength(RULES['few-left'].daily - 1);
  });
});

describe('trying a rule on the last 30 days', () => {
  it('sees each order as it was at that time', () => {
    const packedLate = order({ ago: 10 * DAY, status: 'delivered', history: [{ status: 'new', at: now - 10 * DAY }, { status: 'packed', at: now - 8 * DAY }, { status: 'delivered', at: now - 5 * DAY }] });
    const past = replay('order-waits', { hours: 24 }, facts({ orders: [packedLate] }));
    expect(past).toHaveLength(1);
    expect(past[0].at - packedLate.at).toBeGreaterThanOrEqual(DAY);
    expect(replay('order-waits', { hours: 72 }, facts({ orders: [packedLate] }))).toEqual([]);
  });

  it('works out the stock of that time, and the sale that the rule itself changed', () => {
    const moves = [{ at: now - 20 * DAY, product: 'linen-shirt', change: -3 }, { at: now - 10 * DAY, product: 'linen-shirt', change: 20 }];
    const past = replay('sold-out', { pieces: 0 }, facts({ moves }));
    expect(past.map(({ act }) => act)).toEqual([{ do: 'sale', product: 'linen-shirt', on: false }, { do: 'sale', product: 'linen-shirt', on: true }]);
    expect(past.map(({ at }) => Math.round((now - at) / DAY))).toEqual([20, 10]);
  });

  it('lowers a price once a week and stops at the safe price', () => {
    const past = replay('slow', { days: 120, percent: 5 }, facts({ orders: [order({ ago: 90 * DAY })], products: [{ ...shirt, cost: 450 }] }));
    expect(past.map(({ act }) => act && 'to' in act && act.to)).toEqual([570, 542, 530]);
  });

  it('changes nothing in the facts it was given', () => {
    const given = facts({ orders: [order({ ago: 3 * DAY })], team: [{ id: 'r', name: 'Ravi', open: 0 }] });
    const copy = structuredClone(given);
    replay('share-orders', startSettings('share-orders'), given);
    expect(given).toEqual(copy);
  });
});
