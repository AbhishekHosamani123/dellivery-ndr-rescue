/** What the shop's own pages call. Nobody has to log in for these. */

import { Hono, type Context } from 'hono';
import { chooseProducts } from '../advice.ts';
import { productById, type CartLine } from '../catalogue.ts';
import { loadProducts, mainDesk, readText, shop, type App } from '../http.ts';

export const shopper = new Hono<App>();
const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : allowed[0]);

shopper.get('/products', async (c) => {
  const [list, ratings] = await Promise.all([shop(c.env).products(), shop(c.env).ratings()]);
  return c.json(list.map(({ cost, own, ...open }) => ({ ...open, rating: ratings[open.id]?.average, reviews: ratings[open.id]?.count ?? 0 })));
});

interface Shopper { lines: CartLine[]; who: string; code?: string; product?: string; checkout: boolean }
/** `who` is a random number that the browser made for itself. It joins a cart to an order, and is not a login. */
async function readShopper(c: Context<App>): Promise<Shopper> {
  const body = await c.req.json<Partial<Record<keyof Shopper, unknown>>>().catch(() => ({}) as Partial<Record<keyof Shopper, unknown>>);
  const text = (value: unknown) => (typeof value === 'string' && value.length <= 60 ? value : undefined);
  return {
    lines: Array.isArray(body.lines) ? body.lines.filter((line) => line && typeof line === 'object').slice(0, 20) : [],
    who: text(body.who)?.match(/^[0-9a-f-]{36}$/)?.[0] ?? crypto.randomUUID(),
    code: text(body.code), product: text(body.product), checkout: body.checkout === true,
  };
}

/** The shop tells us what is in the cart and which product is open, so that an offer can fit. */
shopper.post('/visit', async (c) => {
  const { lines, who, product, checkout } = await readShopper(c);
  await shop(c.env).visit(who, product ? { product } : { lines, checkout });
  return c.json({ ok: true });
});

shopper.post('/offer', async (c) => {
  const store = shop(c.env);
  const [offer, phone] = await Promise.all([store.offer((await readShopper(c)).who), store.shopPhone()]);
  return c.json({ offer, whatsapp: phone });
});

shopper.post('/reviews', async (c) => {
  const { who, product } = await readShopper(c);
  return c.json(await shop(c.env).reviews(product ?? '', who));
});

shopper.post('/review', async (c) => {
  const input = await c.req.raw.clone().json<{ stars?: unknown; text?: unknown }>().catch(() => null);
  const { who, product } = await readShopper(c);
  const stars = Number(input?.stars);
  const text = typeof input?.text === 'string' ? input.text.trim() : '';
  if (!product || !Number.isInteger(stars) || stars < 0 || stars > 5 || text.length > 300) return c.json({ error: 'Choose 1 to 5 stars, and write 300 letters at most.' }, 400);
  const problem = await shop(c.env).review(who, product, stars, text);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

shopper.post('/coupon', async (c) => {
  const { code, lines, who } = await readShopper(c);
  const result = await shop(c.env).tryCoupon(code ?? '', lines, who);
  return typeof result === 'string' ? c.json({ error: result }, 409) : c.json(result);
});

shopper.post('/orders', async (c) => {
  const { lines, who, code } = await readShopper(c);
  const order = await shop(c.env).checkout(lines, who, code);
  return typeof order === 'string' ? c.json({ error: order }, 409) : c.json(order, 201);
});

shopper.get('/orders/:id', async (c) => {
  const order = await shop(c.env).order(c.req.param('id'));
  if (!order || order.sample) return c.json({ error: 'No such order.' }, 404);
  const { customer, to, ...open } = order; // Whoever has the link may see the order, but not who made it.
  return c.json(open);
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
      await loadProducts(c.env);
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
  const phone = chat && (await shop(c.env).phoneFor(id));
  if (chat && phone) await desk.linkWhatsapp(chat.id, phone);
  return chat ? c.json(saved, 201) : c.json({ error: 'The delivery system is busy. Please try again in a minute.' }, 502);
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
