import { describe, expect, it } from 'vitest';
import { daysStart, istDate } from '../src/dates';
import { bestWindows, customersOf, daysToSecond, due, duration, indianHour, months, path, pathByProduct, pathReport, repeatReport, salesFromRepeat, searchReport, sources, timeReport, timeToOrder, visits, weakest, week, type EventKind, type ShopEvent, type Shopper } from '../src/insights';
import type { ShopOrder } from '../src/orders';
import { sampleDay, sampleSteps, sampleVisits } from '../src/samples';
import { insightsTools } from '../src/tools/insights';
import { toolbox } from '../src/tools/kit';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ist = (time: string) => Date.parse(`${time}+05:30`);

const step = (who: string, kind: EventKind, at = 0, more: Partial<ShopEvent> = {}): ShopEvent => ({ at, who, kind, product: null, text: null, found: null, sample: false, ...more });
const order = (customer: string, at: number, more: Partial<ShopOrder> = {}): ShopOrder => ({
  id: `${customer}-${at}`, at, name: customer, city: 'Pune', customer, lines: [{ id: 'linen-shirt', qty: 1, price: 1000 }], subtotal: 1000, discount: 0, shipping: 0, codFee: 0, total: 1000,
  status: 'delivered', chat: null, awb: null, history: [], sample: false, ...more,
});

describe('Visits', () => {
  it('starts a new visit after half an hour without a step', () => {
    const all = visits([step('a', 'visit', 0), step('b', 'visit', 5 * MINUTE), step('a', 'view', 29 * MINUTE), step('a', 'cart', 58 * MINUTE), step('a', 'visit', 88 * MINUTE)]);
    expect(all.map(({ who, start, end, steps, again }) => [who, start / MINUTE, end / MINUTE, steps.length, again])).toEqual([['a', 0, 58, 3, false], ['b', 5, 5, 1, false], ['a', 88, 88, 1, true]]);
  });
});

describe('The path to an order', () => {
  it('counts each person once, as far as they came', () => {
    expect(path([step('a', 'visit'), step('a', 'visit'), step('b', 'visit'), step('b', 'view'), step('b', 'view'), step('c', 'search')])).toEqual([3, 1, 0, 0, 0]);
    expect(path([])).toEqual([0, 0, 0, 0, 0]);
  });
  it('also counts the steps that someone skipped, so no step is larger than the one before', () => {
    expect(path([step('a', 'order'), step('b', 'cart')])).toEqual([2, 2, 2, 1, 1]);
  });
  it('finds the step whose share fell most, and leaves small changes alone', () => {
    expect(weakest([1000, 500, 150, 60, 40], [1000, 500, 150, 100, 67])).toBe(3);
    expect(weakest([1000, 480, 150, 100, 67], [1000, 500, 150, 100, 67])).toBeNull();
    expect(weakest([10, 5, 1, 0, 0], [10, 6, 2, 1, 1])).toBeNull();
    expect(weakest([1000, 500, 150, 100, 67], [0, 0, 0, 0, 0])).toBeNull();
  });
  it('shows the path of each product, and marks what many look at and hardly anyone buys', () => {
    const people = (count: number, name: string, kind: EventKind, product: string) => Array.from({ length: count }, (_, index) => step(`${name}${index}`, kind, 0, { product }));
    const rows = pathByProduct([...people(40, 'a', 'view', 'shirt'), ...people(12, 'a', 'cart', 'shirt'), ...people(10, 'a', 'order', 'shirt'), ...people(50, 'b', 'view', 'jacket'), ...people(5, 'c', 'view', 'belt'), step('d', 'search', 0, { text: 'belt' })]);
    expect(rows).toEqual([
      { id: 'jacket', looked: 50, added: 0, ordered: 0, usual: 5, stuck: true },
      { id: 'shirt', looked: 40, added: 12, ordered: 10, usual: 4, stuck: false },
      { id: 'belt', looked: 5, added: 0, ordered: 0, usual: 1, stuck: false },
    ]);
  });
  it('measures the time from the first look at a product to its order', () => {
    const shirt = { product: 'shirt' };
    const steps = [step('a', 'view', 0, shirt), step('a', 'view', HOUR, { product: 'belt' }), step('a', 'view', 2 * HOUR, shirt), step('a', 'order', 3 * HOUR, shirt), step('b', 'order', 4 * HOUR, shirt), step('a', 'view', 5 * HOUR, shirt), step('a', 'order', 5.5 * HOUR, shirt)];
    expect(timeToOrder(steps, 0)).toEqual({ half: 3 * HOUR, slow: 3 * HOUR, groups: [
      { label: 'Within an hour', count: 1 }, { label: 'Within a day', count: 1 }, { label: '1 to 3 days', count: 0 }, { label: '3 to 7 days', count: 0 }, { label: 'More than a week', count: 0 }] });
    expect(timeToOrder(steps, 4 * HOUR).half).toBe(HOUR / 2);
    expect(timeToOrder([], 0).half).toBeNull();
  });
  it('compares with the same number of days before, while the steps go back that far', () => {
    const now = ist('2026-12-24T12:00:00');
    const steps = [step('a', 'order', now - 9 * DAY), step('b', 'visit', now - 9 * DAY), step('a', 'visit', now - 6 * DAY), step('c', 'cart', now)];
    expect(pathReport(steps, 7, now)).toMatchObject({ people: [2, 1, 1, 0, 0], before: [2, 1, 1, 1, 1], weakest: null });
    expect(pathReport(steps, 90, now)).toMatchObject({ people: [3, 2, 2, 1, 1], before: null, weakest: null });
  });
  it('keeps how people first came', () => {
    expect(sources([step('a', 'visit', 0, { source: 'offer' }), step('a', 'visit', 1, { source: 'direct' }), step('a', 'order', 2), step('b', 'visit', 3, { source: 'offer' }), step('c', 'visit', 4)]))
      .toEqual([{ source: 'offer', people: 2, ordered: 1 }, { source: null, people: 1, ordered: 0 }]);
  });
});

