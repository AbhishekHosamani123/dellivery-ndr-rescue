/** HTTP routes: test hooks, customer chat, ops console and the TMS webhook. */

import { linkStatus } from './whatsapp.ts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Policy } from './agent.ts';
import { describe } from './activity.ts';
import { authorize, checkPassword, connections, MERCHANT, withMcp } from './connect.ts';
import type { Env } from './desk.ts';
import { body, spanIn, deskForKey, deskOf, loadProducts, mainDesk, readText, shop, whole, type App, type Ops, type Words } from './http.ts';
import { mcpServer } from './mcp.ts';
import { lineName, NEXT, type Agreed, type OrderStatus, type ShopOrder } from './orders.ts';
import { hideKeys, withoutContacts } from './privacy.ts';
import { isGrouping } from './reports.ts';
import { GUEST, hidesPeople, may, OWNER, ROLES, TEAM_ROLES, type Actor, type Role } from './roles.ts';
import { askRoutes } from './routes/ask.ts';
import { assistant } from './routes/assistant.ts';
import { automation, automationWords } from './routes/automation.ts';
import { cash, cashWords } from './routes/cash.ts';
import { email, emailPublic, emailWords } from './routes/email.ts';
import { inbox, inboxWords } from './routes/inbox.ts';
import { insights, insightsWords } from './routes/insights.ts';
import { marketing, marketingPublic, marketingWords } from './routes/marketing.ts';
import { owner, ownerWords } from './routes/owner.ts';
import { products, productsPublic, productsWords } from './routes/products.ts';
import { failDelivery, shopper } from './routes/shopper.ts';
import { stock, stockWords } from './routes/stock.ts';
import { video } from './routes/video.ts';
import { whatsapp, whatsappPublic, whatsappWords } from './routes/whatsapp.ts';
import type { Call } from './tools.ts';

export { Desk } from './desk.ts';
export { Shop } from './owner.ts';

const app = new Hono<App>();

const SESSION_HOURS = 12;
const TOO_BIG = { onError: (c: Context) => c.json({ error: 'This is too much text at once.' }, 413) };
/** The team also sends photos of products. */
const limits = { team: bodyLimit({ maxSize: 12_000_000, ...TOO_BIG }), everybody: bodyLimit({ maxSize: 32_000, ...TOO_BIG }) };
const WORDS: Words = { ...automationWords, ...cashWords, ...emailWords, ...inboxWords, ...insightsWords, ...marketingWords, ...ownerWords, ...productsWords, ...stockWords, ...whatsappWords };

