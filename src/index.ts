/** HTTP routes: test hooks, customer chat, ops console and the TMS webhook. */

import { Hono, type Context } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Policy } from './agent.ts';
import { answerMerchant, chooseProducts } from './advice.ts';
import { productById, type CartLine } from './catalogue.ts';
import { sha256, type Env } from './desk.ts';
import { NEXT, type OrderStatus, type ShopOrder } from './orders.ts';
import { authorize, checkPassword, connections, MERCHANT, withMcp } from './connect.ts';
import { mcpServer } from './mcp.ts';
import type { ProductChange } from './shop.ts';

export { Desk } from './desk.ts';
export { Shop } from './shop.ts';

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

// The shop

const shop = (env: Env) => env.SHOP.get(env.SHOP.idFromName('main'));
const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : allowed[0]);

app.get('/api/shop/products', async (c) => c.json((await shop(c.env).products()).map(({ id, price, was, stock, hidden }) => ({ id, price, was, stock, hidden }))));

app.post('/api/shop/orders', async (c) => {
  const { lines } = await c.req.json<{ lines?: CartLine[] }>().catch(() => ({ lines: [] }));
  const order = await shop(c.env).placeOrder(Array.isArray(lines) ? lines.filter((line) => line && typeof line === 'object').slice(0, 20) : []);
  return typeof order === 'string' ? c.json({ error: order }, 409) : c.json(order, 201);
});

app.get('/api/shop/orders/:id', async (c) => {
  const order = await shop(c.env).order(c.req.param('id'));
  return order && !order.sample ? c.json(order) : c.json({ error: 'No such order.' }, 404);
});

/** Creates a failed delivery in the TMS sandbox for this order. That starts the rescue chat. */
async function failDelivery(c: Context<App>) {
  const { reason, language } = await c.req.json<{ reason?: string; language?: string }>().catch(() => ({ reason: '', language: '' }));
  const desk = await mainDesk(c.env);
  const id = c.req.param('id')!;
  const order = await shop(c.env).beginFailure(id);
  if (!order) return c.json({ error: 'This order cannot be marked as failed now.' }, 409);
  let chat: { id: string; awb: string } | null = null;
  try {
    if (await desk.allowDemo()) {
      chat = await desk.createTest(
        pick(reason, ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED']),
        pick(language, ['en', 'hinglish', 'hi', 'ta']),
        order.name,
        { brand: 'Shopi', cod_amount: order.total, items: order.lines.map((line) => ({ sku: line.id, name: productById(line.id)!.name, qty: line.qty })) },
      );
    }
  } catch (error) {
    console.warn('Could not create the failed delivery:', error instanceof Error ? error.name : 'unknown');
  }
  const saved = await shop(c.env).endFailure(id, chat);
  return chat ? c.json(saved, 201) : c.json({ error: 'The delivery system is busy. Please try again in a minute.' }, 502);
}

app.post('/api/shop/orders/:id/fail', async (c, next) => {
  if ((await shop(c.env).order(c.req.param('id')))?.sample) return next();
  return failDelivery(c);
});

/** Finds products for a wish the shop's own search did not understand. The model may only choose from the catalogue. */
app.post('/api/shop/ask', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a message.' }, 400);
  if (!(await shop(c.env).allow('search'))) return c.json({ ids: [] });
  const products = (await shop(c.env).products()).filter((product) => !product.hidden && product.stock);
  try {
    return c.json({ ids: await chooseProducts(c.env.AI, text, products) });
  } catch {
    return c.json({ ids: [] });
  }
});

// Ops console

app.post('/api/login', async (c) => {
  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: '' }));
  const problem = await checkPassword(c.env, c.req.raw, password);
  if (problem) return c.json({ error: problem }, 401);
  const expires = Date.now() + SESSION_HOURS * 3_600_000;
  await setSignedCookie(c, 'session', String(expires), c.env.SESSION_SECRET, {
    httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Strict', path: '/', maxAge: SESSION_HOURS * 3600,
  });
  return c.json({ ok: true });
});

/** Everything the merchant can do. The dashboard reaches it with the login cookie, an AI app through `/mcp`. */
const ops = new Hono<App>();

app.use('/api/ops/*', async (c, next) => {
  const expires = await getSignedCookie(c, c.env.SESSION_SECRET, 'session');
  if (!expires || Number(expires) < Date.now()) return c.json({ error: 'Please log in.' }, 401);
  await next();
});

ops.get('/metrics', async (c) => c.json(await (await mainDesk(c.env)).metrics()));

ops.get('/shipments', async (c) => {
  const { status, reason, brand, language, q, page } = c.req.query();
  return c.json(await (await mainDesk(c.env)).list({ status, reason, brand, language, q, page: Math.max(1, Number(page) || 1) }));
});

ops.get('/shipments/:awb', async (c) => {
  const detail = await (await mainDesk(c.env)).detail(c.req.param('awb'));
  return detail ? c.json(detail) : c.json({ error: 'No such shipment.' }, 404);
});

ops.post('/shipments/:awb/contact', async (c) => {
  const started = await (await mainDesk(c.env)).start(c.req.param('awb'));
  return started ? c.json(started) : c.json({ error: 'No such shipment.' }, 404);
});

ops.post('/contact-next', async (c) => c.json({ contacted: await (await mainDesk(c.env)).contactNext(20) }));

ops.post('/conversations/:id/takeover', async (c) => {
  await (await mainDesk(c.env)).control(c.req.param('id'), 'human');
  return c.json({ ok: true });
});

ops.post('/conversations/:id/release', async (c) => {
  await (await mainDesk(c.env)).control(c.req.param('id'), 'agent');
  return c.json({ ok: true });
});

