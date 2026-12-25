import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShopOrder } from '../src/orders.ts';
import { startSettings } from '../src/rules.ts';
import { desk, openShop } from './shop-in-memory.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const start = Date.parse('2026-12-25T12:00:00+05:30');
const owner = { id: 'owner', role: 'owner' as const };

let { shop, alarm, heard } = openShop();
beforeEach(() => {
  vi.useFakeTimers({ now: start });
  Object.assign(desk, { waiting: [], needsOps: 0, started: [] });
  ({ shop, alarm, heard } = openShop());
});
afterEach(() => vi.useRealTimers());

let made = 0;
function order(values: Partial<ShopOrder> & { ago?: number } = {}): ShopOrder {
  const { ago = 0, ...rest } = values;
  const [id, at] = [`SH-${++made}`, Date.now() - ago];
  const one: ShopOrder = { id, at, name: 'Asha Rao', city: 'Pune', customer: `00000000-0000-4000-8000-${String(made).padStart(12, '0')}`, lines: [{ id: 'linen-shirt', qty: 1, price: 599 }], subtotal: 599, shipping: 0, codFee: 0, total: 599, status: 'new', chat: null, awb: null, history: [{ status: rest.status ?? 'new', at }], sample: false, ...rest };
  shop.put(one);
  return one;
}
const wait = async (time: number) => { vi.setSystemTime(Date.now() + time); await shop.alarm(); };
const titles = () => shop.alerts(owner).items.filter(({ solved }) => !solved).map(({ title }) => title);

describe('the timer', () => {
  it('asks whether WhatsApp is still linked, and tells it once', async () => {
    const link = { state: 'off' };
    Object.assign((shop as unknown as { env: object }).env, { WHATSAPP: { idFromName: () => '', get: () => ({ status: async () => link }) } });
    shop.setShopPhone('919800000001');
    await wait(15 * MINUTE);
    expect(shop.shopPhone()).toBe('919800000001'); // No answer says nothing.
    link.state = 'logged_out';
    await wait(15 * MINUTE);
    shop.numberChanged('');
    expect(shop.shopPhone()).toBeNull();
    expect(heard.owner.filter((news) => news?.title.startsWith('WhatsApp'))).toHaveLength(1);
  });
  it('looks every 15 minutes, and stops when there is nothing to look after', async () => {
    await vi.advanceTimersByTimeAsync(0);
    expect(alarm()).toBe(start);
    await shop.alarm();
    expect(alarm()).toBe(start + 15 * MINUTE);

    await shop.stopRules(true);
    for (const kind of ['delivery', 'campaign', 'connection'] as const) await shop.setAlert(kind, { on: false });
    const last = alarm();
    await wait(15 * MINUTE);
    expect(alarm()).toBe(last);
  });

  it('never acts on made-up sample orders, but may show them when you try a rule', async () => {
    shop.showSamples(true);
    await shop.changeRule('big-order', 'alone', { amount: 500 });
    await wait(MINUTE);
    expect(shop.ruleLog({ page: 1 }).rows.filter(({ rule }) => rule === 'big-order')).toEqual([]);
    const tried = await shop.tryRule('big-order', { amount: 500 });
    if (typeof tried === 'string') throw new Error(tried);
    expect(tried.pastCount).toBeGreaterThan(0);
    expect(tried.past!.every(({ sample }) => sample)).toBe(true);
    expect(tried.real).toEqual({ now: 0, past: 0 });
  });
});