describe('The best time', () => {
  it('uses the weekday and the hour in India', () => {
    expect(indianHour(ist('2026-12-24T20:15:00'))).toEqual([3, 20]); // A Thursday.
    expect(indianHour(ist('2026-12-21T00:00:00'))).toEqual([0, 0]); // A Monday, while it is still Sunday in London.
    expect(indianHour(ist('2026-12-20T23:59:59'))).toEqual([6, 23]);
  });
  it('finds the busiest two hours of each day, and when they come next', () => {
    const now = ist('2026-12-24T20:30:00');
    const times = ['2026-12-17T20:10:00', '2026-12-17T21:10:00', '2026-12-17T21:20:00', '2026-12-19T09:00:00', '2026-12-19T10:00:00', '2026-12-22T23:00:00'].map(ist);
    expect(bestWindows(week(times), now)).toEqual([
      { day: 3, hour: 20, count: 3, next: ist('2026-12-31T20:00:00') }, // Today it has already begun.
      { day: 5, hour: 9, count: 2, next: ist('2026-12-26T09:00:00') },
      { day: 1, hour: 22, count: 1, next: ist('2026-12-29T22:00:00') },
    ]);
    expect(bestWindows(week([]), now)).toEqual([]);
  });
});

describe('Searches', () => {
  it('puts the same wishes together and counts who ordered within a day', () => {
    const search = (who: string, at: number, text: string, found: number) => step(who, 'search', at, { text, found });
    const steps = [search('a', 0, 'saree', 0), search('b', 1, 'sarees', 0), search('a', 2, 'saree', 0), search('c', 3, 't-shirt', 4), search('c', 4, 'tshirts', 5), search('d', 5, 'dresses', 3), step('c', 'order', HOUR), step('d', 'order', 2 * DAY)];
    expect(searchReport(steps)).toEqual({
      hits: { times: 3, people: 2, bought: 1 }, misses: { times: 3, people: 2, bought: 0 },
      wishes: [
        { text: 'saree', also: ['sarees'], found: 0, times: 3, people: 2, bought: 0 },
        { text: 't-shirt', also: ['tshirts'], found: 5, times: 2, people: 1, bought: 1 },
        { text: 'dresses', also: [], found: 3, times: 1, people: 1, bought: 0 },
      ],
    });
  });
  it('keeps different wishes apart', () => {
    expect(searchReport(['white shirt', 'white shorts', 'white t-shirt', 'साड़ी', 'dress', 'red dress'].map((text, at) => step('a', 'search', at, { text }))).wishes.length).toBe(6);
  });
});

