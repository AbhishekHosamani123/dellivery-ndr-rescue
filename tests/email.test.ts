import { describe, expect, it } from 'vitest';
import { drawLetter, exampleLetter, orderNote, WHY, type Sheet } from '../src/letters.ts';
import { DESIGNS, freeFrom, MAILS_A_DAY, maskAddress, offerTime, OTHERS_A_DAY, readAccount, shopPath, TROUBLE, type Account, type Design } from '../src/mailbox.ts';
import type { ShopOrder } from '../src/orders.ts';
import { lock, readTicket, ticketFor, unlock } from '../src/seal.ts';
import { deliver, writeMessage, type Line, type Message } from '../src/smtp.ts';
import { toolsFor } from '../src/tools.ts';

const { readLetter } = (await import('./fake-mail.mjs' as string)) as { readLetter: (raw: string) => { subject: string; head: Record<string, string>; text: string; html: string } };

const message: Message = { from: { name: 'Shopi', address: 'shop@shop.in' }, to: 'asha@mail.in', subject: 'Your order', text: 'Hello', html: '<p>Hello</p>', at: Date.UTC(2026, 11, 25, 4, 30), id: '1' };

describe('a letter as text', () => {
  it('carries Hindi and Tamil in the name, the subject and the text', () => {
    const subject = 'आपका ऑर्डर आज आ रहा है, कृपया ₹1,198 नकद तैयार रखें। உங்கள் ஆர்டர் இன்று வருகிறது 🙂';
    const raw = writeMessage({ ...message, from: { name: 'प्रिया की दुकान और उसकी बहनें', address: 'shop@shop.in' }, subject, text: `${subject}\nசரி`, html: `<p>${subject}</p>` });
    expect(raw).toMatch(/^[\x20-\x7e\r\n]*$/); // Only plain letters travel.
    const letter = readLetter(raw);
    expect(letter.subject).toBe(subject);
    expect(letter.head.from).toBe('प्रिया की दुकान और उसकी बहनें <shop@shop.in>');
    expect(letter.text).toBe(`${subject}\r\nசரி`);
    expect(letter.html).toBe(`<p>${subject}</p>`);
  });

  it('keeps every line short, however long the words are', () => {
    const raw = writeMessage({ ...message, subject: 'very '.repeat(60), from: { name: 'A long shop name '.repeat(5), address: 'shop@shop.in' }, text: 'x'.repeat(5000), html: 'ி'.repeat(3000) });
    for (const line of raw.split('\r\n')) expect(line.length).toBeLessThanOrEqual(76);
    expect(raw.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(readLetter(raw).subject).toBe('very '.repeat(60).trim());
    expect(readLetter(raw).text).toBe('x'.repeat(5000));
  });

  it('cannot get a new line in its head from any value', () => {
    const evil = 'x\r\nBcc: thief@evil.in\r\n\r\nBuy this';
    const raw = writeMessage({ ...message, from: { name: `"${evil}`, address: `shop@shop.in>\r\nBcc: a@evil.in` }, to: `asha@mail.in\nBcc: b@evil.in`, subject: evil, stop: `https://shop.in/stop\r\nBcc: c@evil.in` });
    const head = raw.split('\r\n\r\n')[0];
    expect(head).not.toMatch(/^bcc:/im);
    expect(head.split('\r\n').map((line) => line.split(':')[0])).toEqual(['From', 'To', 'Subject', 'Date', 'Message-ID', 'List-Unsubscribe', 'List-Unsubscribe-Post', 'Auto-Submitted', 'MIME-Version', 'Content-Type']);
  });

  it('has the date, a number, and the button to stop only when there is one', () => {
    const { head } = readLetter(writeMessage(message));
    expect(head.date).toBe('Fri, 25 Dec 2026 04:30:00 +0000');
    expect(head['message-id']).toBe('<1@shop.in>');
    expect(head['list-unsubscribe']).toBeUndefined();
    const offer = readLetter(writeMessage({ ...message, stop: 'https://shop.in/mail/stop/1' })).head;
    expect(offer['list-unsubscribe']).toBe('<https://shop.in/mail/stop/1>');
    expect(offer['list-unsubscribe-post']).toBe('List-Unsubscribe=One-Click');
  });
});

/** Plays the mail server. It says `answers[n]` to the n-th thing it hears, in small pieces, and hangs up where there is none. */
function server(answers: string[], { opens = true, secure }: { opens?: boolean; secure?: Line } = {}) {
  const heard: string[] = [];
  let mouth: ReadableStreamDefaultController<Uint8Array>;
  const say = (text: string) => { for (const piece of text.match(/[^]{1,7}/g) ?? []) mouth.enqueue(new TextEncoder().encode(piece)); };
  const line = {
    readable: new ReadableStream<Uint8Array>({ start: (controller) => { mouth = controller; say(answers[0]); } }),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        heard.push(new TextDecoder().decode(chunk));
        if (heard.length < answers.length) say(answers[heard.length]);
        else if (heard.length === answers.length) mouth.close();
      },
    }),
    opened: opens ? Promise.resolve({}) : Promise.reject(new Error('no such server')),
    close: async () => { state.closed = true; },
    startTls: () => secure!,
  } as unknown as Line;
  const state = { line, heard, closed: false, asked: [] as unknown[], dial: (...asked: unknown[]) => { state.asked = asked; return line; } };
  return state;
}

