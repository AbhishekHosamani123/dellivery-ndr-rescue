/** Cash on delivery that the courier still has to pay to the shop. */

import { Hono, type Context } from 'hono';
import { body, shop, whole, type Ops, type Words } from '../http.ts';

export const cash = new Hono<Ops>();

const isDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day));
const noDay = (c: Context) => c.json({ error: 'No such day.' }, 404);

cash.get('/cash', async (c) => c.json(await shop(c.env).cash()));

cash.put('/cash', async (c) => {
  const { wait } = await body(c);
  if (!whole(wait, 1, 30)) return c.json({ error: 'Type 1 to 30 days.' }, 400);
  await shop(c.env).setPayoutWait(wait);
  return c.json({ ok: true });
});

cash.get('/cash/:day', async (c) => (isDay(c.req.param('day')) ? c.json(await shop(c.env).cashOf(c.req.param('day'))) : noDay(c)));

cash.post('/cash/:day', async (c) => {
  const { amount } = await body(c);
  if (!isDay(c.req.param('day'))) return noDay(c);
  if (!whole(amount, 0, 100_000_000)) return c.json({ error: 'Type the amount in whole rupees.' }, 400);
  await shop(c.env).setPayout(c.req.param('day'), amount);
  return c.json({ ok: true });
});

cash.delete('/cash/:day', async (c) => {
  if (!isDay(c.req.param('day'))) return noDay(c);
  await shop(c.env).setPayout(c.req.param('day'), null);
  return c.json({ ok: true });
});

export const cashWords: Words = {
  cash: ({ method, id, body: { amount, wait } }) => [
    method === 'PUT' ? `Set the courier's payment time to ${wait} days` : method === 'DELETE' ? `Took back the courier payment for ${id}` : `Wrote down ₹${Number(amount).toLocaleString('en-IN')} from the courier for ${id}`,
    'cash',
  ],
};
