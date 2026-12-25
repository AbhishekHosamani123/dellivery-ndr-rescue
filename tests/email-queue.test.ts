import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Details } from '../src/contacts.ts';
import type { Env } from '../src/desk.ts';
import type { Account } from '../src/mailbox.ts';
import type { Letter } from '../src/mail.ts';
import type { News } from '../src/news.ts';
import type { ShopOrder } from '../src/orders.ts';

vi.mock('cloudflare:workers', () => import('./in-memory.mjs' as string));
vi.mock('cloudflare:sockets', () => import('./in-memory.mjs' as string));

interface Kept { from: string; to: string; subject: string; head: Record<string, string>; text: string; html: string }
interface FakeMail { letters: Kept[]; trouble: string; smtp: number; stop: () => void }
type Memory = DurableObjectState & { alarm: number | null; told: (News | null)[] };
const { startFakeMail } = (await import('./fake-mail.mjs' as string)) as { startFakeMail: (ports: { smtp: number; http: number }) => Promise<FakeMail> };
const { memory } = (await import('./in-memory.mjs' as string)) as { memory: () => Memory };
const { Marketing } = await import('../src/marketing.ts');

const SITE = 'https://shop.in';
const india = (time: string, date = '2026-12-25') => Date.parse(`${date}T${time}:00+05:30`);
const asha: Details = { name: 'Asha Rao', email: 'asha@mail.in', phone: null, address: '12 MG Road', city: 'Pune', pincode: '411001', offers: true };
const env = { SESSION_SECRET: 'local-test-secret' } as Env;

let post: FakeMail;
let ctx: Memory;
let shop: InstanceType<typeof Marketing>;
const account = (password = 'secret-1'): Account => ({ address: 'shop@shop.in', name: 'Shopi', host: 'localhost', port: post.smtp, password, plain: true });
const subjects = () => post.letters.map(({ subject }) => subject);
const list = (which = 'all') => shop.mails(which, 1).rows;

/** Wakes the shop whenever it asked for it, until this time. */
async function run(until = Date.now()) {
  while (ctx.alarm !== null && ctx.alarm <= until) {
    vi.setSystemTime(Math.max(Date.now(), ctx.alarm));
    ctx.alarm = null;
    await shop.alarm();
  }
  vi.setSystemTime(Math.max(Date.now(), until));
}
const minutes = (count: number) => run(Date.now() + count * 60_000);
const ticketIn = (letter: Kept, use: string) => letter.text.match(new RegExp(`${SITE}/mail/${use}/(\\S+)`))![1];
const order = (who = 'asha', details = asha) => shop.checkout([{ id: 'linen-shirt', qty: 1, size: 'M' }], who, undefined, details) as ShopOrder;
const offer = (change: Partial<Letter> = {}): Letter => ({ to: 'asha@mail.in', who: 'asha', kind: 'offer', subject: 'An offer', text: 'Hi Asha', product: 'denim-jacket', button: { label: 'Use my offer', url: `${SITE}/#/offer/CART-1/denim-jacket` }, ...change });

beforeAll(async () => { post = await startFakeMail({ smtp: 0, http: 0 }); });
afterAll(() => post.stop());
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: india('12:00') });
  ctx = memory();
  shop = new Marketing(ctx, env);
  shop.changeProduct('linen-shirt', { stock: 50 });
  expect(await shop.linkMail(account(), SITE)).toBeNull();
  post.letters.length = 0;
});
afterEach(() => { post.trouble = ''; vi.useRealTimers(); });

/** Asha ticks the box and presses the button in her letter. */
async function agree() {
  shop.saveContact('asha', asha);
  await run();
  await shop.chooseOffers('confirm', ticketIn(post.letters[0], 'confirm'), true);
  await minutes(1); // The pause after a letter.
  post.letters.length = 0;
}

