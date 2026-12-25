/**
 * Stands in for the WhatsApp Worker in tests: the same names and methods, and never any contact with WhatsApp.
 *
 * A test plays the phones through a small door. It is on the address of the shop, with one extra header:
 *   fetch(BASE + '/scan', { method: 'POST', headers: { 'MF-Route-Override': 'dellivery-ndr-rescue-whatsapp' }, body: '{}' })
 *
 *   /scan    { phone, name }        the merchant scans the code
 *   /write   { phone, name, text }  a customer writes to the shop
 *   /seen    { id, seen }           ticks: "delivered" or "read". Without `id`, for every message so far
 *   /sent                           what the shop has sent: [{ id, phone, text, picture, at }]
 *   /lose, /remove, /expire         the connection breaks, the phone removes the shop, nobody scans
 *   /refuse  { times }              WhatsApp does not take the next messages
 */

import { DurableObject } from 'cloudflare:workers';
import type { Incoming, Link, Sent, WhatsAppMethods } from '../../src/link.ts';
import { next, SCAN_TIME, type Step } from '../../whatsapp/src/state.ts';

interface Env {
  WHATSAPP: DurableObjectNamespace<WhatsApp>;
}

interface Play { phone?: string; name?: string; text?: string; id?: string; seen?: 'delivered' | 'read'; times?: number }

const RENEW = 20_000;

export class WhatsApp extends DurableObject<Env> implements WhatsAppMethods {
  #kv = this.ctx.storage.kv;

  get #link(): Link {
    return this.#kv.get<Link>('link') ?? { state: 'disconnected' };
  }

  #step(step: Step) {
    this.#kv.put('link', next(this.#link, step));
  }

  /** A new made-up code every 20 seconds. The real one has the same length. */
  #code(now: number): Step {
    const start = this.#link.until! - SCAN_TIME;
    const turn = Math.floor((now - start) / RENEW);
    return { type: 'code', qr: `2@FAKE-CODE-FOR-TESTS-${turn},`.padEnd(239, 'xY7+'), now: start + turn * RENEW };
  }

  async status(): Promise<Link> {
    const { state, until = 0, scanned } = this.#link;
    if (state === 'connecting' && !scanned) this.#step(Date.now() > until ? { type: 'closed', code: 408 } : this.#code(Date.now()));
    return { ...this.#link, ...(this.#link.phone && { name: this.#kv.get<string>('name') }) };
  }

  async link(site: string, key: string): Promise<Link> {
    this.#kv.put('site', site);
    this.#kv.put('key', key);
    if (this.#link.phone) return this.status();
    this.#step({ type: 'start', now: Date.now() });
    this.#step(this.#code(Date.now()));
    return this.#link;
  }

  async unlink(): Promise<Link> {
    this.#step({ type: 'unlinked' });
    return this.#link;
  }

  async send(phone: string, text: string, picture?: string | null): Promise<Sent> {
    if (this.#link.state !== 'connected') return { problem: 'No phone is linked.', again: true };
    const refuse = this.#kv.get<number>('refuse') ?? 0;
    if (refuse) {
      this.#kv.put('refuse', refuse - 1);
      return { problem: 'WhatsApp did not take the message (test).', again: false };
    }
    const sent = this.#sent;
    const id = `TEST-${Date.now()}-${sent.length}`;
    this.#kv.put('sent', [...sent, { id, phone, text, picture: picture ?? null, at: Date.now() }].slice(-200));
    return { id };
  }

  get #sent(): { id: string; phone: string; text: string; picture: string | null; at: number }[] {
    return this.#kv.get('sent') ?? [];
  }

  async #post(event: Incoming) {
    const { status } = await fetch(`${this.#kv.get('site')}/api/webhooks/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-key': this.#kv.get<string>('key') ?? '' }, body: JSON.stringify(event) });
    return status;
  }

  /** The other side of the door. */
  async play(what: string, { phone = '919000000001', name = 'Test shop', text = '', id, seen = 'read', times = 1 }: Play) {
    switch (what) {
      case 'sent': return this.#sent;
      case 'refuse': return this.#kv.put('refuse', times);
      case 'write': return this.#post({ kind: 'message', id: `CUSTOMER-${crypto.randomUUID()}`, phone, name, text });
      case 'seen': return Promise.all(this.#sent.filter((one) => !id || one.id === id).map((one) => this.#post({ kind: 'receipt', id: one.id, seen })));
      case 'scan':
        this.#kv.put('name', name);
        this.#step({ type: 'open', phone });
        break;
      case 'lose': this.#step({ type: 'closed', code: 428 }); break;
      case 'remove': this.#step({ type: 'closed', code: 401 }); break;
      case 'expire': this.#step({ type: 'closed', code: 408 }); break;
      default: throw new Error(`Nothing here: ${what}`);
    }
    await this.#post({ kind: 'number', phone: this.#link.phone ?? '' });
    return this.#link;
  }
}

export default {
  async fetch(request, { WHATSAPP }) {
    const body = await request.json<Play>().catch(() => ({}));
    const result = await WHATSAPP.get(WHATSAPP.idFromName('shop')).play(new URL(request.url).pathname.slice(1), body);
    return Response.json(result ?? { ok: true });
  },
} satisfies ExportedHandler<Env>;
