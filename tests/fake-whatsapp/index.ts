/**
 * Stands in for the WhatsApp Worker in tests: the same names and methods, and never any contact with WhatsApp.
 * The other methods play the phones. A test script calls them through `phones.ts`.
 */

import { DurableObject } from 'cloudflare:workers';
import type { Incoming, Link, Sent, WhatsAppMethods } from '../../src/link.ts';
import { next, SCAN_TIME, type Step } from '../../whatsapp/src/state.ts';

const RENEW = 20_000;

export interface SentMessage { id: string; phone: string; text: string; picture: string | null; at: number }

export class WhatsApp extends DurableObject implements WhatsAppMethods {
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
    const sent = await this.sent();
    const id = `TEST-${Date.now()}-${sent.length}`;
    this.#kv.put('sent', [...sent, { id, phone, text, picture: picture ?? null, at: Date.now() }].slice(-200));
    return { id };
  }

  // The phones

  /** The merchant scans the code. */
  async scan(phone = '919000000001', name = 'Test shop'): Promise<void> {
    this.#kv.put('name', name);
    await this.#phone({ type: 'open', phone });
  }

  /** The merchant removes the shop on the phone. */
  async remove(): Promise<void> {
    await this.#phone({ type: 'closed', code: 401 });
  }

  /** The connection breaks. */
  async lose(): Promise<void> {
    await this.#phone({ type: 'closed', code: 428 });
  }

  /** Nobody scans the code in time. */
  async expire(): Promise<void> {
    await this.#phone({ type: 'closed', code: 408 });
  }

  /** A customer writes to the shop. */
  async write(phone: string, text: string, name = 'Test customer'): Promise<void> {
    await this.#post({ kind: 'message', id: `CUSTOMER-${crypto.randomUUID()}`, phone, name, text });
  }

  /** What the shop has sent, oldest first. */
  async sent(): Promise<SentMessage[]> {
    return this.#kv.get<SentMessage[]>('sent') ?? [];
  }

  /** The ticks for one message, or for all so far. */
  async seen(seen: 'delivered' | 'read' = 'read', id?: string): Promise<void> {
    for (const one of await this.sent()) if (!id || one.id === id) await this.#post({ kind: 'receipt', id: one.id, seen });
  }

  /** WhatsApp does not take the next messages. */
  async refuse(times = 1): Promise<void> {
    this.#kv.put('refuse', times);
  }

  async #phone(step: Step) {
    this.#step(step);
    await this.#post({ kind: 'number', phone: this.#link.phone ?? '', removed: this.#link.state === 'logged_out' });
  }

  async #post(event: Incoming): Promise<void> {
    const headers = { 'content-type': 'application/json', 'x-webhook-key': this.#kv.get<string>('key') ?? '' };
    const { ok, status } = await fetch(`${this.#kv.get('site')}/api/webhooks/whatsapp`, { method: 'POST', headers, body: JSON.stringify(event) });
    if (!ok) throw new Error(`The shop answered ${status}.`);
  }
}

export default { fetch: () => new Response(null, { status: 404 }) } satisfies ExportedHandler;