app.onError((error, c) => {
  console.error(error.name, c.req.method); // No path: it can hold a chat id.
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

app.use('/api/*', (c, next) => limits[c.req.path.startsWith('/api/ops/') ? 'team' : 'everybody'](c, next));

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

app.post('/api/chat/:id/call', async (c) => {
  const id = c.req.param('id');
  const { step, language } = await body(c);
  const desk = deskOf(c.env, id);
  if (step !== 'answer') {
    await desk.endCall(id);
    return c.json({ ok: true });
  }
  const call = await desk.answerCall(id, language === 'en' || language === 'hi' || language === 'ta' ? language : undefined);
  return call ? c.json(call) : c.json({ error: 'There is nothing left to talk about.' }, 409);
});

// Ops console

app.post('/api/login', async (c) => {
  const { password, guest } = await body(c);
  const actor = guest === true ? ((await shop(c.env).guests()) ? GUEST : 'The shop has no guest view now.') : await checkPassword(c.env, c.req.raw, password);
  if (typeof actor === 'string') return c.json({ error: actor }, 401);
  const expires = Date.now() + SESSION_HOURS * 3_600_000;
  await setSignedCookie(c, 'session', `${expires}.${actor.id}`, c.env.SESSION_SECRET, {
    httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Strict', path: '/', maxAge: SESSION_HOURS * 3600,
  });
  return c.json({ ok: true });
});

/** The login page asks if it may offer the guest view. */
app.get('/api/guests', async (c) => c.json({ on: await shop(c.env).guests() }));

app.post('/api/logout', (c) => {
  deleteCookie(c, 'session', { path: '/' });
  return c.json({ ok: true });
});

const ops = new Hono<Ops>();

app.use('/api/ops/*', async (c, next) => {
  const [expires, id] = ((await getSignedCookie(c, c.env.SESSION_SECRET, 'session')) || '').split('.');
  if (!id || !(Number(expires) > Date.now())) return c.json({ error: 'Please log in.' }, 401);
  c.set('actor' as never, { id } as never);
  await next();
});

/** Checks the person's role on every request, and writes down what was changed. */
ops.use('*', async (c, next) => {
  const known = c.env.ACTOR ?? (c.get('actor') as Actor | undefined);
  const person = known && (await shop(c.env).member(known.id));
  if (!person) return c.json({ error: 'Please log in.' }, 401);
  const actor: Actor = { ...person, app: known.app };
  const path = c.req.path.replace(/^\/api\/ops/, '');
  if (!may(actor.role, c.req.method, path)) return c.json({ error: actor.role === 'demo' ? 'This is a demo. Only the owner can do this, after logging in.' : `Your role (${ROLES[actor.role].name}) cannot do this.` }, 403);
  c.set('actor', actor);
  await next();
  if (!c.res.ok) return;
  if (hidesPeople(actor.role) && c.res.headers.get('Content-Type')?.includes('application/json')) c.res = c.json(withoutContacts(await c.res.json()));
  if (c.req.method === 'GET') {
    if (actor.app && path.startsWith('/contacts')) await shop(c.env).log(actor, 'Read contact details of customers', 'customers');
    return;
  }
  const sent = (await c.req.json<Record<string, unknown> | null>().catch(() => null)) ?? {};
  if (path === '/orders/bulk') sent.ids = ((await c.res.clone().json()) as { moved: string[] }).moved; // Some may have been refused.
  await loadProducts(c.env);
  const done = describe(c.req.method, path, sent, WORDS);
  if (done) await shop(c.env).log(actor, ...done);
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

/** Someone who may not see customers gets a short name for each chat, because its real number opens the whole chat. */
const chatId = async (c: Context<Ops>) => {
  const id = c.req.param('id') ?? '';
  return id.includes('hidden-') ? (await (await mainDesk(c.env)).chatIds()).find((one) => hideKeys(one) === id) ?? id : id;
};

ops.post('/conversations/:id/call', async (c) => {
  const problem = await (await mainDesk(c.env)).ring(await chatId(c));
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

ops.post('/conversations/:id/takeover', async (c) => {
  await (await mainDesk(c.env)).control(await chatId(c), 'human');
  return c.json({ ok: true });
});

ops.post('/conversations/:id/release', async (c) => {
  await (await mainDesk(c.env)).control(await chatId(c), 'agent');
  return c.json({ ok: true });
});

ops.post('/conversations/:id/remind', async (c) => {
  const sent = await (await mainDesk(c.env)).remindNow(await chatId(c));
  return c.json({ ok: true, sent });
});

ops.post('/conversations/:id/messages', async (c) => {
  if (c.get('actor').role === 'demo' && (await shop(c.env).shopPhone())) return c.json({ error: 'This is a demo. Only the owner can write to customers while WhatsApp is linked.' }, 403);
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a message.' }, 400);
  const sent = await (await mainDesk(c.env)).sendAsOps(await chatId(c), text);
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
    calls: body.calls === true,
  });
  return c.json({ ok: true });
});

// Merchant dashboard: sales, orders and products

/** Adds how each rescue chat is going, who does the order, and notes. */
async function withRescue(env: Env, orders: ShopOrder[]) {
  const chats = orders.flatMap((order) => order.chat ?? []);
  const extras = await shop(env).extras(orders.map(({ id }) => id));
  const outcomes: Record<string, { status: string; rescued: boolean; agreed: Agreed }> = chats.length ? await (await mainDesk(env)).outcomes(chats) : {};
  // The shopper's browser number stays here: it opens their saved details.
  return orders.map(({ customer, ...order }) => ({ ...order, ...extras[order.id], rescue: (order.chat && outcomes[order.chat]) || null, next: NEXT[order.status] }));
}

ops.get('/overview', async (c) => {
  const store = shop(c.env);
  const span = spanIn(c);
  const [report, rescue, health, daily] = await Promise.all([store.overview(span), mainDesk(c.env).then((desk) => desk.metrics()), store.health(), store.daily(span)]);
  return c.json({ ...report, health, needsOps: rescue.needsOps, rescued: rescue.rescued, contacted: rescue.contacted, daily });
});

/** Reads the same filters for the list and its download. */
function orderFilter(c: Context<Ops>) {
  const { status, q, view, who, sort, up } = c.req.query();
  return { status, q, view, member: who === 'me' ? c.get('actor').id : who, sort, up: up === '1' };
}

ops.get('/orders', async (c) => {
  const store = shop(c.env);
  const [list, views] = await Promise.all([store.orders({ ...orderFilter(c), page: Math.max(1, Number(c.req.query('page')) || 1) }), store.viewCounts()]);
  return c.json({ ...list, views, rows: await withRescue(c.env, list.rows) });
});

/** Packs or assigns many orders at once. */
ops.post('/orders/bulk', async (c) => {
  const { ids, status, member } = await body(c);
  const list = Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === 'string'))].slice(0, 100) : [];
  if (!list.length) return c.json({ error: 'Choose at least one order.' }, 400);
  if (typeof member === 'string') return (await shop(c.env).assign(list, member)) ? c.json({ moved: list, refused: [] }) : c.json({ error: 'This person is not in the team.' }, 400);
  if (!['packed', 'shipped', 'delivered'].includes(String(status))) return c.json({ error: 'Choose packed, shipped or delivered.' }, 400);
  const result = await shop(c.env).moveMany(list, status as OrderStatus);
  return result.moved.length ? c.json(result) : c.json({ error: 'None of these orders can take this step now.' }, 409);
});

ops.get('/orders.csv', async (c) => {
  const { rows } = await shop(c.env).orders({ ...orderFilter(c), all: true });
  await loadProducts(c.env);
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const table = rows.map((order) => [order.id, new Date(order.at).toISOString(), order.name, order.city,
    order.lines.map((line) => `${lineName(line)} x ${line.qty}`).join('; '), order.total, order.status, order.sample ? 'yes' : 'no']);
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

ops.post('/orders/:id/fail', (c) => failDelivery(c as unknown as Context<App>));

ops.post('/orders/:id/notes', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please type a note.' }, 400);
  const { name, app } = c.get('actor');
  return (await shop(c.env).addNote(c.req.param('id'), app ? `${name}, with ${app}` : name, text)) ? c.json({ ok: true }, 201) : c.json({ error: 'No such order.' }, 404);
});
ops.put('/samples', async (c) => {
  const { on } = await c.req.json<{ on?: boolean }>().catch(() => ({ on: true }));
  await shop(c.env).showSamples(on !== false);
  return c.json({ ok: true });
});

// The team, tasks, activity and reports

/** A line that stays open. The shop says on it that something has changed. */
ops.get('/live', (c) => (c.req.header('Upgrade') === 'websocket' ? shop(c.env).fetch(new Request(c.req.raw, { headers: [...c.req.raw.headers, ['role', c.get('actor').role]] })) : c.json({ error: 'Open this address as a WebSocket.' }, 426)));

/** What every page of the dashboard needs: who is logged in, and what waits. */
ops.get('/me', async (c) => {
  const actor = c.get('actor');
  const business = may(actor.role, 'GET', '/campaigns');
  const store = shop(c.env);
  const [counts, needsOps, proposals] = await Promise.all([store.orderCounts(), mainDesk(c.env).then((desk) => desk.waiting()), business ? store.proposals() : []]);
  return c.json({ actor, counts, needsOps, proposals: proposals.filter(({ state }) => state === 'waiting').length });
});

ops.get('/tasks', async (c) => {
  const store = shop(c.env);
  const [chats, failed] = await Promise.all([mainDesk(c.env).then((desk) => desk.waiting()), store.orders({ status: 'failed', all: true })]);
  const again = (await withRescue(c.env, failed.rows.filter(({ chat }) => chat).slice(0, 100))).filter((order) => order.rescue?.rescued).map(({ id }) => id);
  return c.json(await store.tasks({ chats, again, business: may(c.get('actor').role, 'GET', '/campaigns') }));
});

ops.post('/tasks', async (c) => {
  const { title, detail, member, urgent, due } = await body(c);
  const name = typeof title === 'string' ? title.trim() : '';
  if (!name || name.length > 120) return c.json({ error: 'Give the task a name of 120 letters at most.' }, 400);
  if (due !== undefined && due !== null && !whole(due, 0, 4_102_444_800_000)) return c.json({ error: 'Choose a valid day.' }, 400);
  const made = await shop(c.env).addTodo({ title: name, detail: typeof detail === 'string' ? detail.trim().slice(0, 500) : '', member: typeof member === 'string' && member ? member : null, by: c.get('actor').name, urgent: urgent === true, due: (due as number | undefined) ?? null });
  return typeof made === 'string' ? c.json({ error: made }, 400) : c.json(made, 201);
});

ops.post('/tasks/:key/done', async (c) => ((await shop(c.env).finishTodo(Number(c.req.param('key').replace('todo-', '')), c.get('actor').name)) ? c.json({ ok: true }) : c.json({ error: 'This task is done already, or it finishes by itself when the work is done.' }, 409)));

ops.post('/tasks/:key/skip', async (c) => {
  const { skip } = await body(c);
  if (skip === false) await shop(c.env).unskipTask(c.req.param('key'));
  else await shop(c.env).skipTask(c.req.param('key').slice(0, 60), c.get('actor').name);
  return c.json({ ok: true });
});

const isRole = (role: unknown): role is Exclude<Role, 'owner' | 'demo'> => (TEAM_ROLES as unknown[]).includes(role);

ops.get('/team', async (c) => c.json(await shop(c.env).team()));

ops.post('/team', async (c) => {
  const { name, role } = await body(c);
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean || clean.length > 40 || !isRole(role)) return c.json({ error: 'Type a name of 40 letters at most, and choose a role.' }, 400);
  const made = await shop(c.env).addMember(clean, role);
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made, 201);
});

