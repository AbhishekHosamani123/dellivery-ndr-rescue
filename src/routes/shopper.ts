/** What the shop's own pages call. Nobody has to log in for these. */

import { Hono, type Context } from 'hono';
import { maskContacts } from '../address.ts';
import { chooseProducts } from '../advice.ts';
import { sizesOf, type CartLine } from '../catalogue.ts';
import { readDetails, type Contact } from '../contacts.ts';
import type { Env } from '../desk.ts';
import { body, mainDesk, readText, shop, whole, type App } from '../http.ts';
import type { ShopOrder } from '../orders.ts';
import { mayReturn, RETURN_DAYS, RETURN_REASONS, type ReturnReason } from '../returns.ts';

export const shopper = new Hono<App>();
const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : allowed[0]);

/** The products without their cost, but with their stars and their place among the best sellers. */
shopper.get('/products', async (c) => {
  const store = shop(c.env);
  const [list, sold, reviews] = await Promise.all([store.products(), store.sold(), store.allReviews()]);
  const best = Object.keys(sold).sort((a, b) => sold[b] - sold[a]);
  return c.json(list.map(({ cost, own, ...open }) => {
    const stars = reviews.filter(({ product, hidden }) => product === open.id && !hidden).map((review) => review.stars);
    return { ...open, rank: best.indexOf(open.id) + 1 || undefined, reviews: stars.length, rating: stars.length ? stars.reduce((sum, one) => sum + one, 0) / stars.length : undefined };
  }));
});

/** What people buy together with a product, best first. Empty until the shop can tell. */
shopper.get('/partners/:id', async (c) => {
  const store = shop(c.env) as unknown as { partners(id: string): Promise<string[]> };
  return c.json(await store.partners(c.req.param('id')).catch(() => []));
});

type Sent = Record<string, unknown>;
/**
 * `who` is a random number that the browser made for itself. It is not a login, but it opens the shopper's own details.
 * So it only travels in the body of a request, never in an address, a log or an answer.
 */
const randomIn = (value: unknown) => (typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value) ? value : undefined);
const whoIn = (sent: Sent) => randomIn(sent.who);

function readShopper(sent: Sent): { lines: CartLine[]; who: string; code?: string; product?: string; search?: string } {
  const text = (value: unknown) => (typeof value === 'string' && value.length <= 60 ? value.trim() || undefined : undefined);
  return {
    lines: Array.isArray(sent.lines) ? sent.lines.filter((line) => line && typeof line === 'object').slice(0, 20) : [],
    who: whoIn(sent) ?? crypto.randomUUID(), code: text(sent.code), product: text(sent.product), search: text(sent.search),
  };
}

/** The shop tells us what is in the cart, which product is open and what was searched, so that the merchant can help. */
shopper.post('/visit', async (c) => {
  const sent = await body(c);
  const { lines, who, product, search } = readShopper(sent);
  const seen = product ? { product } : search ? { search: maskContacts(search), found: whole(sent.found, 0, 1000) ? sent.found : undefined }
    : sent.opened === true ? { opened: true } : { lines, checkout: sent.checkout === true };
  await shop(c.env).visit(who, seen);
  return c.json({ ok: true });
});

shopper.post('/offer', async (c) => {
  const store = shop(c.env);
  const [offer, phone] = await Promise.all([store.offer(readShopper(await body(c)).who), store.shopPhone()]);
  return c.json({ offer, whatsapp: phone });
});

shopper.post('/reviews', async (c) => {
  const { who, product } = readShopper(await body(c));
  return c.json(await shop(c.env).reviews(product ?? '', who));
});

