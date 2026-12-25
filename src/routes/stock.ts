/** Stock, restocking, profit, returns, orders by city, and why sales changed. */

import { Hono, type Context } from 'hono';
import { productById } from '../catalogue.ts';
import { istDate } from '../dates.ts';
import type { Env } from '../desk.ts';
import { body, spanIn, mainDesk, shop, whole, type Ops, type Words } from '../http.ts';
import { cityName } from '../parcels.ts';
import type { StockRow } from '../restock.ts';
import { may } from '../roles.ts';

export const stock = new Hono<Ops>();

const MOST_PIECES = 10_000;

/** The order team sees how much there is, but not what it costs. */
const seesCosts = (c: Context<Ops>) => may(c.get('actor').role, 'GET', '/money');
const withoutCost = ({ cost, ...row }: StockRow) => row;

/** Why deliveries failed, by tracking number. The rescue chats know it. */
async function failReasons(env: Env): Promise<Record<string, string>> {
  const desk = await mainDesk(env);
  const reasons: Record<string, string> = {};
  for (let page = 1, more = true; more; page++) {
    const { rows, total, pageSize } = await desk.list({ brand: 'Shopi', page });
    for (const { awb, reason } of rows) reasons[awb as string] = reason as string;
    more = page * pageSize < total;
  }
  return reasons;
}

stock.get('/stock', async (c) => {
  const all = await shop(c.env).stock();
  const { cost, stuck, ...totals } = all.totals;
  return c.json(seesCosts(c) ? all : { ...all, totals, rows: all.rows.map(withoutCost) });
});

stock.get('/stock/plan', async (c) => {
  const days = Number(c.req.query('days') ?? 45);
  if (!whole(days, 7, 180)) return c.json({ error: 'Choose 7 to 180 days.' }, 400);
  const all = await shop(c.env).stockPlan(days);
  return c.json(seesCosts(c) ? all : { ...all, rows: all.rows.map(withoutCost) });
});

stock.put('/stock/plan/:id', async (c) => {
  const { lead, safety, all } = await body(c);
  if (!whole(lead, 0, 120) || !whole(safety, 0, 60)) return c.json({ error: 'The supplier can need 0 to 120 days, and the extra days can be 0 to 60.' }, 400);
  return (await shop(c.env).setStockRule(c.req.param('id'), { lead, safety }, all === true)) ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

stock.get('/stock/history', async (c) => c.json(await shop(c.env).stockHistory(spanIn(c))));

stock.post('/stock/orders', async (c) => {
  const { lines, due } = await body(c);
  const right = Array.isArray(lines) && lines.length > 0 && lines.length <= 200 && lines.every((line) => typeof line?.id === 'string' && whole(line.pieces, 1, MOST_PIECES));
  if (!right) return c.json({ error: 'Choose products, and 1 to 10,000 pieces of each.' }, 400);
  // The days that may be chosen are listed, so a day that does not exist cannot be one of them.
  if (!Array.from({ length: 366 }, (_, days) => istDate(Date.now(), days)).includes(due as string)) return c.json({ error: 'Choose the day on which the pieces should arrive, from today on.' }, 400);
  return (await shop(c.env).orderStock(lines.map(({ id, pieces }) => ({ id, pieces })), due as string)) ? c.json({ ok: true }, 201) : c.json({ error: 'One of these products no longer exists.' }, 409);
});

stock.post('/stock/orders/:id/arrived', async (c) => {
  const { pieces } = await body(c);
  if (pieces !== undefined && !whole(pieces, 1, MOST_PIECES)) return c.json({ error: 'Type how many pieces came, from 1 to 10,000.' }, 400);
  return (await shop(c.env).stockArrived(Number(c.req.param('id')), pieces)) ? c.json({ ok: true }) : c.json({ error: 'These pieces are in your stock already.' }, 409);
});

stock.delete('/stock/orders/:id', async (c) => ((await shop(c.env).cancelStock(Number(c.req.param('id')))) ? c.json({ ok: true }) : c.json({ error: 'These pieces have arrived, or the order is gone already.' }, 409)));

stock.get('/cities', async (c) => c.json(await shop(c.env).cities(spanIn(c))));

stock.get('/cities/:city', async (c) => c.json(await shop(c.env).city(c.req.param('city'), spanIn(c), await failReasons(c.env))));

stock.put('/cities/:city', async (c) => {
  const { noCash } = await body(c);
  const city = cityName(c.req.param('city'));
  if (typeof noCash !== 'boolean' || !city || city.length > 40) return c.json({ error: 'Say for which city, and whether shoppers there should pay first.' }, 400);
  await shop(c.env).setNoCash(city, noCash);
  return c.json({ ok: true });
});

stock.get('/returns', async (c) => c.json(await shop(c.env).returns(spanIn(c), await failReasons(c.env))));

stock.get('/money', async (c) => c.json(await shop(c.env).money(spanIn(c))));

stock.put('/money/costs', async (c) => {
  const { courier, cash, packing, fixed } = await body(c);
  if (!whole(courier, 0, 5000) || !whole(cash, 0, 5000) || !whole(packing, 0, 5000)) return c.json({ error: 'A cost for each parcel must be a whole number from 0 to 5,000.' }, 400);
  if (!whole(fixed, 0, 100_000_000)) return c.json({ error: 'The monthly costs must be a whole number from 0 to 10,00,00,000.' }, 400);
  await shop(c.env).setCosts({ courier, cash, packing, fixed });
  return c.json({ ok: true });
});

stock.get('/dip', async (c) => c.json(await shop(c.env).dip(spanIn(c))));

export const stockWords: Words = {
  stock: ({ method, id, what, body: sent }) => {
    if (id === 'plan') return [sent.all ? 'Set the supplier days of all products' : `Set the supplier days of ${productById(what)?.name ?? 'a product'}`, 'stock/plan'];
    if (method === 'DELETE') return ['Cancelled an order for new stock', 'stock/plan'];
    return what ? ['New stock arrived', 'stock/history'] : [`Ordered new stock of ${Array.isArray(sent.lines) && sent.lines.length === 1 ? '1 product' : `${(sent.lines as unknown[]).length} products`}`, 'stock/plan'];
  },
  cities: ({ id, body: sent }) => [sent.noCash ? `Payment first in ${cityName(id)}` : `Cash on delivery again in ${cityName(id)}`, `cities/${cityName(id)}`],
  money: () => ['Changed the costs in the profit figures', 'money'],
};
