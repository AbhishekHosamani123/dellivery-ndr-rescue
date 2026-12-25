/** What every route file shares. */

import { readSpan } from './dates.ts';
import type { Context } from 'hono';
import { setProducts } from './catalogue.ts';
import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import type { Actor } from './roles.ts';

export type App = { Bindings: Env };
/** Everything the team can do. The dashboard reaches it with the login cookie, an AI app through `/mcp`. */
export type Ops = { Bindings: Env & { ACTOR?: Pick<Actor, 'id' | 'app'> }; Variables: { actor: Actor } };

/** For the activity log: says in simple words what a change was, and which page it belongs to. The key is the first part of the route. */
export type Words = Record<string, (change: { method: string; id: string; what: string; body: Record<string, unknown> }) => [string, string] | null>;

const MAX_MESSAGE = 1000;

export const shop = (env: Env) => env.SHOP.get(env.SHOP.idFromName('main'));
/** Names of products that the merchant added are only in the shop's data. Call this before `productById` outside the shop. */
export async function loadProducts(env: Env) {
  const list = await shop(env).products();
  setProducts(list);
  return list;
}

/** Conversation ids start with their desk's id, so any request can find its desk. */
const deskIdFor = async (tmsKey: string) => (await sha256(tmsKey)).slice(0, 16);
export const deskOf = (env: Env, conversationId: string) => env.DESK.get(env.DESK.idFromName(conversationId.split('-')[0]));

export async function deskForKey(env: Env, tmsKey: string) {
  const id = await deskIdFor(tmsKey);
  const desk = env.DESK.get(env.DESK.idFromName(id));
  await desk.setUp(id, tmsKey, tmsKey === env.TMS_API_KEY);
  return desk;
}
export const mainDesk = (env: Env) => deskForKey(env, env.TMS_API_KEY);

/** The visitor's internet address. It is only used to share the hourly limits fairly, and is never stored. */
export const visitor = (c: Context) => c.req.header('CF-Connecting-IP') ?? '';

/** The `text` of a request, or null when it is empty or too long. */
export async function readText(c: Context): Promise<string | null> {
  const body = await c.req.json<{ text?: unknown }>().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  return text && text.length <= MAX_MESSAGE ? text : null;
}

export const body = async (c: Context) => (await c.req.json<Record<string, unknown> | null>().catch(() => null)) ?? {};
export const whole = (value: unknown, from: number, to: number): value is number => Number.isInteger(value) && (value as number) >= from && (value as number) <= to;
/** The days that a report should cover. */
export const spanIn = (c: Context) => readSpan(c.req.query());