describe('a rule that works alone', () => {
  it('writes down what it did, and can take it back', async () => {
    const { id } = order({ total: 5000 });
    await shop.changeRule('big-order', 'alone', {});
    await wait(MINUTE);
    const [entry] = shop.ruleLog({ rule: 'big-order', page: 1 }).rows;
    expect(entry).toMatchObject({ text: `Added a task: call before you pack order ${id}`, state: 'done', undo: true });
    expect(shop.read('SELECT title FROM todos')).toEqual([expect.objectContaining({ title: `Call before you pack order ${id}` })]);

    await wait(15 * MINUTE);
    expect(shop.read('SELECT 1 FROM todos')).toHaveLength(1);
    expect(await shop.undoRule(entry.id, 'Owner')).toBeNull();
    expect(shop.read('SELECT 1 FROM todos')).toEqual([]);
    await wait(DAY);
    expect(shop.read('SELECT 1 FROM todos')).toEqual([]);
    expect(await shop.undoRule(entry.id, 'Owner')).toMatch(/cannot be taken back/);
  });

  it('takes a sold out product off sale, and back when stock arrives', async () => {
    shop.changeProduct('linen-shirt', { stock: 0 });
    shop.changeProduct('red-tee', { stock: 0, hidden: true });
    await shop.changeRule('sold-out', 'alone', {});
    await wait(MINUTE);
    const hidden = () => shop.products().filter((product) => product.hidden).map(({ id }) => id);
    expect(hidden().sort()).toEqual(['linen-shirt', 'red-tee']);
    shop.changeProduct('linen-shirt', { stock: 8 });
    shop.changeProduct('red-tee', { stock: 8 });
    await wait(15 * MINUTE);
    expect(hidden()).toEqual(['red-tee']);
  });

  it('gives an order to the free person, and starts a rescue chat', async () => {
    const ravi = await shop.addMember('Ravi', 'orders');
    if (typeof ravi === 'string') throw new Error(ravi);
    const { id } = order({ ago: HOUR });
    desk.waiting = [{ awb: 'SH-77', attempted_at: new Date(start - HOUR).toISOString() }];
    await shop.changeRule('share-orders', 'alone', {});
    await shop.changeRule('rescue', 'alone', {});
    await wait(MINUTE);
    expect(shop.extras([id])[id].assigned).toEqual({ id: ravi.id, name: 'Ravi' });
    expect(desk.started).toEqual(['SH-77']);
  });

  it('does nothing while all rules are stopped', async () => {
    order({ total: 5000 });
    await shop.changeRule('big-order', 'alone', {});
    await shop.stopRules(true);
    await wait(MINUTE);
    expect(shop.read('SELECT 1 FROM todos')).toEqual([]);
    expect(await shop.runNow('big-order')).toMatch(/stopped/);
    await shop.stopRules(false);
    await wait(MINUTE);
    expect(shop.read('SELECT 1 FROM todos')).toHaveLength(1);
  });
});

describe('a rule that asks first', () => {
  it('waits for a yes, and leaves the order alone after a no', async () => {
    const [first, second] = [order({ total: 5000 }), order({ total: 6000 })];
    await shop.changeRule('big-order', 'ask', {});
    await wait(MINUTE);
    const { questions } = shop.automations();
    expect(questions.map(({ text }) => text)).toEqual([`Add a task: call before you pack order ${second.id}`, `Add a task: call before you pack order ${first.id}`]);
    expect(shop.read('SELECT 1 FROM todos')).toEqual([]);
    expect(titles()).toContain('2 questions from your rules');

    expect(await shop.answer(questions[0].id, true, 'Asha')).toBeNull();
    expect(await shop.answer(questions[1].id, false, 'Asha')).toBeNull();
    expect(await shop.answer(questions[1].id, true, 'Asha')).toMatch(/answered already/);
    expect(shop.read('SELECT title FROM todos')).toHaveLength(1);
    expect(titles()).not.toContain('2 questions from your rules');
    await wait(DAY);
    expect(shop.automations().questions).toEqual([]);
  });

  it('drops a question when it is no longer needed', async () => {
    const { id } = order({ total: 5000 });
    await shop.changeRule('big-order', 'ask', {});
    await wait(MINUTE);
    shop.move(id, 'packed');
    await wait(15 * MINUTE);
    expect(shop.automations().questions).toEqual([]);
  });

  it('refuses settings outside the limits, and a mode the rule does not have', async () => {
    expect(await shop.changeRule('big-order', 'alone', { amount: 1 })).toMatch(/500 to 50,000/);
    expect(await shop.changeRule('few-left', 'ask', {})).toMatch(/on or off/);
    expect(shop.automations().rules.find(({ id }) => id === 'big-order')).toMatchObject({ mode: 'off', settings: startSettings('big-order') });
  });
});

