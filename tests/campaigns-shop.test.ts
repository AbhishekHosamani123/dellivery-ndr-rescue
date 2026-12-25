/** Runs the real shop class on a database in memory, with a clock that the test sets. */
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PRODUCTS, sizesOf } from '../src/catalogue.ts';
import { GROUPS } from '../src/growth.ts';
import { sha256 } from '../src/hash.ts';
import type { Letter } from '../src/mail.ts';
import { may } from '../src/roles.ts';
import { toolsFor } from '../src/tools.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { ctx: unknown; env: unknown; constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; } } }));
const sent = vi.hoisted(() => [] as { phone: string; text: string; at: number }[]);
vi.mock('../src/whatsapp.ts', async (original) => ({ ...(await original<object>()), send: async (_: unknown, phone: string, text: string) => { sent.push({ phone, text, at: Date.now() }); return `wa-${sent.length}`; } }));
const { Shop } = await import('../src/owner.ts');
const { marketing } = await import('../src/routes/marketing.ts');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const noon = Date.parse('2026-12-25T12:00:00+05:30');
const [shirt, other] = PRODUCTS;
const browser = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
/** What the dashboard sees instead of the browser number. */
const keys = await Promise.all(Array.from({ length: 50 }, async (_, index) => (await sha256(browser(index))).slice(0, 12)));

