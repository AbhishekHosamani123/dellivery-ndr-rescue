/**
 * The shop's own WhatsApp link: a linked device, like WhatsApp Web. One object holds the connection and its keys.
 * The shop calls the methods below. What arrives goes to the shop's webhook.
 */

import { DurableObject } from 'cloudflare:workers';
import makeWASocket, { Browsers, generateMessageIDV2, proto, type AnyMessageContent, type BinaryNode, type UserFacingSocketConfig, type WASocket } from 'baileys';
import type { Incoming, Link, Sent, WhatsAppMethods } from '../../src/link.ts';
import { Keys } from './keys.ts';
import { phoneOf, readMessage, readReceipt, type RawMessage } from './read.ts';
import { CHECK_EVERY, duty, HEARTBEAT, next, SCAN_TIME, STAY_ONLINE, type Duty, type Step } from './state.ts';

interface Env {
  WHATSAPP: DurableObjectNamespace<WhatsApp>;
  IMAGES: ImagesBinding;
}

const DAY = 86_400_000;
const CONNECT_LIMIT = 20_000;
const SEND_LIMIT = 30_000;
/** WhatsApp confirms a message in well under a second. */
const CONFIRM_LIMIT = 10_000;
const CONFIRMED = 'CB:ack,class:message';

/** The library's own notes name people and numbers, so only its errors are written down, without numbers. */
const quiet: NonNullable<UserFacingSocketConfig['logger']> = {
  level: 'error',
  child: () => quiet,
  trace() {}, debug() {}, info() {}, warn() {},
  error: (_: unknown, message?: string) => console.warn('WhatsApp library:', String(message).replace(/\d{5,}/g, '…').slice(0, 120)),
};

const within = <T>(time: number, work: Promise<T>, late: T) => Promise.race([work, scheduler.wait(time).then(() => late)]);

