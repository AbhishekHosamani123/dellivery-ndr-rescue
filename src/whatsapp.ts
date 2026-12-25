/** Talks to the WhatsApp Worker (`whatsapp/`), which holds the link to the merchant's phone. */

import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import type { Incoming, Link } from './link.ts';

export type { Incoming } from './link.ts';

/** The message may have arrived, or another try would do harm. It is never sent again. */
export const TIMED_OUT = -1;

export class GatewayError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const object = (env: Env) => env.WHATSAPP.get(env.WHATSAPP.idFromName('shop'));

/** Known to both Workers without any set-up. */
export const webhookKey = (env: Env) => sha256(`${env.SESSION_SECRET}:whatsapp`);

/** Everything else in the shop also works without the WhatsApp Worker. */
async function linkFrom(ask: () => Promise<Link>): Promise<Link> {
  try {
    return await ask();
  } catch (error) {
    console.warn('No answer from the WhatsApp Worker:', (error as Error).message);
    return { state: 'off' };
  }
}

/** `watched`: somebody has the page open, so WhatsApp stays online. */
export const linkStatus = (env: Env, watched = false): Promise<Link> => linkFrom(async () => object(env).status(watched));
export const startLink = (env: Env, site: string): Promise<Link> => linkFrom(async () => object(env).link(site, await webhookKey(env)));
export const unlink = (env: Env): Promise<Link> => linkFrom(async () => object(env).unlink());

/** Returns WhatsApp's id of the message. */
export async function send(env: Env, phone: string, text: string, picture?: string | null): Promise<string> {
  const sent = await object(env).send(phone, text, picture);
  if ('id' in sent) return sent.id;
  throw new GatewayError(sent.problem, sent.again ? 0 : TIMED_OUT);
}

/** What the WhatsApp Worker posts, checked again here. Null for anything else. */
export function readIncoming(body: unknown): Incoming | null {
  const { kind, id, phone, name, text, seen, removed } = (body ?? {}) as Record<string, unknown>;
  const number = typeof phone === 'string' && /^(\d{8,15})?$/.test(phone) ? phone : null;
  if (kind === 'number' && number !== null) return { kind, phone: number, removed: removed === true };
  if (typeof id !== 'string' || !id) return null;
  if (kind === 'receipt' && (seen === 'delivered' || seen === 'read')) return { kind, id, seen };
  if (kind === 'message' && number && typeof name === 'string' && typeof text === 'string') return { kind, id, phone: number, name, text };
  return null;
}
