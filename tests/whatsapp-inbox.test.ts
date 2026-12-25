import { describe, expect, it, vi } from 'vitest';
import { forAi, phoneText, shownPhone, tickOf, wantsPerson } from '../src/chats.ts';
import type { Env } from '../src/desk.ts';
import type { News } from '../src/news.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { ctx: unknown; env: unknown; constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; } } }));
const { Inbox } = await import('../src/inbox.ts');
const { DatabaseSync } = await import('node:sqlite' as string); // Node's types are not part of this project.

const PHONE = '919800000001';

/** The real class of the shop on a database in memory, with one customer who asked for news. */
async function open() {
  const db = new DatabaseSync(':memory:');
  const exec = (query: string, ...values: unknown[]) => {
    if (!values.length && /;\s*\S/.test(query)) return db.exec(query);
    const rows = db.prepare(query).all(...values);
    return { toArray: () => rows };
  };
  const storage = { sql: { exec }, setAlarm: async () => {}, transactionSync: (work: () => void) => work() };
  const told: News[] = [];
  const shop = new Inbox({ storage, waitUntil() {}, getWebSockets: () => [{ send: (text: string) => told.push(JSON.parse(text)) }] } as unknown as DurableObjectState, {} as Env);
  shop.setSite('https://shop.test');
  shop.setShopPhone('919000000001');
  const order = shop.placeOrder([{ id: 'linen-shirt', qty: 1, size: 'M' }], 'browser-1');
  if (typeof order === 'string') throw new Error(order);
  let count = 0;
  const write = (text: string, phone = PHONE) => shop.incoming({ kind: 'message', id: `M${++count}`, phone, name: 'Asha', text });
  await write(`Send me news about order ${order.id}`);
  const [{ id }] = shop.inboxChats('', '');
  const said = () => shop.inboxChat(id)!.lines.map(({ by, text }) => [by, text.split('\n')[0].slice(0, 30)]);
  return { shop, order, write, id, said, db, told };
}