describe('connecting the address', () => {
  it('needs a login that works, and sends one test to the merchant only', async () => {
    shop.unlinkMail();
    expect(shop.mailReady()).toBe(false);
    expect(shop.mailAddress()).toBeNull();
    expect(await shop.linkMail(account('wrong'), SITE)).toBe('password');
    expect(shop.mailReady()).toBe(false);
    expect(await shop.linkMail(account(), SITE)).toBeNull();
    expect(shop.mailAddress()).toBe('shop@shop.in');
    expect(post.letters.map(({ from, to }) => [from, to])).toEqual([['shop@shop.in', 'shop@shop.in']]);
  });

  it('keeps the password only locked, and never shows it', () => {
    const stored = JSON.stringify(ctx.storage.sql.exec('SELECT * FROM settings').toArray());
    expect(stored).toContain('locked');
    expect(stored).not.toContain('secret-1');
    expect(shop.mailState().box).toEqual({ address: 'shop@shop.in', name: 'Shopi', host: 'localhost', port: post.smtp });
    expect(JSON.stringify(shop.mailState())).not.toMatch(/locked|secret/);
  });

  it('forgets the account, and sends nothing that still waits', async () => {
    order();
    shop.unlinkMail();
    await minutes(10);
    expect(post.letters).toEqual([]);
    expect(JSON.stringify(ctx.storage.sql.exec('SELECT * FROM settings').toArray())).not.toContain('locked');
    expect(list()[0]).toMatchObject({ state: 'skipped', problem: 'You disconnected your address.' });
  });
});

describe('order news', () => {
  it('goes out at the steps that matter, with a link that counts and stays in the shop', async () => {
    const { id } = order();
    await run();
    expect(post.letters).toHaveLength(1);
    expect(post.letters[0]).toMatchObject({ to: 'asha@mail.in', subject: 'Your order is confirmed: White Linen Shirt' });
    for (const words of ['Hi Asha', id, 'Size M', '₹599', '12 MG Road', 'Pune 411001', 'Pay in cash on delivery']) expect(post.letters[0].text).toContain(words);
    expect(post.letters[0].head['list-unsubscribe']).toBeUndefined();
    const ticket = ticketIn(post.letters[0], 'open');
    expect(await shop.openMail(ticket, false)).toBe(`/#/order/${id}`);
    expect(list()[0].opened).toBe(false);
    await shop.openMail(ticket, true);
    expect(list()[0].opened).toBe(true);
    expect(await shop.openMail(ticket.replace(/^\d+/, '1'), true)).toBe('/');
    for (const step of ['packed', 'shipped', 'delivered'] as const) shop.move(id, step);
    await minutes(1);
    expect(subjects().slice(1)).toEqual(['Out for delivery: White Linen Shirt', 'Delivered: White Linen Shirt']);
  });

  it('tells about a failed delivery only when there is a chat to go to', async () => {
    const { id } = order();
    await run();
    shop.beginFailure(id);
    await minutes(1);
    expect(post.letters).toHaveLength(1);
    shop.endFailure(id, { id: 'desk-chat', awb: 'AWB1' });
    await minutes(1);
    expect(subjects()[1]).toBe('We could not deliver your order: White Linen Shirt');
    expect(await shop.openMail(ticketIn(post.letters[1], 'open'), true)).toBe('/chat#desk-chat');
  });

  it('never goes to a sample customer, or without an address', async () => {
    shop.orders({}); // Makes the sample orders, and finishes the old ones.
    order('noone', { ...asha, email: null });
    shop.checkout([{ id: 'linen-shirt', qty: 1 }], 'demo');
    shop.queueMail(offer({ who: 'sample-3', kind: 'news' }));
    await minutes(10);
    expect(shop.mailState()).toMatchObject({ waiting: 0, failed: 0 });
    expect(post.letters).toEqual([]);
  });

  it('stops at five letters a day for one address', async () => {
    for (let count = 0; count < 7; count++) order();
    await minutes(5);
    expect(post.letters).toHaveLength(5);
    expect(list().filter(({ state }) => state === 'skipped')).toHaveLength(2);
    vi.setSystemTime(india('08:00', '2026-12-26'));
    order();
    await run();
    expect(post.letters).toHaveLength(6);
  });
});