export class WhatsApp extends DurableObject<Env> implements WhatsAppMethods {
  #sql: SqlStorage;
  #keys: Keys;
  #link: Link;
  #duty: Duty = { online: false, until: 0, next: 0 };
  #sock?: WASocket;
  #forwarding = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
    this.#sql.exec(`
      CREATE TABLE IF NOT EXISTS waiting (id INTEGER PRIMARY KEY, event TEXT, at INTEGER, due INTEGER, tries INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sent (id TEXT PRIMARY KEY, message BLOB, at INTEGER) WITHOUT ROWID;`);
    this.#keys = new Keys(this.#sql);
    const { me } = this.#keys.creds;
    this.#link = me ? { state: 'connected', phone: phoneOf(me.id) } : { state: ctx.storage.kv.get('removed') ? 'logged_out' : 'disconnected' };
  }

  /** While nobody uses WhatsApp the connection is closed on purpose, and it still counts as connected. */
  async status(watched = false): Promise<Link> {
    const { me } = this.#keys.creds;
    if (watched && me) this.#use();
    return { ...this.#link, ...(this.#link.phone && { name: me?.name }) };
  }

  /** Starts a new link and returns the first code. The page asks `status` for the newer ones. */
  async link(site: string, key: string): Promise<Link> {
    this.ctx.storage.kv.put('site', site);
    this.ctx.storage.kv.put('key', key);
    if (this.#link.phone) return this.status(true);
    this.#forget();
    const now = Date.now();
    this.#step({ type: 'start', now });
    this.#duty = { online: true, until: now + SCAN_TIME, next: now + HEARTBEAT };
    await this.ctx.storage.setAlarm(this.#duty.next);
    void this.#connect();
    for (let tries = 0; tries < 100 && this.#link.state === 'connecting' && !this.#link.qr; tries++) await scheduler.wait(100);
    return this.#link;
  }

  /** Removes this device from the phone, and deletes every key. */
  async unlink(): Promise<Link> {
    if (this.#keys.creds.me && (await within(CONNECT_LIMIT, this.#connect(), false))) {
      const sock = this.#sock!;
      this.#sock = undefined; // So that its goodbye does not look like a phone that removed the shop.
      await sock.logout().catch(() => console.warn('The phone still lists this device.'));
      await sock.destroy();
    }
    this.#forget();
    this.#step({ type: 'unlinked' });
    return this.#link;
  }

  async send(phone: string, text: string, picture?: string | null): Promise<Sent> {
    if (!this.#keys.creds.me) return { problem: 'No phone is linked.', again: true };
    this.#use();
    if (!(await within(CONNECT_LIMIT, this.#connect(), false))) return { problem: 'WhatsApp could not be reached.', again: true };
    return within(SEND_LIMIT, this.#write(this.#sock!, `${phone}@s.whatsapp.net`, text, picture), { problem: 'WhatsApp did not confirm the message.', again: false });
  }

  async #write(sock: WASocket, address: string, text: string, picture?: string | null): Promise<Sent> {
    const id = generateMessageIDV2(sock.user?.id);
    let heard = (_: BinaryNode) => {};
    const confirmed = new Promise<string>((resolve) => { heard = ({ attrs }) => { if (attrs.id === id) resolve(attrs.error ?? ''); }; });
    sock.ws.on(CONFIRMED, heard);
    const put = (content: AnyMessageContent) => sock.sendMessage(address, content, { messageId: id });
    const words = () => put({ text, linkPreview: null });
    const withPicture = async (url: string) => put({ ...(await this.#picture(url)), caption: text });
    try {
      const sent = await (picture ? withPicture(picture).catch((error: Error) => {
        console.warn('A picture was left out:', error.message);
        return words();
      }) : words());
      // A phone that could not read the message asks for it again, sometimes days later.
      this.#sql.exec('DELETE FROM sent WHERE at < ?', Date.now() - 7 * DAY);
      this.#sql.exec('INSERT OR REPLACE INTO sent VALUES (?, ?, ?)', id, proto.Message.encode(sent!.message!).finish(), Date.now());
      const reason = await within(CONFIRM_LIMIT, confirmed, 'no answer');
      return reason ? { problem: `WhatsApp did not take the message (${reason}).`, again: false } : { id };
    } catch (error) {
      return { problem: (error as Error).message, again: true };
    } finally {
      sock.ws.off(CONFIRMED, heard);
    }
  }

  /** As JPEG, with the small blurred preview that a phone shows first. */
  async #picture(url: string) {
    const reply = await fetch(url, { signal: AbortSignal.timeout(CONFIRM_LIMIT) });
    if (!reply.ok) throw new Error(`the shop answered ${reply.status}`);
    const original = await reply.blob();
    const jpeg = async (width: number) => {
      const result = await this.env.IMAGES.input(original.stream()).transform({ width }).output({ format: 'image/jpeg' });
      return Buffer.from(await result.response().arrayBuffer());
    };
    return { image: await jpeg(800), jpegThumbnail: (await jpeg(32)).toString('base64') };
  }

  override async alarm(): Promise<void> {
    const linked = !!this.#keys.creds.me;
    if (linked || this.#duty.online) {
      this.#duty = duty(this.#duty, Date.now());
      if (linked || this.#duty.online) await this.ctx.storage.setAlarm(this.#duty.next);
      if (this.#duty.online) void this.#connect();
      else {
        const sock = this.#sock;
        this.#sock = undefined;
        await sock?.destroy(); // Also stops its timers, which would keep the object running.
        if (!linked) this.#closed(408);
      }
    }
    await this.#forward();
  }

  /** Somebody uses WhatsApp now, so stay online for a while. */
  #use() {
    const now = Date.now();
    if (!this.#duty.online) {
      void this.ctx.storage.setAlarm(now + HEARTBEAT);
      void this.#connect();
    }
    this.#duty = { ...this.#duty, online: true, until: now + STAY_ONLINE };
  }

  /** Opens the connection if it is closed. True when WhatsApp has let us in. The library tries again by itself until we close it. */
  #connect(): Promise<boolean> {
    this.#sock ??= this.#open();
    return this.#sock.connect().then(() => true, () => false);
  }

  #open(): WASocket {
    const keys = this.#keys;
    const sock = makeWASocket({
      auth: keys.state,
      logger: quiet,
      browser: Browsers.ubuntu('Chrome'),
      autoConnect: false,
      markOnlineOnConnect: false, // Otherwise the merchant's own phone would stop ringing.
      getMessage: async ({ id }) => {
        const [row] = this.#sql.exec<{ message: ArrayBuffer }>('SELECT message FROM sent WHERE id = ?', id ?? '');
        return row && proto.Message.decode(new Uint8Array(row.message));
      },
    });
    sock.ev.on('creds.update', () => keys.save());
    sock.ev.on('connection.update', ({ qr, isNewLogin, connection, lastDisconnect }) => {
      if (sock !== this.#sock) return; // We closed it ourselves.
      if (qr) this.#step({ type: 'code', qr, now: Date.now() });
      if (isNewLogin) {
        this.#use();
        this.#step({ type: 'scanned' });
      }
      if (connection === 'open') this.#step({ type: 'open', phone: phoneOf(sock.user?.id) ?? '' });
      if (connection === 'close') this.#closed((lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode ?? 0);
    });
    sock.ev.on('messages.upsert', ({ messages }) => void this.#arrived(sock, messages));
    sock.ev.on('messages.update', async (updates) => {
      await scheduler.wait(2_000); // The shop first has to learn the id of its own message.
      this.#keep(updates.flatMap((one) => readReceipt(one) ?? []));
    });
    return sock;
  }

  #step(step: Step) {
    const { phone = '' } = this.#link;
    this.#link = next(this.#link, step);
    this.ctx.storage.kv.put('removed', this.#link.state === 'logged_out');
    if ((this.#link.phone ?? '') !== phone) this.#keep([{ kind: 'number', phone: this.#link.phone ?? '', removed: this.#link.state === 'logged_out' }]);
  }

  #closed(code: number) {
    this.#step({ type: 'closed', code });
    if (!this.#link.phone && this.#link.state !== 'connecting') this.#forget();
  }

  #forget() {
    void this.#sock?.destroy();
    this.#sock = undefined;
    this.#duty = { online: false, until: 0, next: 0 };
    this.#sql.exec('DELETE FROM sent');
    this.#keys.drop();
    this.#keys = new Keys(this.#sql);
  }

  async #arrived(sock: WASocket, messages: RawMessage[]) {
    for (const raw of messages) {
      const message = readMessage(raw);
      if (!message) continue;
      this.#use();
      const phone = message.phone ?? phoneOf(await sock.signalRepository.lidMapping.getPNForLID(raw.key.remoteJid!));
      if (phone) this.#keep([{ kind: 'message', ...message, phone }]);
      else console.warn('A message came from a hidden number.');
    }
  }

  /** WhatsApp hands over a message once. So it is written down first, and kept until the shop has confirmed it. */
  #keep(events: Incoming[]) {
    const now = Date.now();
    for (const event of events) this.#sql.exec('INSERT INTO waiting (event, at, due) VALUES (?, ?, ?)', JSON.stringify(event), now, now);
    void this.#forward();
  }

  async #forward() {
    if (this.#forwarding) return;
    this.#forwarding = true;
    const { kv } = this.ctx.storage;
    try {
      for (;;) {
        const [row] = this.#sql.exec<{ id: number; event: string; at: number; tries: number }>('SELECT * FROM waiting WHERE due <= ? ORDER BY id LIMIT 1', Date.now());
        if (!row) break;
        const headers = { 'content-type': 'application/json', 'x-webhook-key': kv.get<string>('key')! };
        const confirmed = await fetch(`${kv.get('site')}/api/webhooks/whatsapp`, { method: 'POST', headers, body: row.event, signal: AbortSignal.timeout(SEND_LIMIT) }).then(({ ok }) => ok, () => false);
        if (confirmed || row.at < Date.now() - 3 * DAY) this.#sql.exec('DELETE FROM waiting WHERE id = ?', row.id);
        else {
          const due = Date.now() + Math.min(CHECK_EVERY, 5_000 * 2 ** row.tries);
          this.#sql.exec('UPDATE waiting SET tries = tries + 1, due = ? WHERE id = ?', due, row.id);
          if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(due);
        }
      }
    } finally {
      this.#forwarding = false;
    }
  }
}

/** Nothing here is public. */
export default { fetch: () => new Response(null, { status: 404 }) } satisfies ExportedHandler<Env>;