const account: Account = { address: 'shop@shop.in', name: 'Shopi', host: 'mail.shop.in', port: 465, password: 'secret' };
const HELLO = '250-mail.shop.in\r\n250-SIZE 100\r\n250 AUTH LOGIN PLAIN\r\n';
const send = (one: ReturnType<typeof server>, text = 'Hello', to = 'asha@mail.in', by = account) => deliver(one.dial, by, to, text).then(() => 'sent', (error: { kind: string }) => error.kind);

describe('the talk with a mail server', () => {
  it('logs in, hands over the letter and says goodbye', async () => {
    const one = server(['220 hi\r\n', HELLO, '235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n', '250 kept\r\n', '221 bye\r\n']);
    expect(await send(one, 'First\r\n.dot\r\n..two\r\n.')).toBe('sent');
    expect(one.asked).toEqual([{ hostname: 'mail.shop.in', port: 465 }, { secureTransport: 'on', allowHalfOpen: false }]);
    expect(one.heard).toEqual(['EHLO [127.0.0.1]\r\n', `AUTH PLAIN ${btoa('\0shop@shop.in\0secret')}\r\n`, 'MAIL FROM:<shop@shop.in>\r\n', 'RCPT TO:<asha@mail.in>\r\n', 'DATA\r\n', 'First\r\n..dot\r\n...two\r\n..\r\n.\r\n', 'QUIT\r\n']);
    expect(one.closed).toBe(true);
  });

  it('uses the other way to log in when the server has only that one', async () => {
    const one = server(['220-hi\r\n220 there\r\n', '250-mail\r\n250 AUTH LOGIN XOAUTH2\r\n', '334 a\r\n', '334 b\r\n', '235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n', '250 kept\r\n', '221 bye\r\n']);
    expect(await send(one)).toBe('sent');
    expect(one.heard.slice(1, 4)).toEqual(['AUTH LOGIN\r\n', `${btoa('shop@shop.in')}\r\n`, `${btoa('secret')}\r\n`]);
  });

  it('turns on encryption on port 587 before it logs in, and forgets what came before', async () => {
    const secure = server(['', HELLO, '235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n', '250 kept\r\n', '221 bye\r\n']);
    const open = server(['220 hi\r\n', '250-mail\r\n250-STARTTLS\r\n250 AUTH PLAIN\r\n', '220 go\r\n250 AUTH PLAIN from a thief\r\n'], { secure: secure.line });
    expect(await send(open, 'Hello', 'asha@mail.in', { ...account, port: 587 })).toBe('sent');
    expect(open.asked[1]).toEqual({ secureTransport: 'starttls', allowHalfOpen: false });
    expect(open.heard).toEqual(['EHLO [127.0.0.1]\r\n', 'STARTTLS\r\n']); // No password here.
    expect(secure.heard[0]).toBe('EHLO [127.0.0.1]\r\n');
    expect(secure.heard[1]).toContain('AUTH PLAIN');
  });

  it('never sends the password when port 587 offers no encryption', async () => {
    const one = server(['220 hi\r\n', '250-mail\r\n250 AUTH PLAIN\r\n']);
    expect(await send(one, 'Hello', 'asha@mail.in', { ...account, port: 587 })).toBe('safety');
    expect(one.heard).toEqual(['EHLO [127.0.0.1]\r\n']);
  });

  it('says what went wrong', async () => {
    const upTo = (...answers: string[]) => server(['220 hi\r\n', HELLO, ...answers]);
    expect(await send(upTo('535-5.7.8 Username and Password not accepted.\r\n535 5.7.8 Learn more\r\n'))).toBe('password');
    expect(await send(upTo('454 4.7.0 Too many login attempts\r\n'))).toBe('busy');
    expect(await send(upTo('235 ok\r\n', '250 ok\r\n', '550 5.1.1 No such user\r\n'))).toBe('address');
    expect(await send(upTo('235 ok\r\n', '250 ok\r\n', '550-5.4.5 Daily user sending limit exceeded\r\n550 5.4.5 x\r\n'))).toBe('busy');
    expect(await send(upTo('235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n', '552 5.7.0 Refused\r\n'))).toBe('refused');
    expect(await send(server(['220 hi\r\n'], { opens: false }))).toBe('server');
  });

  it('knows whether a letter may have arrived when the connection breaks', async () => {
    expect(await send(server(['220 hi\r\n', HELLO, '235 ok\r\n', '250 ok\r\n']))).toBe('silent');
    expect(await send(server(['220 hi\r\n', HELLO, '235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n']))).toBe('unsure');
  });

  it('puts no address with a line break or a bracket into a command', async () => {
    const one = server(['220 hi\r\n']);
    for (const to of ['a@mail.in>\r\nRCPT TO:<b@mail.in', 'a@mail.in\nDATA', 'a b@mail.in', '<a@mail.in>', 'आशा@mail.in', 'a@mail']) expect(await send(one, 'Hello', to)).toBe('address');
    expect(one.heard).toEqual([]);
  });
});