describe('Customers who come back', () => {
  const now = ist('2026-12-24T12:00:00');
  const day = (date: string) => ist(`${date}T12:00:00`);
  const customers = customersOf([
    order('a', day('2026-10-05')), order('a', day('2026-10-25')), order('a', day('2026-12-01')),
    order('b', day('2026-10-31')), order('b', day('2026-12-05')),
    order('c', day('2026-10-10')), order('c', day('2026-11-10'), { status: 'returned' }),
    order('d', day('2026-11-20'), { discount: 100 }),
    order('e', day('2026-12-20')),
  ]);
  it('does not count returned and cancelled orders', () => {
    expect(customers.map(({ id, orders }) => [id, orders.length])).toEqual([['a', 3], ['b', 2], ['c', 1], ['d', 1], ['e', 1]]);
  });
  it('shows for each month how many had ordered again by the end of each later month', () => {
    expect(months(customers, now)).toEqual([{ month: '2026-10', people: 3, again: [1, 2] }, { month: '2026-11', people: 1, again: [0] }, { month: '2026-12', people: 1, again: [] }]);
  });
  it('counts the days to the second order and the sales from people who came back', () => {
    expect(daysToSecond(customers)).toMatchObject({ half: 35, groups: [{ count: 0 }, { count: 0 }, { label: '2 to 4 weeks', count: 1 }, { label: '1 to 2 months', count: 1 }, { count: 0 }] });
    expect(salesFromRepeat(customers, day('2026-11-15'))).toEqual({ all: 3900, repeat: 2000 });
  });
  it('finds who would usually order again now, and leaves out who went quiet', () => {
    // a: pauses of 20 and 37 days, last order 23 days ago. b: one pause of 35 days, last order 19 days ago.
    expect(due(customers, now)).toEqual([]);
    expect(due(customers, day('2027-01-12')).map(({ customer, usual, since }) => [customer.id, usual, since])).toEqual([['a', 37, 42], ['b', 35, 38]]);
    expect(due(customers, day('2027-04-01'))).toEqual([]);
  });
  it('never sends the number of a browser to the page', () => {
    const secret = '7d0c6a52-1f0e-4f43-9f3e-2f9d1f6f0a11';
    const report = repeatReport([order(secret, day('2026-10-01'), { id: 'O-1', name: 'Asha' }), order(secret, day('2026-11-10'), { id: 'O-2', name: 'Asha' })], now);
    expect(report.due).toEqual([{ name: 'Asha', city: 'Pune', orders: 2, spent: 2000, usual: 40, since: 44, last: 'O-2' }]);
    expect(JSON.stringify(report)).not.toContain(secret);
  });
});

const now = ist('2026-12-24T21:00:00');
const orders = Array.from({ length: 41 }, (_, ago) => sampleDay(istDate(now, -ago), ago, now)).flat().filter(({ at }) => at <= now).sort((a, b) => a.at - b.at);
const steps = sampleSteps(orders, 40, now);

