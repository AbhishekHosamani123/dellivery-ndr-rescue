/** Customers, campaigns and coupons. */

import { Hono } from 'hono';
import { writeOffer } from '../advice.ts';
import { GROUPS, type Group } from '../growth.ts';
import { body, shop, whole, type Ops, type Words } from '../http.ts';

export const marketing = new Hono<Ops>();

const isGroup = (value: unknown): value is Group => typeof value === 'string' && Object.hasOwn(GROUPS, value);

marketing.get('/customers', async (c) => {
  const { group, q, page } = c.req.query();
  return c.json(await shop(c.env).customers({ group, q, page: Math.max(1, Number(page) || 1) }));
});

marketing.get('/customers/:id', async (c) => {
  const customer = await shop(c.env).customer(c.req.param('id'));
  return customer ? c.json(customer) : c.json({ error: 'No such customer.' }, 404);
});

marketing.get('/campaigns', async (c) => {
  const store = shop(c.env);
  const [suggestions, campaigns, proposals, phone] = await Promise.all([store.suggestions(), store.campaigns(), store.proposals(), store.shopPhone()]);
  return c.json({ suggestions, campaigns, proposals, whatsapp: !!phone });
});

marketing.post('/campaigns', async (c) => {
  const { group, percent, message, whatsapp, starts, days = 3, propose } = await body(c);
  if (!isGroup(group) || !whole(percent, 1, 50) || !whole(days, 1, 30)) return c.json({ error: 'Choose a group, a discount from 1% to 50%, and 1 to 30 days.' }, 400);
  if (starts !== undefined && !whole(starts, Date.now() - 60_000, Date.now() + 30 * 86_400_000)) return c.json({ error: 'Choose a start in the next 30 days.' }, 400);
  const store = shop(c.env);
  await store.setSite(new URL(c.req.url).origin);
  const input = { group, percent, message: typeof message === 'string' ? message.trim() : GROUPS[group].message, whatsapp: whatsapp === true, starts, days };
  const { name, app } = c.get('actor');
  const made = propose === true ? await store.propose(input, name, app ?? null) : await store.startCampaign(input);
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made, 201);
});

marketing.post('/campaigns/proposals/:id', async (c) => {
  const { yes } = await body(c);
  if (typeof yes !== 'boolean') return c.json({ error: 'Say yes or no.' }, 400);
  await shop(c.env).setSite(new URL(c.req.url).origin);
  const made = await shop(c.env).decide(Number(c.req.param('id')), yes, c.get('actor').name);
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made);
});

marketing.post('/campaigns/write', async (c) => {
  const { group } = await body(c);
  if (!isGroup(group)) return c.json({ error: 'Choose a group.' }, 400);
  if (!(await shop(c.env).allow('advice'))) return c.json({ error: 'Too many questions this hour. Please try later.' }, 429);
  try {
    return c.json({ message: await writeOffer(c.env.AI, group) });
  } catch {
    return c.json({ error: 'The AI did not write a usable message. Please try again.' }, 502);
  }
});

marketing.post('/campaigns/:id/stop', async (c) => ((await shop(c.env).stopCampaign(Number(c.req.param('id')))) ? c.json({ ok: true }) : c.json({ error: 'This campaign is over already.' }, 409)));

marketing.get('/coupons', async (c) => c.json(await shop(c.env).coupons()));

marketing.post('/coupons', async (c) => {
  const { code, percent, days } = await body(c);
  const name = typeof code === 'string' ? code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9-]{4,20}$/.test(name)) return c.json({ error: 'A code has 4 to 20 letters and numbers.' }, 400);
  if (!whole(percent, 1, 50) || !whole(days, 1, 365)) return c.json({ error: 'Choose a discount from 1% to 50%, and 1 to 365 days.' }, 400);
  const problem = await shop(c.env).addCoupon(name, percent, days);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true }, 201);
});

marketing.post('/coupons/:code/end', async (c) => {
  await shop(c.env).endCoupon(c.req.param('code'));
  return c.json({ ok: true });
});

export const marketingWords: Words = {};