/** Lets anybody look at the dashboard, without customer data and without changing anything. */
ops.put('/team/guests', async (c) => {
  const { on } = await body(c);
  await shop(c.env).letGuestsIn(on === true);
  return c.json({ ok: true });
});

ops.put('/team/:id', async (c) => {
  const { role } = await body(c);
  if (!isRole(role)) return c.json({ error: 'Choose a role.' }, 400);
  return (await shop(c.env).changeMember(c.req.param('id'), role)) ? c.json({ ok: true }) : c.json({ error: 'No such person.' }, 404);
});

ops.delete('/team/:id', async (c) => {
  for (const one of await connections(c.env)) if (one.member === c.req.param('id')) await c.env.OAUTH_PROVIDER.revokeGrant(one.id, MERCHANT);
  return (await shop(c.env).removeMember(c.req.param('id'))) ? c.json({ ok: true }) : c.json({ error: 'No such person.' }, 404);
});

ops.get('/activity', async (c) => c.json(await shop(c.env).activity({ who: c.req.query('who'), page: Math.max(1, Number(c.req.query('page')) || 1) })));

ops.get('/report', async (c) => {
  const { by, days = '30', to, city, status, product } = c.req.query();
  if (!isGrouping(by) || !whole(Number(days), 1, 1500)) return c.json({ error: 'Choose a grouping, and at most 1500 days.' }, 400);
  return c.json(await shop(c.env).report({ by, days: Number(days), to, city, status, product }));
});