describe('Made-up steps', () => {
  it('always makes the same steps, marks them, and puts them in order of time', () => {
    expect(sampleSteps(orders, 40, now)).toEqual(steps);
    expect(steps.every(({ at, sample }) => sample && at <= now)).toBe(true);
    expect(steps.every(({ at }, index) => !index || at >= steps[index - 1].at)).toBe(true);
  });
  it('has the whole path before each order', () => {
    for (const { at, customer, lines } of orders.filter((one) => one.at > now - 20 * DAY)) {
      const before = steps.filter((one) => one.who === customer && one.at <= at && one.at > at - HOUR);
      expect(before.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['visit', 'view', 'cart', 'checkout', 'order']));
      for (const { id } of lines) expect(before.filter(({ product }) => product === id).map(({ kind }) => kind)).toEqual(expect.arrayContaining(['view', 'cart', 'order']));
    }
  });
  it('fits the people who left something behind', () => {
    for (const { who, kind, lines, at } of sampleVisits(istDate(now), now)) {
      const last = steps.filter((one) => one.who === who && one.at <= at).at(-1)!;
      expect([last.kind, last.at]).toEqual([kind, at]);
      expect(steps.some((one) => one.who === who && one.kind === 'view' && one.product === lines[0].id && one.at <= at)).toBe(true);
    }
  });
  it('looks like a small shop: a few of 100 visitors order, and some searches find nothing', () => {
    const [visited, , , , ordered] = path(steps.filter(({ at }) => at >= daysStart(30, now)));
    expect(ordered / visited).toBeGreaterThan(0.02);
    expect(ordered / visited).toBeLessThan(0.06);
    expect(searchReport(steps).wishes.find(({ text }) => text === 'saree')).toMatchObject({ found: 0, also: ['sarees'] });
  });
});

describe('The tools for an AI', () => {
  const live: Shopper = { key: '4f2ac01d77be', name: 'Asha Rao', start: now - 9 * MINUTE, end: now - 2 * MINUTE, again: true, source: 'offer', came: 2, product: 'linen-shirt', items: 2, worth: 1998, steps: [] };
  const answers: Record<string, object> = {
    funnel: { samples: true, ...pathReport(steps, 30, now) }, time: { samples: true, ...timeReport('orders', orders.map(({ at }) => at), now) },
    searches: { samples: true, ...searchReport(steps) }, repeat: { samples: true, ...repeatReport(orders, now) }, live: { now, shoppers: [live] },
  };
  const asked: string[] = [];
  const box = toolbox((path) => { asked.push(path); return Response.json(answers[/^\/insights\/(\w+)/.exec(path)![1]]); });
  insightsTools(box);
  const run = (name: string, input = {}): Promise<any> => box.tools.find((tool) => tool.name === name)!.run(input);

  it('keep names and browser numbers out, and stay short', async () => {
    const secrets = [live.key, live.name, ...orders.flatMap(({ name, customer }) => [name, customer!])];
    for (const { name, kind } of box.tools) {
      const text = JSON.stringify(await run(name));
      expect(text.length).toBeLessThan(8000);
      expect(secrets.filter((secret) => text.includes(secret))).toEqual([]);
      expect(kind).toBe('look');
    }
  });
  it('give every figure a name', async () => {
    const [visit, view] = (await run('get_funnel', { days: 7 })).steps;
    expect(asked.at(-1)).toBe('/insights/funnel?days=7');
    expect(visit).toMatchObject({ step: 'visit', went_on_percent: null });
    expect(view.went_on_percent).toBeCloseTo((view.people / visit.people) * 100, 1);
    const { best, hours } = await run('get_best_times', { count: 'orders', weeks: 4 });
    expect(asked.at(-1)).toBe('/insights/time?what=orders&days=28');
    expect(best[0].time).toMatch(/^\w+day \d\d:00 to \d\d:00$/);
    expect(hours.Sunday).toHaveLength(24);
    expect((await run('list_searches', { only_nothing_found: true })).wishes.map(({ text }: any) => text)).toContain('saree');
    expect((await run('get_live_shoppers')).shoppers).toEqual([{ furthest_step: 'cart', product_id: 'linen-shirt', cart_items: 2, cart_value: 1998, minutes_in_shop: 7, minutes_since_last_step: 2, was_here_before: true, came_from: 'offer' }]);
  });
});

it('says how long something took', () => {
  expect([20_000, 8 * MINUTE, 3 * HOUR, 2 * DAY].map(duration)).toEqual(['1 minute', '8 minutes', '3 hours', '2 days']);
});