describe('secrets', () => {
  it('locks the password so that only the same secret opens it', async () => {
    const [first, second] = [await lock('secret', 'पासवर्ड abcd'), await lock('secret', 'पासवर्ड abcd')];
    expect(first).not.toBe(second); // A fresh start each time.
    expect(first).not.toContain('abcd');
    expect(await unlock('secret', first)).toBe('पासवर्ड abcd');
    expect(await unlock('another secret', first)).toBeNull();
    const [iv, hidden] = first.split('.');
    expect(await unlock('secret', `${iv}.${hidden[0] === 'A' ? 'B' : 'A'}${hidden.slice(1)}`)).toBeNull();
  });

  it('signs links for one letter and one use', async () => {
    const ticket = await ticketFor('secret', 'stop', 12);
    expect(ticket).toMatch(/^12\.[\w-]{43}$/);
    expect(await readTicket('secret', 'stop', ticket)).toBe(12);
    expect(await readTicket('secret', 'confirm', ticket)).toBeNull();
    expect(await readTicket('another secret', 'stop', ticket)).toBeNull();
    for (const wrong of [ticket.replace('12.', '13.'), '12.', '12', '', `12.${'A'.repeat(43)}`, `${ticket}A`]) expect(await readTicket('secret', 'stop', wrong)).toBeNull();
  });

  it('leads only into our own shop', () => {
    expect(shopPath('https://shop.in/#/offer/CART-7KQ2/linen-shirt')).toBe('/#/offer/CART-7KQ2/linen-shirt');
    expect(shopPath('/chat#abc')).toBe('/chat#abc');
    for (const url of ['https://evil.in/x', '//evil.in/x', 'https://shop.in//evil.in/x', 'https://shop.in/\\evil.in/x', 'javascript:alert(1)']) expect(new URL(shopPath(url), 'https://shop.in').host).toBe('shop.in');
  });
});

