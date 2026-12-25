/** Talks to an Evolution API server, which keeps the merchant's WhatsApp connected after they scan a QR code. */

import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import type { Link } from './link.ts';

const INSTANCE = 'shopi-rescue';
const EVENTS = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE'];

export const hasGateway = (env: Env) => !!(env.EVOLUTION_API_URL && env.EVOLUTION_API_KEY);
/** Evolution sends this with every message, so nobody else can post messages to us. */
export const webhookKey = (env: Env) => sha256(`${env.SESSION_SECRET}:whatsapp`);

/** After a timeout nobody knows whether the message was sent, so it must not be sent again. */
export const TIMED_OUT = -1;
export class GatewayError extends Error {
  status: number;
  constructor(status: number) {
    super(`WhatsApp gateway: ${status > 0 ? status : 'no answer'}`);
    this.status = status;
  }
}

async function call<T>(env: Env, path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`${env.EVOLUTION_API_URL!.replace(/\/+$/, '')}${path}`, {
    method,
    headers: { apikey: env.EVOLUTION_API_KEY!, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  }).catch((error: Error) => { throw new GatewayError(error.name === 'TimeoutError' ? TIMED_OUT : 0); });
  if (!response.ok) {
    await response.body?.cancel();
    throw new GatewayError(response.status);
  }
  return (await response.json().catch(() => { throw new GatewayError(TIMED_OUT); })) as T;
}

const problem = (error: unknown): Link => ({ state: error instanceof GatewayError && [401, 403].includes(error.status) ? 'refused' : 'sleeping' });

interface Instance { name?: string; connectionStatus?: string; ownerJid?: string | null }
interface Qr { base64?: string; pairingCode?: string | null; qrcode?: Qr }

export const phoneOf = (jid: string | null | undefined) => jid?.match(/^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/)?.[1];

async function find(env: Env): Promise<Instance | undefined> {
  const all = await call<Instance[]>(env, '/instance/fetchInstances');
  return Array.isArray(all) ? all.find(({ name }) => name === INSTANCE) : undefined;
}

export async function linkStatus(env: Env): Promise<Link> {
  if (!hasGateway(env)) return { state: 'off' };
  try {
    const instance = await find(env);
    if (instance?.connectionStatus === 'open') return { state: 'connected', phone: phoneOf(instance.ownerJid) };
    return { state: instance?.connectionStatus === 'connecting' ? 'connecting' : 'disconnected' };
  } catch (error) {
    return problem(error);
  }
}

/** Makes the instance when needed and returns the QR code to scan. */
export async function connect(env: Env, site: string): Promise<Link> {
  if (!hasGateway(env)) return { state: 'off' };
  const webhook = { enabled: true, url: `${site}/api/webhooks/whatsapp`, headers: { 'x-webhook-key': await webhookKey(env) }, byEvents: false, base64: false, events: EVENTS };
  try {
    const instance = await find(env);
    if (instance?.connectionStatus === 'open') {
      await call(env, `/webhook/set/${INSTANCE}`, 'POST', { webhook });
      return { state: 'connected', phone: phoneOf(instance.ownerJid) };
    }
    let answer: Qr;
    if (instance) {
      await call(env, `/webhook/set/${INSTANCE}`, 'POST', { webhook });
      answer = await call<Qr>(env, `/instance/connect/${INSTANCE}`);
    } else {
      answer = await call<Qr>(env, '/instance/create', 'POST', { instanceName: INSTANCE, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true, webhook });
    }
    const { base64, pairingCode } = answer.qrcode ?? answer;
    return { state: 'connecting', qr: base64?.startsWith('data:image/') ? base64 : undefined, pairingCode: pairingCode ?? undefined };
  } catch (error) {
    return problem(error);
  }
}

export async function disconnect(env: Env): Promise<void> {
  if (!hasGateway(env) || !(await find(env))) return;
  await call(env, `/instance/logout/${INSTANCE}`, 'DELETE').catch(() => {}); // Fails when the phone was never linked.
  await call(env, `/instance/delete/${INSTANCE}`, 'DELETE');
}

/** Returns WhatsApp's id for the message. When the picture fails, the text is still sent. */
export async function send(env: Env, phone: string, text: string, image?: string | null): Promise<string> {
  type Sent = { key?: { id?: string } };
  if (image) {
    const sent = await call<Sent>(env, `/message/sendMedia/${INSTANCE}`, 'POST', { number: phone, mediatype: 'image', mimetype: 'image/webp', fileName: 'offer.webp', media: image, caption: text })
      .catch((error: GatewayError) => {
        if (error.status <= 0) throw error;
        return null;
      });
    if (sent) return sent.key?.id ?? '';
  }
  return (await call<Sent>(env, `/message/sendText/${INSTANCE}`, 'POST', { number: phone, text, linkPreview: false })).key?.id ?? '';
}

export type Incoming =
  | { kind: 'message'; id: string; phone: string; name: string; text: string }
  | { kind: 'receipt'; id: string; seen: 'delivered' | 'read' };

/** Reads what Evolution sends us. Groups, our own messages and everything unknown are left out. */
export function readWebhook(body: unknown): Incoming[] {
  const { event, instance, data } = (body ?? {}) as { event?: string; instance?: string; data?: unknown };
  if (instance !== INSTANCE || !data) return [];
  return (Array.isArray(data) ? data : [data]).flatMap((one): Incoming[] => {
    if (event === 'messages.update') {
      const { keyId, status } = one as { keyId?: string; status?: string };
      const seen = status === 'READ' || status === 'PLAYED' ? 'read' : status === 'DELIVERY_ACK' ? 'delivered' : null;
      return keyId && seen ? [{ kind: 'receipt', id: keyId, seen }] : [];
    }
    if (event !== 'messages.upsert') return [];
    const { key, pushName, message } = one as { key?: { id?: string; remoteJid?: string; fromMe?: boolean }; pushName?: string; message?: { conversation?: string; extendedTextMessage?: { text?: string } } };
    const phone = phoneOf(key?.remoteJid);
    if (!key?.id || !phone || key.fromMe) return [];
    return [{ kind: 'message', id: key.id, phone, name: (pushName ?? '').slice(0, 40), text: (message?.conversation ?? message?.extendedTextMessage?.text ?? '').trim().slice(0, 1000) }];
  });
}
