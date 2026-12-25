/** Customers and their contact details, campaigns, and coupons. */

import { Hono } from 'hono';
import { istDate } from '../dates.ts';
import { GROUPS, type Group } from '../growth.ts';
import { body, shop, whole, type App, type Ops, type Words } from '../http.ts';
import type { CampaignInput } from '../marketing.ts';
import { LANGUAGES } from '../messages.ts';
import { writeMessage } from '../offer-writer.ts';
import { WHYS, type Why } from '../offers.ts';
import type { Language } from '../understand.ts';

export const marketing = new Hono<Ops>();
/** Addresses that shoppers open from a message. */
export const marketingPublic = new Hono<App>();

const isKey = <T extends string>(list: Record<T, unknown>, value: unknown): value is T => typeof value === 'string' && Object.hasOwn(list, value);
const ids = (value: unknown) => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string').slice(0, 5000) : undefined);
const page = (value: string | undefined) => Math.max(1, Math.floor(Number(value)) || 1);

// Customers

marketing.get('/customers', async (c) => {
  const { group, q, page: number, sort, up } = c.req.query();
  return c.json(await shop(c.env).customers({ group, q, page: page(number), sort, up: up === '1' }));
});

marketing.get('/customers/:id', async (c) => {
  const customer = await shop(c.env).customer(c.req.param('id'));
  return customer ? c.json(customer) : c.json({ error: 'No such customer.' }, 404);
});

// Contact details. `may` in roles.ts opens these addresses for the owner and managers only.

marketing.get('/contacts', async (c) => {
  const { group, q, page: number } = c.req.query();
  return c.json(await shop(c.env).contactList({ group, q, page: page(number) }));
});

marketing.get('/contacts.csv', async (c) => {
  const { rows } = await shop(c.env).contactList({ all: true });
  // A spreadsheet runs a cell that starts with one of these signs, so it gets a quote mark in front.
  const cell = (value: string | number) => `"${String(value).replace(/^[=+\-@\t\r]/, `'$&`).replaceAll('"', '""')}"`;
  const table = rows.map((one) => [one.name, one.phone?.replace(/^91(\d{5})(\d{5})$/, '$1 $2') ?? '', one.email ?? '', one.address ?? '', one.city, one.pincode ?? '', one.offers ? 'yes' : 'no', one.confirmed ? 'yes' : 'no', one.orders, one.group ? GROUPS[one.group].name : '', one.sample ? 'yes' : 'no']);
  const text = [['Name', 'Phone', 'Email', 'Address', 'City', 'Pincode', 'Agreed to offers', 'Email confirmed', 'Orders', 'Group', 'Made-up sample'], ...table].map((row) => row.map(cell).join(',')).join('\r\n');
  return c.body(`\uFEFF${text}`, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="contacts-${istDate(Date.now())}.csv"` });
});

marketing.get('/contacts/:who', async (c) => {
  const contact = await shop(c.env).contactOf(c.req.param('who'));
  return contact ? c.json(contact) : c.json({ error: 'This shopper has not left contact details yet.' }, 404);
});

// Campaigns

/** Checks a campaign from a person or an AI app. Returns the problem as text. */
function readCampaign({ group, percent, message, whatsapp, email, starts, days = 3, people, own }: Record<string, unknown>): CampaignInput | string {
  if (!isKey(GROUPS, group) || (percent !== undefined && !whole(percent, 1, 50)) || !whole(days, 1, 30)) return 'Choose a group, a discount from 1% to 50%, and 1 to 30 days.';
  if (starts !== undefined && !whole(starts, Date.now() - 60_000, Date.now() + 30 * 86_400_000)) return 'Choose a start in the next 30 days.';
  const changes: NonNullable<CampaignInput['own']> = {};
  for (const [who, change] of Object.entries((own ?? {}) as Record<string, { percent?: unknown; message?: unknown } | null>).slice(0, 500)) {
    if (change?.percent !== undefined && !whole(change.percent, 1, 50)) return 'A discount goes from 1% to 50%.';
    changes[who] = { percent: change?.percent as number | undefined, message: typeof change?.message === 'string' ? change.message.trim() : undefined };
  }
  return { group, percent: percent as number | undefined, message: typeof message === 'string' ? message.trim() : GROUPS[group].message, whatsapp: whatsapp === true, email: email === true, starts: starts as number | undefined, days, people: ids(people), own: changes };
}

marketing.get('/campaigns', async (c) => {
  const store = shop(c.env);
  const [suggestions, campaigns, proposals, phone, mail, rules] = await Promise.all([store.suggestions(), store.campaigns(), store.proposals(), store.shopPhone(), store.mailReady(), store.offerRules()]);
  return c.json({ suggestions, campaigns, proposals, whatsapp: !!phone, email: mail, rules });
});

