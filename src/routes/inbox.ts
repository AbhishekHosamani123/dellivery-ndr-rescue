/** WhatsApp chats with customers, and the switch between the AI and a person. */

import { Hono } from 'hono';
import { shownPhone } from '../chats.ts';
import { body, deskOf, readText, shop, type Ops, type Words } from '../http.ts';
import { linkStatus } from '../whatsapp.ts';

export const inbox = new Hono<Ops>();

const GONE = { error: 'This chat does not exist.' };

/** The open page asks every few seconds, and so keeps WhatsApp online. */
inbox.get('/inbox', async (c) => {
  const actor = c.get('actor');
  const store = shop(c.env);
  const [link, counts, chats] = await Promise.all([
    linkStatus(c.env, !actor.app),
    store.inboxCounts(),
    store.inboxChats(c.req.query('view') ?? '', (c.req.query('q') ?? '').trim().slice(0, 60)),
  ]);
  return c.json({ linked: !!link.phone, counts, chats: chats.map((chat) => ({ ...chat, phone: shownPhone(chat.phone, actor) })) });
});

inbox.get('/inbox/:id', async (c) => {
  const chat = await shop(c.env).inboxChat(c.req.param('id'));
  return chat ? c.json({ ...chat, phone: shownPhone(chat.phone, c.get('actor')) }) : c.json(GONE, 404);
});

inbox.get('/inbox/:id/customer', async (c) => {
  const customer = await shop(c.env).inboxCustomer(c.req.param('id'));
  return customer ? c.json(customer) : c.json(GONE, 404);
});

inbox.post('/inbox/:id/read', async (c) => {
  await shop(c.env).inboxRead(c.req.param('id'));
  return c.json({ ok: true });
});

/** `on`: a person answers from now on. */
inbox.post('/inbox/:id/person', async (c) => {
  const { on } = await body(c);
  if (typeof on !== 'boolean') return c.json({ error: 'Choose who answers.' }, 400);
  const taken = await shop(c.env).inboxTake(c.req.param('id'), on);
  if (!taken) return c.json(GONE, 404);
  if (taken.rescue) await deskOf(c.env, taken.rescue).control(taken.rescue, on ? 'human' : 'agent');
  return c.json({ ok: true });
});

/** Writing takes the chat over, so that the AI and a person never answer at the same time. */
inbox.post('/inbox/:id/messages', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Write a message of at most 1,000 characters.' }, 400);
  const sent = await shop(c.env).inboxWrite(c.req.param('id'), text);
  if ('error' in sent) return c.json(sent, 409);
  if (sent.rescue) { // The page of the rescue chat shows it too.
    const desk = deskOf(c.env, sent.rescue);
    await desk.linkWhatsapp(sent.rescue, sent.phone);
    await desk.control(sent.rescue, 'human');
    if (!(await desk.sendAsOps(sent.rescue, text))) return c.json({ error: 'This customer asked us to stop writing.' }, 409);
  }
  return c.json({ ok: true });
});

export const inboxWords: Words = {
  inbox: ({ id, what, body: { on } }) => {
    if (what === 'read') return null;
    return [what === 'messages' ? 'Wrote to a customer on WhatsApp' : on ? 'Took over a WhatsApp chat' : 'Gave a WhatsApp chat back to the AI', `inbox/${id}`];
  },
};
