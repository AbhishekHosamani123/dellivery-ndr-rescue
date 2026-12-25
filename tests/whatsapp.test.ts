import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/desk.ts';
import { connect, linkStatus, phoneOf, readWebhook, send } from '../src/whatsapp.ts';

const env = { EVOLUTION_API_URL: 'https://gateway.test/', EVOLUTION_API_KEY: 'test-only', SESSION_SECRET: 'test-only' } as Env;
/** Answers like Evolution API 2.3 and records each request. */
function gateway(answers: Record<string, () => Response>) {
  const calls: { path: string; body: any }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: init.body && JSON.parse(init.body as string) });
    return (answers[path] ?? (() => new Response('{}', { status: 404 })))();
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());
const upsert = (key: object, message: object = { conversation: 'hello' }) => ({ event: 'messages.upsert', instance: 'shopi-rescue', data: { key: { id: 'A1', remoteJid: '919800000001@s.whatsapp.net', fromMe: false, ...key }, pushName: 'Asha', message } });

describe('WhatsApp gateway', () => {
  it('is off without an address and a key', async () => {
    expect(await linkStatus({} as Env)).toEqual({ state: 'off' });
  });
  it('makes the instance with a private webhook and returns the QR code', async () => {
    const calls = gateway({
      '/instance/fetchInstances': () => Response.json([{ name: 'someone-else', connectionStatus: 'open' }]),
      '/instance/create': () => Response.json({ instance: {}, qrcode: { base64: 'data:image/png;base64,AAAA', pairingCode: null } }, { status: 201 }),
    });
    expect(await connect(env, 'https://shop.test')).toEqual({ state: 'connecting', qr: 'data:image/png;base64,AAAA', pairingCode: undefined });
    expect(calls[1].body).toMatchObject({ integration: 'WHATSAPP-BAILEYS', groupsIgnore: true, webhook: { url: 'https://shop.test/api/webhooks/whatsapp' } });
    expect(calls[1].body.webhook.headers['x-webhook-key']).toMatch(/^[0-9a-f]{64}$/);
  });
  it('tells a sleeping gateway from a wrong key', async () => {
    gateway({ '/instance/fetchInstances': () => new Response('', { status: 503 }) });
    expect((await linkStatus(env)).state).toBe('sleeping');
    gateway({ '/instance/fetchInstances': () => new Response('{}', { status: 401 }) });
    expect((await linkStatus(env)).state).toBe('refused');
  });
  it('sends the text alone when the picture is refused', async () => {
    const calls = gateway({ '/message/sendMedia/shopi-rescue': () => new Response('{}', { status: 400 }), '/message/sendText/shopi-rescue': () => Response.json({ key: { id: 'B2' } }) });
    expect(await send(env, '919800000001', 'Hi', 'https://shop.test/a.webp')).toBe('B2');
    expect(calls.map(({ path }) => path)).toEqual(['/message/sendMedia/shopi-rescue', '/message/sendText/shopi-rescue']);
  });
});

describe('messages from WhatsApp', () => {
  it('reads text from a person', () => {
    expect(readWebhook(upsert({}))).toEqual([{ kind: 'message', id: 'A1', phone: '919800000001', name: 'Asha', text: 'hello' }]);
    expect(readWebhook(upsert({}, { extendedTextMessage: { text: ' hi ' } }))).toMatchObject([{ text: 'hi' }]);
  });
  it('leaves out groups, our own messages, other instances and nonsense', () => {
    expect(readWebhook(upsert({ remoteJid: '1203630@g.us' }))).toEqual([]);
    expect(readWebhook(upsert({ fromMe: true }))).toEqual([]);
    expect(readWebhook({ ...upsert({}), instance: 'other' })).toEqual([]);
    for (const nonsense of [null, 5, {}, { event: 'messages.upsert', instance: 'shopi-rescue', data: [{}] }]) expect(readWebhook(nonsense)).toEqual([]);
  });
  it('reads receipts and phone numbers', () => {
    const update = (status: string) => readWebhook({ event: 'messages.update', instance: 'shopi-rescue', data: { keyId: 'B2', status } });
    expect(update('READ')).toEqual([{ kind: 'receipt', id: 'B2', seen: 'read' }]);
    expect(update('SERVER_ACK')).toEqual([]);
    expect(phoneOf('919800000001:12@s.whatsapp.net')).toBe('919800000001');
  });
});
