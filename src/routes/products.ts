/** The merchant's products, their reviews, and ideas for stock and prices. */

import { Hono } from 'hono';
import { body, shop, type App, type Ops, type Words } from '../http.ts';
import type { ProductChange } from '../shop.ts';

export const products = new Hono<Ops>();
export const productsPublic = new Hono<App>();

products.get('/products', async (c) => {
  const [list, sold] = await Promise.all([shop(c.env).products(), shop(c.env).sold()]);
  return c.json(list.map((product) => ({ ...product, sold: sold[product.id] ?? 0 })));
});

products.put('/products/:id', async (c) => {
  const { price, stock, cost, hidden } = await c.req.json<ProductChange>().catch(() => ({}) as ProductChange);
  const whole = (value: number | undefined, from: number, to: number) => value === undefined || (Number.isInteger(value) && value >= from && value <= to);
  if (!whole(price, 1, 100_000)) return c.json({ error: 'The price must be a whole number from 1 to 1,00,000.' }, 400);
  if (!whole(cost, 0, 100_000)) return c.json({ error: 'The cost must be a whole number from 0 to 1,00,000.' }, 400);
  if (!whole(stock, 0, 10_000)) return c.json({ error: 'The stock must be a whole number from 0 to 10,000.' }, 400);
  const saved = await shop(c.env).changeProduct(c.req.param('id'), { price, stock, cost, hidden: hidden === undefined ? undefined : !!hidden });
  return saved ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

products.get('/reviews', async (c) => c.json(await shop(c.env).allReviews()));

products.post('/reviews/:id', async (c) => {
  await shop(c.env).hideReview(Number(c.req.param('id')), (await body(c)).hidden === true);
  return c.json({ ok: true });
});

products.get('/ideas', async (c) => c.json(await shop(c.env).ideas()));

products.post('/ideas', async (c) => {
  const { kind, product } = await body(c);
  return (await shop(c.env).useIdea(String(kind), String(product))) ? c.json({ ok: true }) : c.json({ error: 'This idea no longer fits. The stock or sales have changed.' }, 409);
});

products.post('/ideas/:id/undo', async (c) => {
  const problem = await shop(c.env).undo(Number(c.req.param('id')));
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

export const productsWords: Words = {};