marketing.post('/campaigns', async (c) => {
  const sent = await body(c);
  const input = readCampaign(sent);
  if (typeof input === 'string') return c.json({ error: input }, 400);
  if (c.get('actor').role === 'demo') input.whatsapp = input.email = false; // Offers of a stranger stay inside the shop.
  const store = shop(c.env);
  await store.setSite(new URL(c.req.url).origin);
  const { name, app } = c.get('actor');
  const made = sent.propose === true ? await store.propose(input, name, app ?? null) : await store.startCampaign(input, { by: name, app, idea: whole(sent.idea, 1, Number.MAX_SAFE_INTEGER) ? sent.idea : undefined });
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made, 201);
});

marketing.get('/campaigns/people/:group', async (c) => {
  const group = c.req.param('group');
  return isKey(GROUPS, group) ? c.json(await shop(c.env).audience(group)) : c.json({ error: 'No such group.' }, 404);
});

marketing.get('/campaigns/proposals/:id', async (c) => {
  const proposal = await shop(c.env).proposal(Number(c.req.param('id')));
  return proposal ? c.json(proposal) : c.json({ error: 'No such idea.' }, 404);
});

marketing.post('/campaigns/proposals/:id', async (c) => {
  const { yes, people, why, note } = await body(c);
  if (typeof yes !== 'boolean') return c.json({ error: 'Say yes or no.' }, 400);
  await shop(c.env).setSite(new URL(c.req.url).origin);
  const decision = yes ? { yes, people: ids(people) } : { yes, why: isKey(WHYS, why) ? why : ('other' as Why), note: typeof note === 'string' ? note.trim().slice(0, 200) : '' };
  const made = await shop(c.env).decide(Number(c.req.param('id')), decision, c.get('actor').name, c.get('actor').role === 'demo');
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made);
});

marketing.get('/campaigns/rules', async (c) => c.json(await shop(c.env).offerRules()));

marketing.put('/campaigns/rules', async (c) => {
  const rules = await shop(c.env).setRules(await body(c));
  return typeof rules === 'string' ? c.json({ error: rules }, 400) : c.json(rules);
});

marketing.post('/campaigns/write', async (c) => {
  const { group, language = 'en', person } = await body(c);
  if (!isKey(GROUPS, group) || !isKey(LANGUAGES, language)) return c.json({ error: 'Choose a group and a language.' }, 400);
  const store = shop(c.env);
  if (!(await store.allow('advice'))) return c.json({ error: 'Too many questions this hour. Please try later.' }, 429);
  const one = typeof person === 'string' ? (await store.audience(group)).rows.find(({ id }) => id === person) : undefined;
  return c.json(await writeMessage(c.env.AI, group as Group, language as Language, one?.reason.replaceAll(one.product!.name, 'product')));
});

marketing.get('/campaigns/:id/people', async (c) => {
  const people = await shop(c.env).campaignPeople(Number(c.req.param('id')));
  return people ? c.json(people) : c.json({ error: 'No such campaign.' }, 404);
});

marketing.post('/campaigns/:id/stop', async (c) => ((await shop(c.env).stopCampaign(Number(c.req.param('id')))) ? c.json({ ok: true }) : c.json({ error: 'This campaign is over already.' }, 409)));

// Coupons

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

/** The short link in an offer. Chat apps also fetch it to show a preview, but only a browser says that a person navigates. */
marketingPublic.get('/o/:code', async (c) => c.redirect(await shop(c.env).openOffer(c.req.param('code').toUpperCase(), c.req.header('sec-fetch-mode') === 'navigate')));

export const marketingWords: Words = {
  campaigns: ({ id, what, body: sent }) => {
    if (id === 'write') return null;
    if (id === 'rules') return [sent.stopped === true ? 'Stopped all offers' : sent.stopped === false ? 'Allowed offers again' : 'Changed the sending rules', 'campaigns'];
    if (id === 'proposals') return [sent.yes ? 'Approved an offer' : `Rejected an offer: ${WHYS[isKey(WHYS, sent.why) ? sent.why : 'other'].toLowerCase()}`, sent.yes ? 'campaigns/results' : 'campaigns/approve'];
    if (what === 'stop') return ['Stopped a campaign', 'campaigns/results'];
    const group = isKey(GROUPS, sent.group) ? GROUPS[sent.group].name : 'a group';
    return [`${sent.propose ? 'Proposed' : 'Started'} an offer for “${group}”: ${sent.percent ? `${sent.percent}% off` : 'a discount that fits each person'}`, sent.propose ? 'campaigns/approve' : 'campaigns/results'];
  },
  coupons: ({ id, what, body: sent }) => [what === 'end' ? `Ended coupon ${id}` : `Added coupon ${String(sent.code ?? '').toUpperCase()}, ${sent.percent}% off`, 'campaigns/coupons'],
};