interface Database { exec: (query: string) => void; prepare: (query: string) => { all: (...values: unknown[]) => Record<string, unknown>[]; get: (...values: unknown[]) => unknown; run: (...values: unknown[]) => void } }
let alarm: number | null;
/** What the open dashboards hear. */
const heard: ({ title: string; link?: string } | null)[] = [];
function open(db = new DatabaseSync(':memory:') as unknown as Database) {
  const exec = (query: string, ...values: never[]) => {
    if (!values.length && query.split(';').filter((part) => part.trim()).length > 1) { db.exec(query); return { toArray: () => [] }; }
    const rows = db.prepare(query).all(...values);
    return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  const ctx = { storage: { sql: { exec }, transactionSync: (run: () => void) => run(), getAlarm: async () => alarm, setAlarm: async (at: number) => { alarm = at; } }, blockConcurrencyWhile: (run: () => Promise<void>) => run(), waitUntil: () => {}, getTags: () => ['owner'], getWebSockets: () => [{ send: (text: string) => heard.push(JSON.parse(text)) }] };
  return { shop: new Shop(ctx as never, {} as never), db };
}
let shop: InstanceType<typeof Shop>;
let db: Database;
let letters: Letter[];

/** Lets the clock run, and wakes the shop whenever it asked for it. */
async function pass(time: number) {
  const until = Date.now() + time;
  while (alarm !== null && alarm <= until) {
    vi.setSystemTime(Math.max(alarm, Date.now()));
    alarm = null;
    await shop.alarm();
  }
  vi.setSystemTime(until);
}
const line = (id = shirt.id, qty = 1) => [{ id, qty }];
const leaveCart = (index: number, checkout = false) => {
  shop.visit(browser(index), { lines: line() });
  if (checkout) shop.visit(browser(index), { lines: line(), checkout: true });
};
const input = { group: 'cart' as const, message: GROUPS.cart.message, whatsapp: false, email: false, days: 3 };
const owner = { by: 'Owner' };
const message = (id: string, phone: string, text: string) => shop.incoming({ kind: 'message', id, phone, name: 'Asha', text } as never);
const details = (index: number) => ({ name: 'Asha Rao', email: `asha${index}@example.com`, phone: `9198123456${String(index).padStart(2, '0')}`, address: '12 Lake Road', city: 'Pune', pincode: '411001', offers: true });
const confirm = (index: number) => { shop.saveContact(browser(index), details(index)); db.prepare('UPDATE contacts SET confirmed = 1 WHERE who = ?').run(browser(index)); };

/** The tools of an AI app, which call the real routes of the shop. */
function aiTool(name: string, input: object = {}, contacts = false): Promise<any> {
  const app = new Hono<any>().use('*', async (c, next) => { c.set('actor', { id: 'owner', name: 'Meera', role: 'owner', app: 'Claude' }); await next(); }).route('/', marketing);
  const env = { SHOP: { idFromName: () => 'main', get: () => shop } };
  return toolsFor((path, init) => app.request(`https://shop.test${path}`, init, env), contacts).find((one) => one.name === name)!.run(input);
}

vi.setConfig({ testTimeout: 30_000 }); // Some of them run a whole week of sending.

beforeEach(() => {
  vi.useFakeTimers({ now: noon, toFake: ['Date'] });
  alarm = null;
  sent.length = heard.length = 0;
  letters = [];
  ({ shop, db } = open());
  shop.showSamples(false);
  shop.setSite('https://shop.test');
  for (const { id } of PRODUCTS) shop.changeProduct(id, { stock: 100 });
});
afterEach(() => { vi.useRealTimers(); });

test('a person who leaves a cart gets an offer that fits, with the reason', async () => {
  leaveCart(1);
  expect((await shop.audience('cart')).rows).toEqual([]); // Still in the shop.
  await pass(3 * HOUR);
  const [one] = (await shop.audience('cart')).rows;
  expect(one).toMatchObject({ id: keys[1], name: `Shopper ${keys[1].slice(0, 4).toUpperCase()}`, reason: `Added the ${shirt.name} 3 hours ago, and did not order.`, percent: 8, channels: ['shop'], worth: shirt.price, blocked: null });
  expect(one.intent.score).toBe(45);
  shop.visit(browser(1), { lines: line(shirt.id, 2) });
  await pass(HOUR);
  expect((await shop.audience('cart')).rows[0]).toMatchObject({ reason: `Added the ${shirt.name} twice, last time 1 hour ago, and did not order.`, percent: 10 });
});

test('a cart keeps only lines that can be true', async () => {
  const sized = PRODUCTS.find((product) => sizesOf(product).length)!;
  const size = sizesOf(sized)[0];
  shop.visit(browser(1), { lines: [{ id: sized.id, qty: 1, size: 'x'.repeat(1_000_000) }, { id: sized.id, qty: 11 }, { id: sized.id, qty: 1.5 }, { id: 'nothing', qty: 1 }, null as never, { id: sized.id, qty: 2, size, more: 'x' } as never] });
  expect(db.prepare('SELECT lines FROM carts').get()).toMatchObject({ lines: JSON.stringify([{ id: sized.id, qty: 2, size }]) });
  shop.visit(browser(2), { search: 'x'.repeat(1000) });
  expect(shop['events'](1).filter(({ kind }) => kind === 'search')).toEqual([]);
});

test('everyone has a code of their own, which works once and on any phone', async () => {
  for (const index of [1, 2]) leaveCart(index);
  await pass(HOUR);
  expect(await shop.startCampaign(input, owner)).toEqual({ id: 1 });
  const [first, second] = [1, 2].map((index) => shop.offer(browser(index))!);
  expect(first.code).not.toBe(second.code);
  expect(first.text).toBe(`Hi there, we saved your cart. Take 8% off your ${shirt.name} with code ${first.code}, until 28 December.`);
  expect(shop.coupons()).toEqual([]);
  const phone = browser(77);
  expect(shop.tryCoupon(first.code.toLowerCase(), line(), phone)).toMatchObject({ percent: 8, discount: Math.round(shirt.price * 0.08) });
  expect(shop.checkout(line(), phone, first.code)).toMatchObject({ coupon: first.code });
  expect(heard.at(-1)).toMatchObject({ title: expect.stringMatching('An offer brought an order for ₹'), link: 'campaigns/results', tone: 'good' });
  expect(shop.checkout(line(), browser(1), first.code)).toBe('You have used this code already.');
  expect(shop.offer(browser(1))).toBeNull();
  expect(shop.offer(browser(2))).not.toBeNull();
  expect(shop.campaigns()[0]).toMatchObject({ people: 2, given: 2, held: 0, seen: 2, opened: 1, buyers: 1, orders: 1, percent: 8, sales: shirt.price - Math.round(shirt.price * 0.08), discounts: Math.round(shirt.price * 0.08), verdict: { tone: 'calm' } });
  expect(shop.campaigns()[0].verdict.text).toMatch('Too early to say. Only 2 real people');
});

test('a private window does not give a code again, and a cancelled order gives it back', () => {
  shop.addCoupon('DIWALI10', 10, 5);
  const order = shop.checkout(line(), browser(1), 'DIWALI10', details(1));
  if (typeof order === 'string') throw new Error(order);
  const again = 'You have used this code already.';
  expect(shop.checkout(line(), browser(2), 'DIWALI10', { ...details(1), email: null })).toBe(again); // The same phone number.
  expect(shop.checkout(line(), browser(3), 'DIWALI10', { ...details(1), phone: null })).toBe(again); // The same email.
  shop.saveContact(browser(4), details(1));
  expect(shop.tryCoupon('DIWALI10', line(), browser(4))).toBe(again);
  expect(shop.tryCoupon('DIWALI10', line(), browser(5))).toMatchObject({ percent: 10 });
  shop.move(order.id, 'cancelled');
  expect(shop.checkout(line(), browser(2), 'DIWALI10', details(1))).toMatchObject({ coupon: 'DIWALI10' });
});

test('one discount for all is cut to what is safe for each product', async () => {
  leaveCart(1);
  shop.visit(browser(2), { lines: line(other.id) });
  shop.changeProduct(other.id, { cost: Math.round(other.price * 0.78) });
  await pass(HOUR);
  expect(await shop.startCampaign({ ...input, percent: 45 }, owner)).toMatch('45% is too much');
  await shop.startCampaign({ ...input, percent: 20, own: { [keys[1]]: { percent: 15, message: 'Only for you: {product} {offer} {code}' } } }, owner);
  expect(shop.offer(browser(1))).toMatchObject({ percent: 15, text: expect.stringMatching('Only for you') });
  expect(shop.offer(browser(2))!.percent).toBeLessThan(9);
});

test('people who are left out are named with the reason', async () => {
  for (const index of [1, 2, 3, 4]) leaveCart(index, index === 4);
  await pass(HOUR);
  shop.checkout(line(), browser(4)); // Came back and ordered.
  await shop.startCampaign({ ...input, people: [keys[1]] }, owner);
  shop.offer(browser(1));
  shop.setShopPhone('919800000000');
  await message('m1', '919812345678', `Hello ${shop.joinCode(browser(2))}`);
  await message('m2', '919812345678', 'STOP');
  const { rows, out } = await shop.audience('cart');
  expect(rows.map(({ id }) => id)).toEqual([keys[3]]);
  expect(out.map(({ why, people }) => [why, people.map(({ id }) => id)])).toEqual([['resting', [keys[1]]], ['out', [keys[2]]]]);
  expect((await shop.audience('checkout')).out.map(({ why, people }) => [why, people.length])).toEqual([['bought', 1]]);
  shop.changeProduct(shirt.id, { stock: 0 });
  expect((await shop.audience('cart')).out.find(({ why }) => why === 'soldout')!.people).toHaveLength(1);
});

test('samples can be tried, but nothing is sent to them and they have no working code', async () => {
  shop.showSamples(true);
  shop.setShopPhone('919800000000');
  const { rows, out } = await shop.audience('cart');
  expect(rows.length).toBeGreaterThan(5);
  expect(out.find(({ why }) => why === 'sample')!.people).toHaveLength(rows.length);
  await shop.startCampaign({ ...input, whatsapp: true }, owner);
  await pass(DAY);
  expect(sent).toEqual([]);
  const [{ text }] = (await shop.campaignPeople(1))!;
  expect(shop.tryCoupon(text.match(/CART-\w+/)![0], line(), browser(1))).toBe('We do not know this code.');
  expect(shop.campaigns()[0].verdict.text).toMatch('made-up');
});

test('the join code connects a browser with a WhatsApp number', async () => {
  const code = shop.joinCode(browser(1))!;
  expect(code).toMatch(/^JOIN-[2-9A-HJ-NP-Z]{6}$/);
  expect(shop.joinCode(browser(1))).toBe(code);
  shop.setShopPhone('919800000000');
  await message('m1', '919812345678', 'Hello'); // Someone we do not know gets no answer.
  await message('m2', '919812345678', 'JOIN-ZZZZZZ');
  await pass(MINUTE);
  expect(sent).toEqual([]);
  await message('m3', '919812345678', `Please add me: ${code.toLowerCase()}`);
  await pass(MINUTE);
  expect(sent.map(({ phone, text }) => [phone, text.slice(0, 17)])).toEqual([['919812345678', 'Welcome to Shopi!']]);
  leaveCart(1);
  await pass(HOUR);
  expect((await shop.audience('cart')).rows[0].channels).toEqual(['shop', 'whatsapp']);
});

/** People with a cart who can get messages. */
async function readers(count: number, mail = false) {
  shop.setShopPhone('919800000000');
  shop.mailReady = () => mail;
  shop.queueMail = (letter) => { if (letter.kind === 'offer') letters.push(letter); };
  for (let index = 1; index <= count; index++) {
    leaveCart(index);
    await message(`join-${index}`, `9198000000${String(index).padStart(2, '0')}`, shop.joinCode(browser(index))!);
  }
  await pass(HOUR);
  sent.length = 0;
}

test('messages go out one by one in the day, and wait for the morning in the night', async () => {
  await readers(3);
  vi.setSystemTime(Date.parse('2026-12-25T20:59:50+05:30'));
  await shop.startCampaign({ ...input, whatsapp: true }, owner);
  await pass(MINUTE);
  expect(sent).toHaveLength(2);
  expect(sent[1].at - sent[0].at).toBe(8000);
  expect(sent[0].text).toMatch(/https:\/\/shop\.test\/o\/CART-\w{6}\n\nReply STOP/);
  await pass(DAY);
  expect(new Date(sent[2].at).toISOString()).toBe('2026-12-26T03:30:00.000Z'); // 9:00 in India.
});

test('stop-all holds everything back, and lets it go on later', async () => {
  await readers(2);
  await shop.startCampaign({ ...input, whatsapp: true }, owner);
  await shop.setRules({ stopped: true });
  await pass(2 * HOUR);
  expect([sent.length, shop.offer(browser(1))]).toEqual([0, null]);
  expect(await shop.startCampaign(input, owner)).toMatch('stopped all offers');
  await shop.setRules({ stopped: false });
  await pass(MINUTE);
  expect(sent).toHaveLength(2);
});

test('each message is checked again just before it goes out', async () => {
  await readers(4);
  await shop.startCampaign({ ...input, whatsapp: true, starts: Date.now() + HOUR }, owner);
  shop.checkout(line(other.id), browser(1)); // Has bought since.
  await message('stop', '919800000002', 'stop'); // Has opted out.
  await pass(30 * MINUTE);
  sent.length = 0;
  await pass(HOUR);
  expect(sent.map(({ phone }) => phone)).toEqual(['919800000003', '919800000004']);
  expect(shop.campaigns()[0]).toMatchObject({ status: 'running', sent: { whatsapp: 2, email: 0 }, skipped: 1 });
});

test('a full day waits for the next one', async () => {
  await readers(3);
  await shop.setRules({ whatsappPerDay: 2, quietFrom: 0, quietTo: 0 });
  await shop.startCampaign({ ...input, whatsapp: true }, owner);
  await pass(20 * HOUR);
  expect(sent).toHaveLength(2);
  await pass(6 * HOUR);
  expect(sent).toHaveLength(3);
});

test('email goes only to people who agreed and confirmed, a day after WhatsApp, and not to those who opened the offer', async () => {
  await readers(3, true);
  for (const index of [1, 2, 4]) confirm(index);
  leaveCart(4);
  leaveCart(5);
  shop.saveContact(browser(5), details(5)); // Not confirmed.
  await pass(HOUR);
  expect((await shop.audience('cart')).rows.map(({ id, channels }) => [keys.indexOf(id), channels.join()]).sort()).toEqual([[1, 'shop,whatsapp,email'], [2, 'shop,whatsapp,email'], [3, 'shop,whatsapp'], [4, 'shop,email'], [5, 'shop']]);
  await shop.startCampaign({ ...input, whatsapp: true, email: true }, owner);
  await pass(HOUR);
  expect(letters.map(({ to, kind, subject, button }) => [to, kind, subject, button!.label])).toEqual([['asha4@example.com', 'offer', `8% off the ${shirt.name}`, 'See my offer']]);
  const code = sent.find(({ phone }) => phone.endsWith('01'))!.text.match(/\/o\/(CART-\w+)/)![1];
  expect(shop.openOffer(code, false)).toBe(`/#/offer/${code}/${shirt.id}`);
  expect(shop.campaigns()[0].opened).toBe(0); // A chat app that makes a preview is not a person.
  shop.openOffer(code, true);
  await pass(DAY);
  expect(letters.map(({ to }) => to)).toEqual(['asha4@example.com', 'asha2@example.com']);
  expect(shop.campaigns()[0]).toMatchObject({ sent: { whatsapp: 3, email: 2 }, opened: 1, reached: 4 });
});

test('nobody gets more messages in a week than the rules allow', async () => {
  await readers(1, true);
  confirm(1);
  await shop.setRules({ perWeek: 1 });
  await shop.startCampaign({ ...input, whatsapp: true, email: true }, owner);
  await pass(2 * DAY);
  expect([sent.length, letters.length]).toEqual([1, 0]);
});

test('in a campaign of 20 or more, 10% get no offer and are compared', async () => {
  for (let index = 1; index <= 40; index++) leaveCart(index);
  await pass(HOUR);
  await shop.startCampaign(input, owner);
  const people = (await shop.campaignPeople(1))!;
  const held = people.filter((one) => one.held);
  expect(held).toHaveLength(4);
  const who = ({ id }: { id: string }) => browser(keys.indexOf(id));
  for (const one of held) expect(shop.offer(who(one))).toBeNull();
  for (const one of people.filter((given) => !given.held).slice(0, 25)) shop.checkout(line(), who(one), shop.offer(who(one))!.code);
  expect(shop.campaigns()[0]).toMatchObject({ given: 36, held: 4, buyers: 25, heldBuyers: 0, orders: 25, verdict: { tone: 'good', text: expect.stringMatching(/^It worked\. 69% .* and 0% /) } });
});

test('an AI app proposes, a person decides, and a rejected idea stays away', async () => {
  for (const index of [1, 2, 3]) leaveCart(index);
  await pass(HOUR);
  expect(await shop.propose(input, 'Owner', 'Claude')).toEqual({ id: 1 });
  expect(shop.offer(browser(1))).toBeNull();
  expect(shop.proposals()[0]).toMatchObject({ people: 3, percent: 8, fitted: true, app: 'Claude', state: 'waiting' });
  expect(shop.tasks({ chats: 0, again: [], business: true }).open[0].title).toBe('Approve up to 8% off for “Added, did not buy”');
  expect(await shop.decide(1, { yes: false, why: 'discount', note: '' }, 'Meera')).toEqual({ id: 1 });
  expect(await shop.decide(1, { yes: true }, 'Meera')).toBe('This proposal was decided already.');
  expect(shop.suggestions().find(({ group }) => group === 'cart')!.rests).toMatch('too much discount');
  expect(await shop.propose(input, 'Owner', 'Claude')).toMatch('Suggest less than 8%');
  expect(await shop.propose({ ...input, percent: 5 }, 'Owner', 'Claude')).toEqual({ id: 2 });
  expect((await shop.proposal(2))!.rows.map(({ percent }) => percent)).toEqual([5, 5, 5]);
  // Two clicks at once start it only once.
  const people = [keys[2]];
  expect(await Promise.all([1, 2].map(() => shop.decide(2, { yes: true, people }, 'Meera')))).toEqual([{ id: 1 }, 'This proposal was decided already.']);
  expect(shop.campaigns()[0]).toMatchObject({ people: 1, by: 'Owner', app: 'Claude', approvedBy: 'Meera' });
  expect([shop.offer(browser(1)), shop.offer(browser(2))?.percent]).toEqual([null, 5]);
});

test('what AI apps read has no names, browser numbers or contact details', async () => {
  for (const index of [1, 2]) { leaveCart(index); confirm(index); }
  await pass(HOUR);
  await shop.propose({ ...input, people: [keys[1]], own: { [keys[1]]: { percent: 9 } } }, 'Owner', null);
  await shop.startCampaign({ ...input, people: [keys[2]] }, owner);
  expect(heard.find((one) => one?.link === 'campaigns/approve')).toMatchObject({ title: 'Approve up to 9% off for “Added, did not buy”', detail: 'Prepared by Owner. Nobody gets it before you say yes.' });
  const read = JSON.stringify([shop.suggestions(), shop.campaigns(), shop.proposals(), heard]);
  for (const secret of [/Asha|0000-4000|example\.com|Lake Road|CART-/, new RegExp(keys.slice(1, 3).join('|'))]) expect(read).not.toMatch(secret);
  // The browser number opens the shopper's own details in the shop, so no page gets it.
  expect(JSON.stringify([await shop.customers({}), await shop.customer(keys[1]), await shop.audience('cart'), await shop.proposal(1), await shop.campaignPeople(1), await shop.contactList({})])).not.toMatch(/0000-4000/);
  expect(JSON.stringify([await shop.customers({}), await shop.customer(keys[1]), await shop.audience('cart')])).not.toMatch(/example\.com|Lake Road|411001|91981/);
});

test('an AI app finds people, saves offers for them, and starts them after a yes', async () => {
  for (const index of [1, 2, 3]) { leaveCart(index); confirm(index); }
  await pass(HOUR);
  const { people, left_out } = await aiTool('list_group_offers', { group: 'cart' });
  expect(left_out).toEqual([]);
  expect(people[0]).toMatchObject({ why: `Added the ${shirt.name} 1 hour ago, and did not order.`, product: shirt.name, percent: 8, interest: 45 });
  const made = await aiTool('create_campaign', { group: 'cart', customer_ids: [keys[1], keys[2]], own_offers: [{ customer_id: keys[2], percent: 12, message: 'For you: {product} {offer} {code}' }] });
  expect(made).toMatchObject({ proposal_id: 1, state: 'waiting', made_by: 'Claude', people: 2, samples: 0, channels: ['shop'], discount: 'fits each person, up to 12%' });
  expect(made.offers.map((one: any) => [keys.indexOf(one.customer_id), one.percent, one.message]).sort()).toEqual([[1, 8, undefined], [2, 12, 'For you: {product} {offer} {code}']]);
  expect(shop.offer(browser(2))).toBeNull();
  expect((await aiTool('list_campaigns')).waiting_for_approval).toMatchObject([{ proposal_id: 1, people: 2, up_to_percent: 12 }]);
  await aiTool('approve_campaign', { proposal_id: 1 });
  expect(shop.offer(browser(2))).toMatchObject({ percent: 12, text: expect.stringMatching(/^For you/) });
  shop.checkout(line(), browser(2), shop.offer(browser(2))!.code);
  expect((await aiTool('list_campaigns')).started[0]).toMatchObject({ percent: '8 to 12', got_the_offer: { people: 2, ordered: 1 }, got_nothing: { people: 0 }, orders: 1, result: expect.stringMatching('Too early to say') });
  await aiTool('create_campaign', { group: 'cart', percent: 5 });
  await aiTool('reject_campaign', { proposal_id: 2, reason: 'time', note: 'After the sale.' });
  await expect(aiTool('create_campaign', { group: 'cart', percent: 5 })).rejects.toThrow(/got a no .* wrong time/);
});

test('an AI app gets names and phone numbers only when the merchant allowed it', async () => {
  shop.showSamples(true);
  for (const index of [1, 2]) { leaveCart(index); confirm(index); }
  await pass(HOUR);
  await aiTool('create_campaign', { group: 'cart' });
  const free = [['list_customer_groups'], ['list_customers', { sort: 'last' }], ['get_customer', { customer_id: keys[1] }], ['list_group_offers', { group: 'repeat' }], ['list_campaigns'], ['get_proposal', { proposal_id: 1 }]] as [string, object?][];
  for (const [name, input] of free) {
    const text = JSON.stringify(await aiTool(name, input));
    expect(text).not.toMatch(/Asha|example\.com|Lake Road|91981|0000-4000/);
    expect([name, text.length < 8000]).toEqual([name, true]);
  }
  await expect(aiTool('list_contacts')).rejects.toThrow('This app may not read contact details.');
  const { rows } = await aiTool('list_contacts', { search: 'asha' }, true);
  expect(rows[0]).toEqual({ customer_id: keys[1], name: 'Asha Rao', phone: details(1).phone, email: 'asha1@example.com', city: 'Pune', last_order: null, group: 'cart', may_write_by: ['email'], sample: false });
  expect(JSON.stringify(await aiTool('list_contacts', {}, true)).length).toBeLessThan(8000);
});

test('contact details are for the owner and managers only', async () => {
  shop.saveContact(browser(1), details(1));
  leaveCart(1);
  for (const id of [keys[1], browser(1)]) expect(await shop.contactOf(id)).toMatchObject({ id: keys[1], name: 'Asha Rao', email: 'asha1@example.com', city: 'Pune', offers: true, confirmed: null, sample: false });
  expect((await shop.contactList({ q: 'nobody' })).total).toBe(0);
  expect((await shop.contactList({ q: '411001' })).total).toBe(1);
  await message('m1', '919812345678', `Hello ${shop.joinCode(browser(1))}`);
  expect(await shop.contactOf(keys[1])).toMatchObject({ offers: true, whatsapp: true });
  await message('m2', '919812345678', 'STOP'); // Counts for every channel.
  expect(await shop.contactOf(keys[1])).toMatchObject({ offers: false, whatsapp: false });
  expect((await shop.customers({ q: 'asha' })).rows[0]).toMatchObject({ name: 'Asha Rao', city: 'Pune' });
  for (const path of ['/contacts', '/contacts/x', '/contacts.csv']) {
    expect(['owner', 'manager', 'orders', 'viewer'].map((role) => may(role as never, 'GET', path))).toEqual([true, true, false, false]);
  }
});

test('a customer page tells the story without contact details', async () => {
  shop.visit(browser(1), { opened: true });
  for (let times = 0; times < 3; times++) { shop.visit(browser(1), { product: shirt.id }); await pass(2 * MINUTE); }
  leaveCart(1, true);
  await pass(HOUR);
  const page = (await shop.customer(keys[1]))!;
  expect(page.timeline.map(({ title, times }) => [title, times])).toEqual([['Reached checkout', 1], [`Added the ${shirt.name} to the cart`, 1], [`Looked at the ${shirt.name}`, 3], ['Opened the shop', 1]]);
  expect(page).toMatchObject({ group: 'checkout', next: { text: `Offer them 12% off the ${shirt.name}.`, link: `campaigns/checkout/${keys[1]}` }, likes: [{ id: shirt.id, cart: 1, views: 3, bought: 0 }] });
  expect(await shop.customer('nobody')).toBeNull();
});

test('a shop from before keeps its campaigns and codes', async () => {
  for (const table of ['coupons', 'campaigns', 'offers', 'outbox', 'proposals']) db.exec(`DROP TABLE ${table}`);
  db.exec(`CREATE TABLE coupons (code TEXT PRIMARY KEY, percent INTEGER, ends INTEGER, active INTEGER, campaign INTEGER);
    CREATE TABLE campaigns (id INTEGER PRIMARY KEY, grp TEXT, status TEXT, percent INTEGER, code TEXT, message TEXT, whatsapp INTEGER, starts INTEGER, ends INTEGER, at INTEGER);
    CREATE TABLE offers (campaign INTEGER, who TEXT, name TEXT, product TEXT, text TEXT, sample INTEGER, at INTEGER, seen_at INTEGER, PRIMARY KEY (campaign, who));
    CREATE TABLE proposals (id INTEGER PRIMARY KEY, grp TEXT, input TEXT, by TEXT, app TEXT, at INTEGER, state TEXT, decided_by TEXT);
    INSERT INTO campaigns VALUES (1, 'cart', 'running', 10, 'CART-OLD1', 'Hi', 0, ${noon - HOUR}, ${noon + DAY}, ${noon - HOUR});
    INSERT INTO coupons VALUES ('CART-OLD1', 10, ${noon + DAY}, 1, 1);
    INSERT INTO offers VALUES (1, '${browser(1)}', 'Demo Customer', '${shirt.id}', 'Hi', 0, ${noon - HOUR}, NULL), (1, '${browser(2)}', 'Demo Customer', '${shirt.id}', 'Hi', 0, ${noon - HOUR}, NULL);
    INSERT INTO campaigns VALUES (2, 'cart', 'planned', 10, 'CART-OLD2', 'Hi', 1, ${noon + HOUR}, ${noon + DAY}, ${noon});
    INSERT INTO offers VALUES (2, '${browser(3)}', 'Demo Customer', '${shirt.id}', 'Hi', 0, ${noon}, NULL);
    INSERT INTO subscribers (phone, who, at) VALUES ('919800000003', '${browser(3)}', ${noon});
    INSERT INTO proposals VALUES (1, 'cart', '{"group":"cart","percent":10,"message":"Hi","whatsapp":false,"days":3}', 'Owner', NULL, ${noon}, 'waiting', NULL);`);
  ({ shop } = open(db));
  expect(shop.offer(browser(1))).toMatchObject({ code: 'CART-OLD1', percent: 10 });
  shop.checkout(line(), browser(1), 'CART-OLD1');
  expect([shop.offer(browser(1)), shop.offer(browser(2))?.code]).toEqual([null, 'CART-OLD1']);
  expect(shop.campaigns()[1]).toMatchObject({ given: 2, orders: 1, buyers: 1, percent: 10 });
  expect(shop.proposals()[0]).toMatchObject({ percent: 10, fitted: false, people: null });
  shop.setShopPhone('919999999999');
  await shop.setRules({});
  await pass(2 * HOUR);
  expect(sent.map(({ text }) => text).join()).toContain(`/#/offer/CART-OLD2/${shirt.id}`);
});

test('a STOP from a number that never wrote to us counts for the offers by email too', async () => {
  confirm(4);
  leaveCart(4);
  await pass(HOUR);
  const channels = async () => (await shop.audience('cart')).rows.filter(({ sample }) => !sample).length;
  expect(await channels()).toBe(1);
  shop.stopFor(details(4).phone);
  expect(await channels()).toBe(0);
});

test('a review is asked for by email only from people who agreed to such letters', async () => {
  for (const index of [1, 2, 3]) {
    const order = shop.checkout(line(), browser(index), undefined, details(index)) as { id: string };
    if (index < 3) confirm(index);
    for (const step of ['packed', 'shipped', 'delivered'] as const) shop.move(order.id, step);
  }
  shop.stopFor(details(2).phone);
  shop.mailReady = () => true;
  shop.queueMail = (letter) => { letters.push(letter); };
  await shop.changeRule('ask-review', 'alone', {});
  await pass(10 * DAY);
  expect(letters.filter(({ subject }) => subject.startsWith('How do you like')).map(({ to }) => to)).toEqual([details(1).email]);
});

test('one visitor cannot use up the visits of all', () => {
  const visit = (visitor: string) => shop.visit(browser(1), { product: shirt.id }, visitor);
  let taken = 0;
  while (visit('loud')) taken++;
  expect(taken).toBeLessThan(1000);
  expect(visit('quiet')).toBe(true);
});
