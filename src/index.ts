/** HTTP routes: test hooks, customer chat, ops console and the TMS webhook. */

import { Hono, type Context } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Policy } from './agent.ts';
import { priceCart, type CartLine } from './catalogue.ts';
import { sha256, type Env } from './desk.ts';

export { Desk } from './desk.ts';

type App = { Bindings: Env };
const app = new Hono<App>();

const MAX_MESSAGE = 1000;
const SESSION_HOURS = 12;

/** Conversation ids start with their desk's id, so any request can find its desk. */
const deskIdFor = async (tmsKey: string) => (await sha256(tmsKey)).slice(0, 16);
const deskOf = (env: Env, conversationId: string) => env.DESK.get(env.DESK.idFromName(conversationId.split('-')[0]));

async function deskForKey(env: Env, tmsKey: string) {
  const id = await deskIdFor(tmsKey);
  const desk = env.DESK.get(env.DESK.idFromName(id));
  await desk.setUp(id, tmsKey, tmsKey === env.TMS_API_KEY);
  return desk;
}
const mainDesk = (env: Env) => deskForKey(env, env.TMS_API_KEY);

async function readText(c: Context<App>): Promise<string | null> {
  const body = await c.req.json<{ text?: unknown }>().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  return text && text.length <= MAX_MESSAGE ? text : null;
}

app.onError((error, c) => {
  console.error(error.name, c.req.method); // No path: it can hold a chat id.
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

// Test hooks for the contest's automated tests

app.use('/api/eval/*', async (c, next) => (c.env.EVAL_HOOKS === 'on' ? next() : c.notFound()));

app.post('/api/eval/conversations', async (c) => {
  const body = await c.req.json<{ awb?: unknown; tms_api_key?: unknown }>().catch(() => null);
  if (typeof body?.awb !== 'string' || typeof body.tms_api_key !== 'string') {
    return c.json({ error: 'Send "awb" and "tms_api_key".' }, 400);
  }
  const desk = await deskForKey(c.env, body.tms_api_key);
  const started = await desk.start(body.awb, true).catch(() => undefined);
  if (started === undefined) return c.json({ error: 'The TMS did not answer or refused the key.' }, 502);
  if (!started) return c.json({ error: 'No NDR found for this AWB.' }, 404);
  return c.json({ conversation_id: started.id, messages: started.messages.map(({ text }) => ({ text })) }, 201);
});

app.post('/api/eval/conversations/:id/messages', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Send "text".' }, 400);
  const replies = await deskOf(c.env, c.req.param('id')).receive(c.req.param('id'), text);
  if (!replies) return c.json({ error: 'No such conversation.' }, 404);
  return c.json({ messages: replies.map((reply) => ({ text: reply.text })) });
});

// Customer chat. The conversation id cannot be guessed and works as the login.

app.get('/api/chat/:id', async (c) => {
  const chat = await deskOf(c.env, c.req.param('id')).chat(c.req.param('id'));
  return chat ? c.json(chat) : c.json({ error: 'No such chat.' }, 404);
});

app.post('/api/chat/:id/messages', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a message.' }, 400);
  const replies = await deskOf(c.env, c.req.param('id')).receive(c.req.param('id'), text);
  return replies ? c.json({ messages: replies }) : c.json({ error: 'No such chat.' }, 404);
});

/** Lets a visitor try the chat: creates a failed delivery in the sandbox. */
app.post('/api/demo', async (c) => {
  const { reason, language, lines } = await c.req.json<{ reason?: string; language?: string; lines?: CartLine[] }>()
    .catch(() => ({ reason: '', language: '', lines: [] }));
  const { items, total } = priceCart(Array.isArray(lines) ? lines.slice(0, 20) : []);
  if (!items.length) return c.json({ error: 'The order has no products.' }, 400);
  const desk = await mainDesk(c.env);
  if (!(await desk.allowDemo())) return c.json({ error: 'Too many demo chats this hour. Please try later.' }, 429);
  const chat = await desk.createTest(
    pick(reason, ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED']),
    pick(language, ['en', 'hinglish', 'hi', 'ta']),
    'Demo Customer',
    { brand: 'Shopi', cod_amount: total, items: items.map(({ product, qty }) => ({ sku: product.id, name: product.name, qty })) },
  );
  return c.json(chat, 201);
});

const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : allowed[0]);