describe('offers', () => {
  it('go only to a person who asked for them and confirmed the address', async () => {
    shop.saveContact('asha', asha);
    shop.saveContact('asha', { ...asha, city: 'Mumbai' });
    shop.queueMail(offer());
    await minutes(1);
    expect(subjects()).toEqual(['Please confirm your email']); // Once, and no offer yet.
    expect(list('offer')[0]).toMatchObject({ state: 'skipped', problem: 'The address is not confirmed.' });
    expect(shop.mailState()).toMatchObject({ agreed: 0, unconfirmed: 1 });
    const ticket = ticketIn(post.letters[0], 'confirm');
    expect(await shop.mailChoice('confirm', ticket)).toEqual({ address: 'a•••@mail.in', on: false }); // Looking changes nothing.
    expect(await shop.mailChoice('stop', ticket)).toBeNull();
    const opened = () => list().find(({ kind }) => kind === 'confirm')!.opened;
    expect(opened()).toBe(false);
    await shop.chooseOffers('confirm', ticket, true);
    expect(opened()).toBe(true);
    expect(shop.mailState()).toMatchObject({ agreed: 1, unconfirmed: 0 });
    shop.queueMail(offer());
    await minutes(1);
    expect(subjects()[1]).toBe('An offer');
    expect(post.letters[1].html).toContain(`${SITE}/photos/denim-jacket-400.webp`);
    expect(post.letters[1].head['list-unsubscribe']).toBe(`<${SITE}/mail/stop/${ticketIn(post.letters[1], 'stop')}>`);
  });

  it('stop with one click, and start only after the person confirms the address again', async () => {
    await agree();
    shop.queueMail(offer());
    await run();
    const ticket = ticketIn(post.letters[0], 'stop');
    await shop.chooseOffers('stop', ticket, false);
    expect(await shop.mailChoice('stop', ticket)).toEqual({ address: 'a•••@mail.in', on: false });
    for (const who of ['asha', 'another-browser']) {
      shop.saveContact(who, asha); // The box is ticked again, but anyone can do that.
      shop.queueMail(offer({ who }));
    }
    await minutes(5);
    expect(subjects()).toEqual(['An offer', 'Please confirm your email']);
    expect(list('offer').map(({ problem }) => problem)).toEqual(['The address is not confirmed.', 'The address is not confirmed.', null]);
    await shop.chooseOffers('confirm', ticketIn(post.letters[1], 'confirm'), true);
    shop.queueMail(offer());
    await minutes(5);
    expect(subjects()[2]).toBe('An offer');
    await shop.chooseOffers('stop', ticket, false);
    await shop.chooseOffers('stop', ticket, true); // "Start again"
    expect(await shop.mailChoice('stop', ticket)).toEqual({ address: 'a•••@mail.in', on: true });
  });

  it('ask again when somebody else types the address of a person who wants no offers any more', async () => {
    await agree();
    shop.saveContact('asha', { ...asha, offers: false });
    shop.saveContact('somebody', asha);
    shop.queueMail(offer({ who: 'somebody' }));
    await minutes(5);
    expect(list('offer')[0].problem).toBe('The address is not confirmed.');
    expect(subjects().at(-1)).toBe('Please confirm your email');
  });

  it('wait for the morning, while order news does not', async () => {
    await agree();
    vi.setSystemTime(india('21:30'));
    shop.queueMail(offer());
    order();
    await run(india('08:59', '2026-12-26'));
    expect(subjects()).toEqual(['Your order is confirmed: White Linen Shirt']);
    expect(shop.mailState().next).toBe(india('09:00', '2026-12-26'));
    await run(india('09:01', '2026-12-26'));
    expect(subjects()[1]).toBe('An offer');
  });

  it('come after order news, with a pause after every letter', async () => {
    await agree();
    shop.queueMail(offer());
    order();
    await run();
    expect(subjects()).toEqual(['Your order is confirmed: White Linen Shirt']);
    await run(Date.now() + 4000);
    expect(post.letters).toHaveLength(1);
    await run(Date.now() + 2000);
    expect(post.letters).toHaveLength(2);
  });

  it('end with their campaign, and show what became of it', async () => {
    await agree();
    ctx.storage.sql.exec(`INSERT INTO campaigns (id, status, ends) VALUES (7, 'running', ?)`, india('12:00', '2026-12-28'));
    for (let count = 0; count < 2; count++) shop.queueMail(offer({ campaign: 7, coupon: { code: 'CART-7KQ2', percent: 10, until: '28 December' } }));
    await run();
    expect(post.letters[0].text).toContain('10% off with your code CART-7KQ2, until 28 December.');
    await shop.openMail(ticketIn(post.letters[0], 'open'), true);
    expect(shop.mailResults(7)).toEqual({ queued: 1, sent: 1, failed: 0, clicked: 1, skipped: 0 });
    ctx.storage.sql.exec(`UPDATE campaigns SET status = 'stopped' WHERE id = 7`);
    expect(shop.mailResults(7)).toEqual({ queued: 0, sent: 1, failed: 0, clicked: 1, skipped: 1 });
    await minutes(5);
    expect(post.letters).toHaveLength(1);
    expect(shop.mailResults(7)).toEqual({ queued: 0, sent: 1, failed: 0, clicked: 1, skipped: 1 });
  });

  it('do not go to someone who has used the code already', async () => {
    await agree();
    shop.queueMail(offer({ coupon: { code: 'CART-7KQ2', percent: 10, until: '28 December' } }));
    ctx.storage.sql.exec(`INSERT INTO coupon_uses (code, who, order_id) VALUES ('CART-7KQ2', 'asha', '1001')`);
    await minutes(1);
    expect(list('offer')[0]).toMatchObject({ state: 'skipped', problem: 'They have used the offer.' });
  });

  it('can ask people who ticked the box before an address was connected', async () => {
    shop.unlinkMail();
    shop.saveContact('asha', asha);
    shop.saveContact('sample-1', { ...asha, email: 'sample@mail.in' });
    await shop.linkMail(account(), SITE);
    post.letters.length = 0;
    expect(shop.mailState().unasked).toBe(1);
    expect(shop.askToConfirm()).toBe(1);
    expect(shop.askToConfirm()).toBe(0);
    await minutes(1);
    expect(post.letters.map(({ to }) => to)).toEqual(['asha@mail.in']);
  });
});

