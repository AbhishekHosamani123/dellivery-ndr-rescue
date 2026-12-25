/** The shop's assistant for shoppers. Public, because shoppers have no account: it only sees the orders of its own visitor. */

import { Hono, type Context } from 'hono';
import { stream } from 'hono/streaming';
import { reply } from '../assistant.ts';
import { MAX_QTY } from '../catalogue.ts';
import { body, shop, visitor, whole, type App } from '../http.ts';
import { askModel } from '../llm.ts';
import type { Question, Turn } from '../talk.ts';

export const assistant = new Hono<App>();

const MAX_MESSAGE = 500;
const MAX_TURNS = 12;
/** For each try. After MODEL_SECONDS the shopper gets the answer by rule. */
const TRY_SECONDS = 7;
const MODEL_SECONDS = 10;

const words = (value: unknown, most = 60) => (typeof value === 'string' ? value.slice(0, most) : undefined);
const list = (value: unknown, most: number) => (Array.isArray(value) ? value.slice(-most) : []).map((one) => (one ?? {}) as Record<string, unknown>);

/** The browser keeps the conversation, so everything in it is read as untrusted text. */
export function readQuestion({ text, page, cart, chat }: Record<string, unknown>): Question | null {
  const message = typeof text === 'string' ? text.trim() : '';
  if (!message || message.length > MAX_MESSAGE) return null;
  return {
    text: message, page: words(page, 200) ?? '',
    cart: list(cart, 50).flatMap(({ id, qty, size }) => (typeof id === 'string' && whole(qty, 1, MAX_QTY) ? [{ id, qty, size: words(size, 5) }] : [])),
    chat: list(chat, MAX_TURNS).map(({ mine, text: said, page: at, ids, about, wish, waiting }): Turn => {
      const { do: what, id, qty, size } = (waiting ?? {}) as Record<string, unknown>;
      return {
        mine: mine === true, text: words(said, MAX_MESSAGE) ?? '', page: words(at, 200) ?? '', ids: (Array.isArray(ids) ? ids : []).filter((one): one is string => typeof one === 'string').slice(0, 8),
        about: words(about), wish: words(wish, 200), waiting: what === 'add' || what === 'remove' ? { do: what, id: words(id), qty: whole(qty, 1, MAX_QTY) ? qty : 1, size: words(size, 5) } : undefined,
      };
    }),
  };
}

/** The same question about the same facts gets the same answer. So the suggestions that everybody presses cost nothing the second time. */
const remembered = new Map<string, string>();
const MAX_REMEMBERED = 200;

async function ask(c: Context<App>, system: string, user: string, maxTokens: number): Promise<string | null> {
  const key = `${system}\n${user}`;
  const before = remembered.get(key);
  if (before) return before;
  if (!(await shop(c.env).allow('search', visitor(c)))) return null;
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), MODEL_SECONDS * 1000));
  const text = await Promise.race([askModel(c.env, system, user, maxTokens, TRY_SECONDS).then((said) => said.text), late]).catch(() => null);
  if (text) {
    if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
    remembered.set(key, text);
  }
  return text;
}

/** Answers with one JSON object on each line: what is being done now (`step`), and at the end the `answer`. */
assistant.post('/assistant', async (c) => {
  const json = await body(c);
  const question = readQuestion(json);
  if (!question) return c.json({ error: `Please type a message of at most ${MAX_MESSAGE} letters.` }, 400);
  const who = typeof json.who === 'string' && /^[0-9a-f-]{36}$/.test(json.who) ? json.who : '';
  c.header('Content-Type', 'application/x-ndjson; charset=utf-8');
  return stream(c, async (out) => {
    const send = (line: object) => out.writeln(JSON.stringify(line));
    const store = shop(c.env);
    const answer = await reply(question, {
      products: await store.products(),
      reviews: async (id) => (await store.reviews(id, who)).list.map(({ stars, text, sample }) => ({ stars, text, sample })),
      orders: async () => (await store.customer(who))?.list ?? [],
      offer: () => store.offer(who),
      ask: (system, user, maxTokens) => ask(c, system, user, maxTokens),
      step: (text, ids) => void send({ step: text, ids }),
    });
    await send({ answer });
  }, async (error, out) => {
    console.error('The assistant failed', error);
    await out.writeln(JSON.stringify({ error: 'Something went wrong here. Please try again.' }));
  });
});