describe('alerts', () => {
  it('counts new orders in one alert until somebody reads it', () => {
    shop.placeOrder([{ id: 'blue-tee', qty: 1 }], 'a');
    expect(titles()[0]).toMatch(/^New order for ₹/);
    vi.setSystemTime(start + MINUTE);
    shop.placeOrder([{ id: 'blue-tee', qty: 1 }], 'b');
    expect(titles()).toEqual(['2 new orders']);
    expect(shop.alerts(owner).unread).toBe(1);

    shop.readAlerts('owner', [shop.alerts(owner).items[0].id]);
    expect(shop.alerts(owner).unread).toBe(0);
    vi.setSystemTime(start + 2 * MINUTE);
    shop.placeOrder([{ id: 'blue-tee', qty: 1 }], 'c');
    expect(titles()).toEqual([expect.stringMatching(/^New order for ₹/), '2 new orders']);
  });

  it('are solved when the reason is gone', async () => {
    const { id } = order({ ago: 30 * HOUR });
    shop.changeProduct('blue-tee', { stock: 2 });
    await wait(0);
    expect(titles()).toEqual(expect.arrayContaining(['1 order waits to be packed', 'Washed Blue T-Shirt: only 2 left']));
    shop.move(id, 'packed');
    shop.changeProduct('blue-tee', { stock: 50 });
    await wait(15 * MINUTE);
    expect(titles().filter((title) => /waits|Blue T-Shirt/.test(title))).toEqual([]);
  });

  it('tell about a chat that needs a person once, and again when there are more', async () => {
    desk.needsOps = 1;
    await wait(0);
    await wait(15 * MINUTE);
    shop.readAlerts('owner');
    await wait(15 * MINUTE);
    expect(shop.alerts(owner).unread).toBe(0);
    desk.needsOps = 2;
    await wait(15 * MINUTE);
    expect(shop.alerts(owner).items[0].title).toBe('2 customers need a person');
  });

  it('show the order team only orders and deliveries', async () => {
    shop.placeOrder([{ id: 'blue-tee', qty: 1 }], 'a');
    shop.changeProduct('red-tee', { stock: 1 });
    await wait(0);
    const { items, unread } = shop.alerts({ id: 'ravi', role: 'orders' });
    expect(items.map(({ kind }) => kind)).toEqual(['order']);
    expect(unread).toBe(1);
  });

  it('reach every open dashboard once, but the order team hears nothing about stock or sales', async () => {
    const said = (role: string) => heard[role].flatMap((news) => news?.title ?? []);
    shop.changeProduct('blue-tee', { stock: 2 });
    order({ ago: 30 * HOUR });
    await wait(0);
    await wait(15 * MINUTE);
    expect(said('owner')).toEqual(expect.arrayContaining(['Washed Blue T-Shirt: only 2 left', '1 order waits to be packed']));
    expect(said('owner').filter((title) => title.startsWith('Washed Blue'))).toHaveLength(1);
    expect(said('orders')).toEqual(['1 order waits to be packed']);

    shop.placeOrder([{ id: 'red-tee', qty: 1 }], 'a');
    expect(said('owner').filter((title) => title.startsWith('New order'))).toHaveLength(1);
  });

  it('share the switch and the number with their rule', async () => {
    expect(await shop.setAlert('stock', { on: false, settings: { pieces: 9 } })).toBeNull();
    expect(shop.automations().rules.find(({ id }) => id === 'few-left')).toMatchObject({ mode: 'off', settings: { pieces: 9 } });
    await shop.setAlert('order', { on: false });
    shop.placeOrder([{ id: 'blue-tee', qty: 1 }], 'a');
    expect(titles()).toEqual([]);
    expect(shop.alertSettings().kinds.filter(({ on }) => !on).map(({ kind }) => kind)).toEqual(['order', 'stock']);
  });
});