describe('what the merchant types', () => {
  const typed = { address: ' priya@gmail.com ', name: 'Priya\r\nBcc: x', host: 'smtp.gmail.com', port: 465, password: 'abcd efgh ijkl mnop' };
  const fieldOf = (change: object, local = false) => { const read = readAccount({ ...typed, ...change }, local); return 'field' in read ? read.field : 'fine'; };

  it('becomes an account', () => {
    expect(readAccount(typed, false)).toEqual({ address: 'priya@gmail.com', name: 'Priya Bcc: x', host: 'smtp.gmail.com', port: 465, password: 'abcdefghijklmnop' });
    expect(readAccount({ ...typed, name: '' }, false)).toHaveProperty('name', 'Shopi');
  });

  it('must be an app password for Gmail', () => {
    expect(fieldOf({ password: 'my own password' })).toBe('password');
    expect(fieldOf({ password: 'my own password', host: 'smtp.zoho.in' })).toBe('fine');
    expect(fieldOf({ password: ' ' })).toBe('password');
  });

  it('may only name a public mail server and a mail port', () => {
    for (const host of ['', 'localhost', '127.0.0.1', '10.0.0.4', '192.168.1.1', '169.254.169.254', '0x7f000001', '2130706433', '[::1]', '::1', 'mail', 'db.internal', 'printer.local', 'a.localhost', 'smtp.gmail.com:25', 'smtp.gmail.com/x', 'user@smtp.gmail.com', 'smtp.gmail.com.', 'x\r\ny.com']) expect([host, fieldOf({ host })]).toEqual([host, 'host']);
    for (const port of [25, 2525, 0, 443, 465.5, '', null, '587; DROP']) expect(fieldOf({ port })).toBe('port');
    expect(fieldOf({ port: '587' })).toBe('fine');
  });

  it('may name a test server only while the shop runs on this computer', () => {
    const test = { host: 'localhost', port: 2525, password: 'x' };
    expect(fieldOf(test)).toBe('host');
    expect(readAccount({ ...typed, ...test }, true)).toHaveProperty('plain', true);
    expect(readAccount(typed, true)).not.toHaveProperty('plain');
  });
});

describe('when a letter may go out', () => {
  const india = (time: string) => Date.parse(`2026-12-25T${time}:00+05:30`);
  const none = { all: 0, news: 0 };

  it('sends offers from nine to nine in India', () => {
    expect(offerTime(india('08:59'))).toBe(india('09:00'));
    expect(offerTime(india('09:00'))).toBe(india('09:00'));
    expect(offerTime(india('20:59'))).toBe(india('20:59'));
    expect(offerTime(india('21:00'))).toBe(india('09:00') + 86_400_000);
    expect(offerTime(india('00:10'))).toBe(india('09:00'));
  });

  it('sends order news at any hour', () => expect(freeFrom(india('03:00'), 'news', none)).toBe(india('03:00')));

  it('stops at the limit of the day, and keeps room for order news', () => {
    const noon = india('12:00');
    const tomorrow = india('00:00') + 86_400_000;
    const offers = { all: OTHERS_A_DAY, news: 0 };
    expect(freeFrom(noon, 'offer', offers)).toBe(tomorrow + 9 * 3_600_000);
    expect(freeFrom(noon, 'confirm', offers)).toBe(tomorrow);
    expect(freeFrom(noon, 'news', offers)).toBe(noon);
    expect(freeFrom(noon, 'offer', { all: 120, news: 40 })).toBe(noon);
    expect(freeFrom(noon, 'news', { all: MAILS_A_DAY, news: 90 })).toBe(tomorrow);
  });

  it('shows an address without giving it away', () => expect(maskAddress('asha.rao@gmail.com')).toBe('a•••@gmail.com'));
});