// AI apps that are connected through MCP. The owner sees all of them, others only their own.

const connectionsOf = async (env: Env, actor: Actor) => (await connections(env)).filter(({ member }) => actor.role === 'owner' || member === actor.id);

ops.get('/setup', async (c) => {
  const [done, { state }, apps] = await Promise.all([shop(c.env).setup(), linkStatus(c.env), connections(c.env)]);
  return c.json({ ...done, whatsapp: state === 'connected' || state === 'reconnecting', ai: apps.length > 0 });
});

ops.get('/connections', async (c) => c.json(await connectionsOf(c.env, c.get('actor'))));

ops.delete('/connections/:id', async (c) => {
  if (!(await connectionsOf(c.env, c.get('actor'))).some(({ id }) => id === c.req.param('id'))) return c.json({ error: 'No such connection.' }, 404);
  await c.env.OAUTH_PROVIDER.revokeGrant(c.req.param('id'), MERCHANT);
  return c.json({ ok: true });
});

/** The dashboard's own chat and the connected AI apps call the same routes as the dashboard, as this person. */
const callAs = (env: Env, origin: string, id: string, app: string): Call => {
  const asPerson = Object.assign(Object.create(env) as Ops['Bindings'], { ACTOR: { id, app } });
  return (path, init) => ops.request(origin + path, init, asPerson); // Links in offers lead to the address that was used here.
};

for (const part of [askRoutes(callAs), automation, cash, email, inbox, insights, marketing, owner, products, stock, whatsapp]) ops.route('/', part);
app.route('/api/ops', ops);
app.route('/api/shop', shopper);
app.route('/api/shop', assistant);
for (const part of [emailPublic, marketingPublic, productsPublic, video, whatsappPublic]) app.route('/', part);
app.route('/authorize', authorize);

// The TMS calls this for ndr.created. The content is not trusted: it only makes us check the feed now.

app.post('/api/webhooks/tms', async (c) => {
  await (await mainDesk(c.env)).pollSoon();
  return c.json({ ok: true });
});

/** An AI app works with the role of the person who connected it. The role is read again on every call. */
export default withMcp(app, (env, origin, allowed, { member = OWNER.id, app: name = 'an AI app' }) => mcpServer(callAs(env, origin, member, name), allowed));