ops.post('/conversations/:id/remind', async (c) => {
  const sent = await (await mainDesk(c.env)).remindNow(c.req.param('id'));
  return c.json({ ok: true, sent });
});

ops.post('/conversations/:id/messages', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a message.' }, 400);
  const sent = await (await mainDesk(c.env)).sendAsOps(c.req.param('id'), text);
  return sent ? c.json({ ok: true }) : c.json({ error: 'Take over the chat first. Customers who opted out cannot be messaged.' }, 409);
});

ops.get('/brands', async (c) => c.json(await (await mainDesk(c.env)).brands()));

ops.put('/brands/:brand', async (c) => {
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

// Merchant dashboard: sales, orders and products

/** Adds how each rescue chat is going. */
async function withRescue(env: Env, orders: ShopOrder[]) {
  const chats = orders.flatMap((order) => order.chat ?? []);
  const outcomes: Record<string, { status: string; rescued: boolean }> = chats.length ? await (await mainDesk(env)).outcomes(chats) : {};
  return orders.map((order) => ({ ...order, rescue: (order.chat && outcomes[order.chat]) || null, next: NEXT[order.status] }));
}

const daysIn = (c: Context<App>) => ([7, 30, 90].includes(Number(c.req.query('days'))) ? Number(c.req.query('days')) : 30);

ops.get('/overview', async (c) => {
  const [report, rescue] = await Promise.all([shop(c.env).overview(daysIn(c)), mainDesk(c.env).then((desk) => desk.metrics())]);
  return c.json({ ...report, needsOps: rescue.needsOps });
});

ops.get('/orders', async (c) => {
  const { status, q, page } = c.req.query();
  const list = await shop(c.env).orders({ status, q, page: Math.max(1, Number(page) || 1) });
  return c.json({ ...list, rows: await withRescue(c.env, list.rows) });
});

ops.get('/orders.csv', async (c) => {
  const { status, q } = c.req.query();
  const { rows } = await shop(c.env).orders({ status, q, all: true });
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const table = rows.map((order) => [order.id, new Date(order.at).toISOString(), order.name, order.city,
    order.lines.map((line) => `${productById(line.id)?.name} x ${line.qty}`).join('; '), order.total, order.status, order.sample ? 'yes' : 'no']);
  const text = [['Order', 'Placed', 'Customer', 'City', 'Items', 'Total', 'Status', 'Sample'], ...table].map((row) => row.map(cell).join(',')).join('\r\n');
  return c.body(`\uFEFF${text}`, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"' });
});

ops.get('/orders/:id', async (c) => {
  const order = await shop(c.env).order(c.req.param('id'));
  return order ? c.json((await withRescue(c.env, [order]))[0]) : c.json({ error: 'No such order.' }, 404);
});

ops.post('/orders/:id/status', async (c) => {
  const { status } = await c.req.json<{ status?: OrderStatus }>().catch(() => ({ status: undefined }));
  const order = status && (await shop(c.env).move(c.req.param('id'), status));
  return order ? c.json((await withRescue(c.env, [order]))[0]) : c.json({ error: 'The order has moved on. Please check it again.' }, 409);
});

ops.post('/orders/:id/fail', failDelivery);

ops.get('/products', async (c) => {
  const [products, sold] = await Promise.all([shop(c.env).products(), shop(c.env).sold()]);
  return c.json(products.map((product) => ({ ...product, sold: sold[product.id] ?? 0 })));
});

ops.put('/products/:id', async (c) => {
  const { price, stock, hidden } = await c.req.json<ProductChange>().catch(() => ({}) as ProductChange);
  const whole = (value: number | undefined, from: number, to: number) => value === undefined || (Number.isInteger(value) && value >= from && value <= to);
  if (!whole(price, 1, 100_000)) return c.json({ error: 'The price must be a whole number from 1 to 1,00,000.' }, 400);
  if (!whole(stock, 0, 10_000)) return c.json({ error: 'The stock must be a whole number from 0 to 10,000.' }, 400);
  const saved = await shop(c.env).changeProduct(c.req.param('id'), { price, stock, hidden: hidden === undefined ? undefined : !!hidden });
  return saved ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

ops.put('/samples', async (c) => {
  const { on } = await c.req.json<{ on?: boolean }>().catch(() => ({ on: true }));
  await shop(c.env).showSamples(on !== false);
  return c.json({ ok: true });
});

ops.post('/ask', async (c) => {
  const question = await readText(c);
  if (!question) return c.json({ error: 'Please type a question.' }, 400);
  if (!(await shop(c.env).allow('advice'))) return c.json({ error: 'Too many questions this hour. Please try later.' }, 429);
  const [report, products, sold, rescue] = await Promise.all([
    shop(c.env).overview(30), shop(c.env).products(), shop(c.env).sold(), mainDesk(c.env).then((desk) => desk.metrics()),
  ]);
  try {
    return c.json({ text: await answerMerchant(c.env.AI, question, report, products, sold, rescue) });
  } catch {
    return c.json({ error: 'The AI did not answer. Please try again.' }, 502);
  }
});

// AI apps that are connected through MCP

ops.get('/connections', async (c) => c.json(await connections(c.env)));

ops.delete('/connections/:id', async (c) => {
  await c.env.OAUTH_PROVIDER.revokeGrant(c.req.param('id'), MERCHANT);
  return c.json({ ok: true });
});

app.route('/api/ops', ops);
app.route('/authorize', authorize);

// The TMS calls this for ndr.created. The content is not trusted: it only makes us check the feed now.

app.post('/api/webhooks/tms', async (c) => {
  await (await mainDesk(c.env)).pollSoon();
  return c.json({ ok: true });
});

export default withMcp(app, (env, canChange) => mcpServer((path, init) => ops.request(path, init, env), canChange));