describe('when something goes wrong', () => {
  it('waits when the password is refused, and goes on after a test that works', async () => {
    post.trouble = 'password';
    order();
    await minutes(5);
    expect(shop.mailState()).toMatchObject({ waiting: 1, failed: 0 });
    expect(shop.mailState().trouble).toContain('refused this password');
    await minutes(180);
    expect(ctx.told.filter((news) => news?.tone === 'bad')).toHaveLength(1); // Not again after every try.
    expect(await shop.testMail()).toBe('password');
    post.trouble = '';
    expect(await shop.testMail()).toBeNull();
    await minutes(1);
    expect(shop.mailState()).toMatchObject({ waiting: 0, trouble: null });
    expect(subjects()).toContain('Your order is confirmed: White Linen Shirt');
  });

  it('tries three times, and then gives up', async () => {
    post.trouble = 'busy';
    order();
    await minutes(9);
    expect(shop.mailState()).toMatchObject({ waiting: 1, failed: 0 });
    await minutes(30);
    expect(shop.mailState()).toMatchObject({ waiting: 0, failed: 1 });
    post.trouble = '';
    await minutes(60);
    expect(post.letters).toEqual([]);
  });

  it('does not try an address again that the server refuses', async () => {
    order('b', { ...asha, email: 'refuse@mail.in' });
    order();
    await minutes(1);
    expect(post.letters.map(({ to }) => to)).toEqual(['asha@mail.in']);
    expect(list('failed')[0]).toMatchObject({ to: 'r•••@mail.in', problem: 'The mail server refused this address. Check how it is written.' });
  });

  it('does not send a letter again that was on its way when the server stopped', async () => {
    order();
    ctx.storage.sql.exec(`UPDATE mails SET state = 'sending' WHERE state = 'queued'`);
    shop = new Marketing(ctx, env);
    await minutes(60);
    expect(post.letters).toEqual([]);
    expect(list('failed')[0].problem).toContain('It may have arrived');
  });
});

it('sends the merchant a long report at any hour, without a link to stop', async () => {
  vi.setSystemTime(india('03:00', '2026-12-26'));
  const text = Array.from({ length: 60 }, (_, index) => `Part ${index}: ${'sales went well and '.repeat(4)}`).join('\n\n');
  shop.queueMail({ to: shop.mailAddress()!, who: null, kind: 'report', subject: 'Your shop this week', text, button: { label: 'Open the dashboard', url: `${SITE}/console#/report` } });
  await run();
  expect(post.letters[0]).toMatchObject({ to: 'shop@shop.in', subject: 'Your shop this week' });
  expect(post.letters[0].text).toContain('Part 59');
  expect(post.letters[0].text).toContain(`${SITE}/console#/report`); // Nobody counts the merchant's own clicks.
  expect(post.letters[0].text).not.toContain('Stop these offers');
});

it('keeps nothing personal of someone who deletes their details', async () => {
  await agree();
  order();
  shop.queueMail(offer());
  await run();
  shop.forgetContact('asha');
  await minutes(60);
  expect(JSON.stringify(ctx.storage.sql.exec('SELECT * FROM mails').toArray())).not.toMatch(/asha@mail|"who":"asha"|MG Road/);
  expect(subjects()).toEqual(['Your order is confirmed: White Linen Shirt']);
});

it('shows the real letter before a campaign starts', async () => {
  const html = await shop.letterHtml(offer({ coupon: { code: 'CODE-1234', percent: 10, until: '28 December' } }));
  expect(html).toContain('CODE-1234');
  expect(html).toContain('Classic Denim Jacket');
  expect(html).toContain('Stop these offers');
  expect(html).toContain(`${SITE}/photos/denim-jacket-400.webp`);
});