describe('the watchlist in the shop', () => {
  it('tells when a wish becomes true, and again after it was false', async () => {
    await shop.setAlert('stock', { on: false });
    expect(shop.watch('product', 'linen-shirt', { under: 10 })).toBeNull();
    shop.changeProduct('linen-shirt', { stock: 9 });
    await wait(MINUTE);
    shop.readAlerts('owner');
    await wait(15 * MINUTE);
    expect(shop.alerts(owner).items.filter(({ kind }) => kind === 'watch')).toHaveLength(1);
    shop.changeProduct('linen-shirt', { stock: 30 });
    await wait(15 * MINUTE);
    shop.changeProduct('linen-shirt', { stock: 4 });
    await wait(15 * MINUTE);
    expect(shop.alerts(owner).items.filter(({ kind }) => kind === 'watch').map(({ title }) => title)).toEqual(['White Linen Shirt: only 4 left', 'White Linen Shirt: only 9 left']);
  });

  it('shows figures of a product and a city, and forgets them again', () => {
    order({ ago: 2 * DAY });
    order({ ago: 40 * DAY });
    shop.watch('product', 'linen-shirt', {});
    shop.watch('city', 'pune', {});
    expect(shop.watch('product', 'no-such-thing', {})).toMatch(/not in your shop/);
    expect(shop.watch('city', '<b>', {})).toMatch(/name of a city/);
    const shirt = shop.watchlist().items.find(({ kind }) => kind === 'product')!;
    expect([shirt.days.reduce((a, b) => a + b), shirt.before.reduce((a, b) => a + b), shirt.left]).toEqual([599, 599, 90]);
    shop.unwatch('city', 'Pune');
    expect(shop.watchlist().items.map(({ id }) => id)).toEqual(['linen-shirt']);
  });
});

describe('the festival plan', () => {
  it('makes tasks once, and prepares the offer when the time comes', async () => {
    order({ ago: 5 * DAY, status: 'delivered' });
    const plan = await shop.planFestival('valentines-2027', 'hi', 'Asha');
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.tasks.map(({ step }) => step)).toEqual(['order', 'ready', 'ship']);
    expect(plan.offer).toMatchObject({ state: 'later', on: Date.parse('2027-01-28T09:00:00+05:30') });
    expect(shop.read('SELECT due FROM todos ORDER BY due').map(({ due }) => new Date(due as number).toISOString().slice(0, 10))).toEqual(['2027-01-15', '2027-01-29', '2027-02-09']);
    expect(await shop.planFestival('valentines-2027', 'en', 'Asha')).toMatch(/already/);

    vi.setSystemTime(plan.offer.on!);
    order({ ago: 5 * DAY, status: 'delivered' }); // Somebody who still visits: the first buyer was here more than 30 days ago.
    await shop.alarm();
    const [offer] = shop.proposals();
    expect(offer).toMatchObject({ state: 'waiting', group: 'once', percent: 10, days: 9, starts: Date.parse('2027-01-31T09:00:00+05:30') });
    expect(offer.message).toContain('वैलेंटाइन');
    expect(shop.festivals().festivals.find(({ key }) => key === 'valentines-2027')!.plan!.offer).toMatchObject({ state: 'waiting', percent: 10 });
  });

  it('plans only what there is still time for', async () => {
    order({ ago: 5 * DAY, status: 'delivered' });
    const plan = await shop.planFestival('new-year-2027', 'en', 'Asha');
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.tasks.map(({ step }) => step)).toEqual(['ship']);
    expect(plan.offer.state).toBe('waiting');
    vi.setSystemTime(start + 4 * DAY);
    ({ shop, alarm, heard } = openShop());
    expect(await shop.planFestival('new-year-2027', 'en', 'Asha')).toMatch(/too late/);
    expect(await shop.planFestival('diwali-2019', 'en', 'Asha')).toMatch(/not in the next 12 months/);
  });
});

describe('own words without a model', () => {
  it('gives a draft and switches nothing on', async () => {
    expect(await shop.draftRule('Tell me when an order waits more than 12 hours')).toMatchObject({ kind: 'rule', rule: 'order-waits', settings: { hours: 12 }, by: 'words' });
    expect(shop.automations().rules.find(({ id }) => id === 'order-waits')!.settings).toEqual({ hours: 24 });
  });
});