describe('the inbox', () => {
  it('writes down what the customer and the AI say, in this order', async () => {
    const { shop, order, write, said } = await open();
    await write('Where is my order?');
    expect(said()).toEqual([
      ['customer', `Send me news about order ${order.id}`.slice(0, 30)], ['ai', 'Thank you! We will send news a'],
      ['customer', 'Where is my order?'], ['ai', `Order ${order.id} (`.slice(0, 30)],
    ].map(([by, text]) => [by, expect.stringContaining(text.slice(0, 20))]));
    expect(shop.inboxCounts()).toEqual({ all: 1, unread: 1, person: 0, waiting: 0 });
    expect(shop.inboxChats('', '')[0]).toMatchObject({ name: 'Asha', phone: PHONE, unread: 2, person: false, last: { by: 'ai' } });
  });
  it('keeps the AI quiet while a person answers, and lets it answer again after that', async () => {
    const { shop, write, id, said } = await open();
    expect(shop.inboxTake(id, true)).toEqual({ phone: PHONE, rescue: null });
    await write('Is the shirt soft?');
    expect(said().at(-1)).toEqual(['customer', 'Is the shirt soft?']);
    expect(shop.inboxCounts()).toMatchObject({ person: 1, waiting: 1 });
    expect(await shop.inboxWrite(id, 'Yes, it is linen.')).toEqual({ phone: PHONE, rescue: null });
    expect(said().at(-1)).toEqual(['person', 'Yes, it is linen.']);
    expect(shop.inboxCounts().waiting).toBe(0);

    shop.inboxTake(id, false);
    await write('Where is my order?');
    expect(said().slice(-3).map(([by]) => by)).toEqual(['mark', 'customer', 'ai']);
  });
  it('takes the chat over when a person writes', async () => {
    const { shop, id, said } = await open();
    await shop.inboxWrite(id, 'Hello, this is the shop.');
    expect(said().slice(-2).map(([by]) => by)).toEqual(['mark', 'person']);
    expect(shop.inboxChats('person', '')).toHaveLength(1);
  });
  it('stops everything at STOP, also while a person answers', async () => {
    const { shop, write, id, said } = await open();
    shop.inboxTake(id, true);
    await write('Stop.');
    expect(said().at(-1)).toEqual(['ai', expect.stringContaining('You will get no more')]);
    expect(shop.inboxChat(id)!.out).toBe(true);
    expect(await shop.inboxWrite(id, 'One more thing')).toEqual({ error: expect.stringContaining('STOP') });
    await write('START');
    expect(shop.inboxChat(id)!.out).toBe(false);
  });
  it('remembers a STOP from the rescue chat, also for a number that never wrote to us', async () => {
    const { shop, id, db } = await open();
    shop.stopFor(PHONE);
    expect(shop.inboxChat(id)!.out).toBe(true);
    shop.stopFor('98000 00002');
    shop.stopFor('+91 98000 00002');
    expect(db.prepare(`SELECT phone, out FROM subscribers WHERE phone != ?`).all(PHONE).map((row: object) => ({ ...row }))).toEqual([{ phone: '919800000002', out: 1 }]);
  });
  it('writes order news into the chat, and does not call it an answer', async () => {
    const { shop, order, said } = await open();
    shop.move(order.id, 'packed');
    expect(said().at(-1)).toEqual(['news', expect.stringContaining('Your order')]);
    expect(shop.inboxChats('', '')[0].last.text).toContain('Thank you!');
  });
  it('hands a rescue chat over together with the chat', async () => {
    const { shop, order, write, id } = await open();
    shop.move(order.id, 'packed');
    shop.move(order.id, 'shipped');
    shop.beginFailure(order.id);
    const failed = { ...shop.order(order.id)!, chat: 'desk-chat' };
    (shop as unknown as { save(order: object): void }).save(failed);
    expect(await write('Come tomorrow')).toEqual({ chat: 'desk-chat', link: false, person: false });
    expect(shop.inboxTake(id, true)?.rescue).toBe('desk-chat');
    expect(await write('Please come tomorrow')).toEqual({ chat: 'desk-chat', link: false, person: true });
    expect(await shop.inboxWrite(id, 'We will')).toEqual({ phone: PHONE, rescue: 'desk-chat' });
  });
  it('gives the chat to a person when the customer asks for one', async () => {
    const { shop, write, said, id } = await open();
    await write('Can I talk to a person please?');
    expect(said().slice(-3).map(([by]) => by)).toEqual(['customer', 'mark', 'ai']);
    expect(shop.inboxCounts()).toMatchObject({ person: 1, waiting: 1 });
    await write('Hello? A real person?');
    expect(said().at(-1)![0]).toBe('customer');
    await shop.inboxWrite(id, 'Here I am.');
    expect(shop.inboxCounts()).toMatchObject({ person: 1, waiting: 0 });
  });
  it('tells open dashboards what is new, without the name, the number or the words', async () => {
    const { shop, write, id, told } = await open();
    const titles = () => told.splice(0).map((news) => news?.title).filter(Boolean);
    titles();
    await write('Where is my order? Asha');
    expect(JSON.stringify(told)).not.toMatch(/Asha|98000|order/);
    expect(told.find((news) => news)).toEqual({ title: 'New WhatsApp message', link: `inbox/${id}` });
    expect(told.at(-1)).toBeNull(); // The answer of the AI only makes the page load again.
    titles();
    await write('A person please');
    expect(titles()).toEqual(['A customer asks for a person on WhatsApp']);
    shop.numberChanged('', false);
    expect(titles()).toEqual([]);
    shop.numberChanged('', true);
    expect(titles()).toEqual(['WhatsApp is not linked any more']);
    expect(shop.shopPhone()).toBeNull();
  });
  it('saves nothing from strangers, and a repeated message only once', async () => {
    const { shop, said, write } = await open();
    expect(await write('Hi, is this Ravi?', '919800000009')).toBeNull();
    expect(shop.inboxCounts().all).toBe(1);
    const before = said().length;
    const twice = { kind: 'message', id: 'same', phone: PHONE, name: '', text: 'Hello' } as const;
    await shop.incoming(twice);
    await shop.incoming(twice);
    expect(said().filter(([, text]) => text === 'Hello')).toHaveLength(1);
    expect(said().length).toBe(before + 2);
  });
  it('finds chats by name, words and the last digits, and never by the hidden part of a number', async () => {
    const { shop } = await open();
    for (const good of ['asha', 'send me NEWS', '0001']) expect(shop.inboxChats('', good)).toHaveLength(1);
    for (const none of ['91980', '%', 'zzz']) expect(shop.inboxChats('', none)).toHaveLength(0);
    expect(shop.inboxChats('unread', '')).toHaveLength(1);
    shop.inboxRead(shop.inboxChats('', '')[0].id);
    expect(shop.inboxChats('unread', 'asha')).toHaveLength(0);
  });
  it('shows the ticks of a message', async () => {
    const { shop, id, db } = await open();
    const tick = () => shop.inboxChat(id)!.lines.at(-1)!.tick;
    expect(tick()).toBe('waiting');
    db.exec(`UPDATE outbox SET status = 'sent', wa_id = 'W1'`);
    expect(tick()).toBe('sent');
    shop.receipt({ kind: 'receipt', id: 'W1', seen: 'read' });
    expect(tick()).toBe('read');
    expect(shop.whatsappCounts().day).toEqual({ sent: 0, offers: 0, arrived: 0, read: 0, limit: 100 }); // No time was written down.
  });
});

describe('the rules of the inbox', () => {
  it('shows a whole number only to the owner and managers', () => {
    expect(shownPhone(PHONE, { role: 'owner' })).toBe('+91 98000 00001');
    expect(phoneText('14155550123')).toBe('+14155550123');
    for (const actor of [{ role: 'orders' }, { role: 'viewer' }, { role: 'owner', app: 'An AI app' }] as const) expect(shownPhone(PHONE, actor)).toBe('•••• 0001');
  });
  it('lets only STOP, START and joining through while a person answers', () => {
    for (const text of ['stop', ' STOP. ', 'Start', 'बंद करो', 'Send me news about order SH-ABCDEFGH2345', 'join-abc234']) expect(forAi(true, text)).toBe(true);
    for (const text of ['please stop by', 'hello', '', 'SH-1']) expect([forAi(true, text), forAi(false, text)]).toEqual([false, true]);
  });
  it('hears when a customer wants a person', () => {
    for (const text of ['Are you human?', 'A person please.', 'agent', 'I want to speak to someone', 'talk with the owner', 'CUSTOMER CARE number?', 'kisi se baat karni hai', 'मुझे किसी से बात करनी है']) expect(wantsPerson(text)).toBe(true);
    for (const text of ['shirt for a tall person', 'Where is my order?', 'aadmi ke liye shirt', 'I want to talk about my order', '']) expect(wantsPerson(text)).toBe(false);
  });
  it('turns the state of a message into ticks', () => {
    expect([tickOf('queued', null), tickOf('sent', null), tickOf('sent', 'delivered'), tickOf('failed', null), tickOf('skipped', null), tickOf(null, null)]).toEqual(['waiting', 'sent', 'delivered', 'failed', 'failed', 'sent']);
  });
});