describe('the design of a letter', () => {
  const sender = { name: 'Priya & Co <shop>', address: 'shop@shop.in', site: 'https://shop.in' };
  const evil = '"><img src=x onerror=alert(1)><script>\'&amp;';
  const order: ShopOrder = {
    id: 'SH-TEST', at: 0, name: `Asha${evil} Rao`, city: evil, to: { phone: '919812345678', email: 'asha@mail.in', address: evil, pincode: '411001' }, lines: [{ id: 'linen-shirt', qty: 2, size: evil, price: 599 }, { id: 'own-mug', name: evil, qty: 1, price: 1299 }],
    subtotal: 2497, discount: 250, coupon: evil, shipping: 0, codFee: 15, total: 2262, status: 'shipped', chat: null, awb: null, history: [], sample: false,
  };

  it('escapes every value', () => {
    const sheet: Sheet = { title: evil, text: evil, product: { id: evil, name: evil, price: 1, was: 2, photos: 1 }, coupon: { code: evil, percent: 5, until: evil }, order, step: 'shipped', button: { label: evil, url: `https://shop.in/${evil}` }, why: evil, stop: `https://shop.in/${evil}` };
    const { html } = drawLetter(sender, sheet);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Priya &amp; Co &lt;shop&gt;');
    // Every tag is one that we wrote, so no value has opened one.
    expect(new Set([...html.matchAll(/<([a-z]\w*)/gi)].map(([, tag]) => tag))).toEqual(new Set(['html', 'head', 'meta', 'title', 'body', 'div', 'table', 'tr', 'td', 'a', 'span', 'h1', 'p', 'img', 'b', 'br']));
  });

  it('shows an order with its products, what to pay and where it goes', () => {
    const note = orderNote(order, 'shipped')!;
    const { html, text } = drawLetter(sender, { ...note, order, step: 'shipped', button: { label: note.button.label, url: 'https://shop.in/x' }, why: WHY.news });
    for (const words of ['White Linen Shirt', '2 pieces', '₹1,198', '−₹250', '₹2,262', 'Pay in cash on delivery', '411001', 'https://shop.in/x']) {
      expect(html).toContain(words);
      expect(text).toContain(words);
    }
    expect(html).toContain('https://shop.in/photos/linen-shirt-400.webp');
    expect(html).not.toContain('919812345678'); // They know their own number.
    expect(text).not.toContain('Stop these offers');
  });

  it('writes about the steps that matter, and leads to the right place', () => {
    const at = (status: ShopOrder['status'], change: Partial<ShopOrder> = {}) => orderNote({ ...order, name: 'Asha Rao', ...change }, status);
    expect(at('packed')).toBeNull();
    expect(at('new')!.subject).toBe('Your order is confirmed: White Linen Shirt and 1 more');
    expect(at('shipped')!.text).toContain('Hi Asha, the courier has your order SH-TEST. Please keep ₹2,262 in cash ready.');
    expect(at('shipped', { history: [{ status: 'failed', at: 1 }] })!.title).toBe('Your order is on its way again');
    expect(at('failed', { chat: 'desk-chat' })!.button.path).toBe('/chat#desk-chat');
    expect(at('delivered')!.button.path).toBe('/#/p/linen-shirt');
  });

  it('asks for no cash when the order is paid', () => {
    const paid: ShopOrder = { ...order, paid: 'test', codFee: 0 };
    for (const step of ['new', 'shipped', 'cancelled', 'returned'] as const) {
      const note = orderNote(paid, step)!;
      expect(drawLetter(sender, { ...note, order: paid, step, button: { label: 'x', url: 'x' }, why: WHY.news }).text).not.toMatch(/cash ready|in cash|Cash fee|have to pay/);
    }
    expect(orderNote(paid, 'cancelled')!.text).toContain('You get your ₹2,262 back.');
  });

  it('has an example of every letter, with a text for programs that show no pages', () => {
    for (const design of Object.keys(DESIGNS) as Design[]) {
      const { subject, html, text } = exampleLetter(design, sender);
      expect(subject).not.toBe('');
      expect(html).toContain('Sent by Priya');
      expect(text).toContain('Sent by Priya & Co <shop>, shop@shop.in.');
      expect(html.includes('Stop these offers')).toBe(design === 'offer');
      expect(html).not.toMatch(/undefined|NaN|\[object/);
      expect(text).not.toMatch(/undefined|NaN|\[object/);
    }
  });
});

it('tells an AI app how sending goes, and lets it write only to the merchant', async () => {
  const asked: string[] = [];
  const answers: Record<string, object> = {
    '/email': { box: { address: 'shop@shop.in' }, trouble: null, today: 12, waiting: 0, failed: 1, agreed: 4, unconfirmed: 2, next: null },
    '/email/mails?list=failed': { rows: [{ kind: 'news', name: 'Asha Rao', to: 'a•••@mail.in', subject: 'Your order', at: 0, problem: TROUBLE.address }] },
  };
  const tools = toolsFor((path, init) => { asked.push(`${init?.method} ${path}`); return Response.json(answers[path] ?? { ok: true }); });
  const find = (name: string) => tools.find((one) => one.name === name)!;
  const status = await find('get_email_status').run({});
  expect(status).toMatchObject({ connected: true, sent_today: 12, failed_in_7_days: 1, last_failures: [{ kind: 'news', reason: TROUBLE.address }], agreed_to_offers: 4 });
  expect(JSON.stringify(status)).not.toMatch(/@|Asha/);
  expect(find('send_test_email')).toMatchObject({ kind: 'careful', shape: {} });
  await find('send_test_email').run({});
  expect(asked).toEqual(['GET /email', 'GET /email/mails?list=failed', 'POST /email/test']);
});
