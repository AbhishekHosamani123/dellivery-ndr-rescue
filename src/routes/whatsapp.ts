/** The merchant's WhatsApp number: linking it, and what arrives there. */

import { Hono } from 'hono';
import type { Env } from '../desk.ts';
import { sha256 } from '../hash.ts';
import { deskOf, shop, type App, type Ops, type Words } from '../http.ts';
import { connect, disconnect, linkStatus, readWebhook, send, webhookKey } from '../whatsapp.ts';

export const whatsapp = new Hono<Ops>();
export const whatsappPublic = new Hono<App>();

/** Shoppers see the number only while WhatsApp is connected. */
async function withCounts(env: Env, link: Awaited<ReturnType<typeof linkStatus>>) {
  const store = shop(env);
  if (link.state === 'connected' || link.state === 'disconnected' || link.state === 'off') await store.setShopPhone(link.phone ?? '');
  return { ...link, ...(await store.whatsappCounts()) };
}

whatsapp.get('/whatsapp', async (c) => c.json(await withCounts(c.env, await linkStatus(c.env))));

whatsapp.post('/whatsapp/connect', async (c) => {
  const site = new URL(c.req.url).origin;
  await shop(c.env).setSite(site);
  return c.json(await withCounts(c.env, await connect(c.env, site)));
});

whatsapp.post('/whatsapp/disconnect', async (c) => {
  await disconnect(c.env);
  await shop(c.env).setShopPhone('');
  return c.json({ ok: true });
});

/** A test goes only to the shop's own number, so nobody can use the shop to write to strangers. */
whatsapp.post('/whatsapp/test', async (c) => {
  const { state, phone } = await linkStatus(c.env);
  if (state !== 'connected' || !phone) return c.json({ error: 'WhatsApp is not connected.' }, 409);
  try {
    await send(c.env, phone, 'This is a test from your Shopi dashboard. WhatsApp works.');
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'The message could not be sent. Please try again.' }, 502);
  }
});

whatsappPublic.post('/api/webhooks/whatsapp', async (c) => {
  const [given, wanted] = await Promise.all([sha256(c.req.header('x-webhook-key') ?? ''), webhookKey(c.env).then(sha256)]);
  if (given !== wanted) return c.json({ error: 'Wrong key.' }, 401);
  const store = shop(c.env);
  for (const one of readWebhook(await c.req.json().catch(() => null))) {
    if (one.kind === 'receipt') await store.receipt(one);
    else {
      const rescue = await store.incoming(one);
      if (!rescue) continue;
      const desk = deskOf(c.env, rescue.chat);
      await desk.linkWhatsapp(rescue.chat, one.phone);
      if (!rescue.link) await desk.receive(rescue.chat, one.text || '(not a text message)'); // The replies go out through the linked number.
    }
  }
  return c.json({ ok: true });
});

export const whatsappWords: Words = {};