// Ops console

app.post('/api/login', async (c) => {
  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: '' }));
  const right = !!c.env.CONSOLE_PASSWORD && (await sha256(password ?? '')) === (await sha256(c.env.CONSOLE_PASSWORD));
  if (!right) return c.json({ error: 'Wrong password.' }, 401);
  const expires = Date.now() + SESSION_HOURS * 3_600_000;
  await setSignedCookie(c, 'session', String(expires), c.env.SESSION_SECRET, {
    httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Strict', path: '/', maxAge: SESSION_HOURS * 3600,
  });
  return c.json({ ok: true });
});

app.use('/api/ops/*', async (c, next) => {
  const expires = await getSignedCookie(c, c.env.SESSION_SECRET, 'session');
  if (!expires || Number(expires) < Date.now()) return c.json({ error: 'Please log in.' }, 401);
  await next();
});

app.get('/api/ops/metrics', async (c) => c.json(await (await mainDesk(c.env)).metrics()));

app.get('/api/ops/shipments', async (c) => {
  const { status, reason, brand, language, q, page } = c.req.query();
  return c.json(await (await mainDesk(c.env)).list({ status, reason, brand, language, q, page: Math.max(1, Number(page) || 1) }));
});

app.get('/api/ops/shipments/:awb', async (c) => {
  const detail = await (await mainDesk(c.env)).detail(c.req.param('awb'));
  return detail ? c.json(detail) : c.json({ error: 'No such shipment.' }, 404);
});

app.post('/api/ops/shipments/:awb/contact', async (c) => {
  const started = await (await mainDesk(c.env)).start(c.req.param('awb'));
  return started ? c.json(started) : c.json({ error: 'No such shipment.' }, 404);
});

app.post('/api/ops/contact-next', async (c) => c.json({ contacted: await (await mainDesk(c.env)).contactNext(20) }));

app.post('/api/ops/conversations/:id/takeover', async (c) => {
  await (await mainDesk(c.env)).control(c.req.param('id'), 'human');
  return c.json({ ok: true });
});

app.post('/api/ops/conversations/:id/release', async (c) => {
  await (await mainDesk(c.env)).control(c.req.param('id'), 'agent');
  return c.json({ ok: true });
});

app.post('/api/ops/conversations/:id/remind', async (c) => {
  await (await mainDesk(c.env)).remindNow(c.req.param('id'));
  return c.json({ ok: true });
});

app.post('/api/ops/conversations/:id/messages', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a message.' }, 400);
  const sent = await (await mainDesk(c.env)).sendAsOps(c.req.param('id'), text);
  return sent ? c.json({ ok: true }) : c.json({ error: 'Take over the chat first. Customers who opted out cannot be messaged.' }, 409);
});

app.get('/api/ops/brands', async (c) => c.json(await (await mainDesk(c.env)).brands()));

app.put('/api/ops/brands/:brand', async (c) => {
  const body = await c.req.json<Partial<Policy>>();
  const languages = (['en', 'hinglish', 'hi', 'ta'] as const).filter((language) => body.languages?.includes(language));
  if (!languages.length) return c.json({ error: 'Choose at least one language.' }, 400);
  await (await mainDesk(c.env)).saveBrand(c.req.param('brand'), {
    tone: body.tone === 'friendly' ? 'friendly' : 'formal',
    languages,
    allowPrepaid: body.allowPrepaid !== false,
    allowCancel: body.allowCancel !== false,
  });
  return c.json({ ok: true });
});

// The TMS calls this for ndr.created. The content is not trusted: it only makes us check the feed now.

app.post('/api/webhooks/tms', async (c) => {
  await (await mainDesk(c.env)).pollSoon();
  return c.json({ ok: true });
});

export default app;
