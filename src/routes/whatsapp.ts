/** The merchant's WhatsApp number: linking it, and what arrives there. */

import { Hono } from 'hono';
import type { Env } from '../desk.ts';
import { sha256 } from '../hash.ts';
import { deskOf, shop, type App, type Ops, type Words } from '../http.ts';
import type { Link } from '../link.ts';
import type { Actor } from '../roles.ts';
import { linkStatus, readIncoming, send, startLink, unlink, webhookKey, type Incoming } from '../whatsapp.ts';

export const whatsapp = new Hono<Ops>();
export const whatsappPublic = new Hono<App>();

/** Whoever scans the code gets the shop's WhatsApp. So only the owner sees it, and never an AI app. */
async function page(env: Env, link: Link, { role, app }: Actor) {
  const store = shop(env);
  await store.setShopPhone(link.phone ?? ''); // Shoppers see the number only while it is linked.
  const counts = await store.whatsappCounts();
  if (!link.qr) return { ...link, ...counts };
  return { ...link, ...counts, now: Date.now(), qr: role === 'owner' && !app ? link.qr : undefined }; // The page counts the age of the code with our clock.
}

/** The open page asks with `?watch=1`, which keeps WhatsApp online. */
whatsapp.get('/whatsapp', async (c) => c.json(await page(c.env, await linkStatus(c.env, !!c.req.query('watch')), c.get('actor'))));

whatsapp.post('/whatsapp/connect', async (c) => {
  const site = new URL(c.req.url).origin;
  await shop(c.env).setSite(site);
  return c.json(await page(c.env, await startLink(c.env, site), c.get('actor')));
});

whatsapp.post('/whatsapp/disconnect', async (c) => c.json(await page(c.env, await unlink(c.env), c.get('actor'))));

/** A test goes only to the shop's own number, so nobody can use the shop to write to strangers. */
whatsapp.post('/whatsapp/test', async (c) => {
  const { phone } = await linkStatus(c.env);
  if (!phone) return c.json({ error: 'WhatsApp is not connected.' }, 409);
  try {
    await send(c.env, phone, 'This is a test from your Shopi dashboard. WhatsApp works.');
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'The message could not be sent. Please try again.' }, 502);
  }
});

async function take(env: Env, event: Incoming) {
  const store = shop(env);
  if (event.kind === 'number') return store.numberChanged(event.phone, event.removed);
  if (event.kind === 'receipt') return store.receipt(event);
  const rescue = await store.incoming(event);
  if (!rescue) return;
  const desk = deskOf(env, rescue.chat);
  await desk.linkWhatsapp(rescue.chat, event.phone);
  if (rescue.person) await desk.control(rescue.chat, 'human');
  if (!rescue.link) await desk.receive(rescue.chat, event.text || '(not a text message)'); // The replies go out through the linked number.
}

/** The WhatsApp Worker posts here, and sends an event again until it gets a yes. */
whatsappPublic.post('/api/webhooks/whatsapp', async (c) => {
  const [given, wanted] = await Promise.all([sha256(c.req.header('x-webhook-key') ?? ''), webhookKey(c.env).then(sha256)]);
  if (given !== wanted) return c.json({ error: 'Wrong key.' }, 401);
  const event = readIncoming(await c.req.json().catch(() => null));
  if (event) await take(c.env, event);
  return c.json({ ok: true });
});

export const whatsappWords: Words = {};