shopper.post('/review', async (c) => {
  const sent = await body(c);
  const { who, product } = readShopper(sent);
  const text = typeof sent.text === 'string' ? sent.text.trim() : '';
  if (!product || !whole(sent.stars, 0, 5) || text.length > 300) return c.json({ error: 'Choose 1 to 5 stars, and write 300 letters at most.' }, 400);
  const problem = await shop(c.env).review(who, product, sent.stars, text);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

shopper.post('/coupon', async (c) => {
  const { code, lines, who } = readShopper(await body(c));
  const result = await shop(c.env).tryCoupon(code ?? '', lines, who);
  return typeof result === 'string' ? c.json({ error: result }, 409) : c.json(result);
});

// The shopper's own details

const RELOAD = { error: 'Please load the page again, then try once more.' };
const own = (contact: Contact | null) => {
  if (!contact) return null;
  const { who, at, confirmed, ...details } = contact;
  return { ...details, confirmed: confirmed !== null };
};

/** Gives the shopper's details, and saves them first when they are sent. */
shopper.post('/contact', async (c) => {
  const sent = await body(c);
  const who = whoIn(sent);
  if (!who) return c.json(RELOAD, 400);
  const store = shop(c.env);
  if (sent.details) {
    const details = readDetails(sent.details as Sent);
    if (typeof details === 'string') return c.json({ error: details }, 400);
    if (!(await store.allow('visit'))) return c.json({ error: 'Too many visitors right now. Please try later.' }, 429);
    await store.saveContact(who, details);
  }
  return c.json({ details: own(await store.contact(who)) });
});

shopper.delete('/contact', async (c) => {
  const who = whoIn(await body(c));
  if (!who) return c.json(RELOAD, 400);
  await shop(c.env).forgetContact(who);
  return c.json({ ok: true });
});

// Orders. What a shopper did with an order is kept in its notes, where the merchant reads it too.

const SHOPPER = 'Shopper';
const RETURNING = 'Wants to send it back.';

/** Whoever has the link may see the order, but not who made it. */
async function forShopper(env: Env, { customer, to, name, city, ...order }: ShopOrder) {
  const { notes } = (await shop(env).extras([order.id]))[order.id];
  return { ...order, returning: notes.some((note) => note.name === SHOPPER && note.text.startsWith(RETURNING)) };
}

shopper.post('/orders', async (c) => {
  const sent = await body(c);
  const { lines, who, code } = readShopper(sent);
  const details = sent.details ? readDetails(sent.details as Sent) : undefined;
  if (typeof details === 'string') return c.json({ error: details }, 400);
  if (details && !(details.phone && details.address && details.pincode)) return c.json({ error: 'The courier needs your mobile number, address and pincode.' }, 400);
  const extra = { key: randomIn(sent.key), paid: sent.paid === true ? 'test' : undefined }; // An order with a known key is not made again.
  const store = shop(c.env);
  const noSize = (await store.products()).find((product) => sizesOf(product).length && lines.some(({ id, size }) => id === product.id && !size));
  if (noSize) return c.json({ error: `Please choose a size for the ${noSize.name}.` }, 400);
  const order = await store.checkout(lines, who, code, details && { ...details, ...extra });
  if (typeof order === 'string') return c.json({ error: order }, 409);
  return c.json(await forShopper(c.env, order), 201);
});

shopper.get('/orders/:id', async (c) => {
  const order = await shop(c.env).order(c.req.param('id'));
  return order && !order.sample ? c.json(await forShopper(c.env, order)) : c.json({ error: 'No such order.' }, 404);
});

const NOT_YOURS = { error: 'An order can only be changed in the browser where it was made.' };
async function ownOrder(c: Context<App>): Promise<ShopOrder | null> {
  const who = whoIn(await body(c));
  const order = who && (await shop(c.env).order(c.req.param('id')!));
  return order && order.customer === who ? order : null;
}

shopper.post('/orders/:id/cancel', async (c) => {
  const order = await ownOrder(c);
  if (!order) return c.json(NOT_YOURS, 403);
  const store = shop(c.env);
  const cancelled = order.status === 'new' && (await store.move(order.id, 'cancelled'));
  if (!cancelled) return c.json({ error: 'The shop has packed this order already, so it cannot be cancelled here.' }, 409);
  await store.addNote(order.id, SHOPPER, 'Cancelled this order in the shop.');
  return c.json(await forShopper(c.env, cancelled));
});

/** The team gets a task and finds the reason in the notes of the order. */
shopper.post('/orders/:id/return', async (c) => {
  const order = await ownOrder(c);
  if (!order) return c.json(NOT_YOURS, 403);
  const { reason } = await body(c);
  if (typeof reason !== 'string' || !Object.hasOwn(RETURN_REASONS, reason)) return c.json({ error: 'Please choose a reason.' }, 400);
  const seen = await forShopper(c.env, order);
  if (seen.returning || !mayReturn(order, Date.now())) return c.json({ error: `You can ask for a return once, in the ${RETURN_DAYS} days after the delivery.` }, 409);
  const why = `${RETURN_REASONS[reason as ReturnReason]}.`;
  const store = shop(c.env);
  await store.addNote(order.id, SHOPPER, `${RETURNING} ${why}`);
  await store.addTodo({ title: `Arrange the return of order ${order.id}`, detail: `What the shopper said: ${why}`, member: null, by: 'the shop', urgent: false, due: null });
  return c.json({ ...seen, returning: true });
});

/** Creates a failed delivery in the TMS sandbox for this order. That starts the rescue chat. */
export async function failDelivery(c: Context<App>) {
  const { reason, language } = await c.req.json<{ reason?: string; language?: string }>().catch(() => ({ reason: '', language: '' }));
  const desk = await mainDesk(c.env);
  const id = c.req.param('id')!;
  const order = await shop(c.env).beginFailure(id);
  if (!order) return c.json({ error: 'This order cannot be marked as failed now.' }, 409);
  let chat: { id: string; awb: string } | null = null;
  try {
    if (await desk.allowDemo()) {
      const names = new Map((await shop(c.env).products()).map((product) => [product.id, product.name]));
      chat = await desk.createTest(
        pick(reason, ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED']),
        pick(language, ['en', 'hinglish', 'hi', 'ta']),
        order.name,
        { brand: 'Shopi', cod_amount: order.paid ? 0 : order.total, items: order.lines.map((line) => ({ sku: line.id, name: names.get(line.id) ?? line.id, qty: line.qty })) },
      );
    }
  } catch (error) {
    console.warn('Could not create the failed delivery:', error instanceof Error ? error.name : 'unknown');
  }
  const saved = await shop(c.env).endFailure(id, chat);
  const phone = chat && (await shop(c.env).phoneFor(id));
  if (chat && phone) await desk.linkWhatsapp(chat.id, phone);
  return chat ? c.json(await forShopper(c.env, saved), 201) : c.json({ error: 'The delivery system is busy. Please try again in a minute.' }, 502);
}

shopper.post('/orders/:id/fail', async (c, next) => {
  if ((await shop(c.env).order(c.req.param('id')))?.sample) return next();
  return failDelivery(c);
});

/** Finds products for a wish the shop's own search did not understand. The model may only choose from the catalogue. */
shopper.post('/ask', async (c) => {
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
