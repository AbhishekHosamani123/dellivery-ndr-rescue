/** WhatsApp chats with customers. The AI answers, until a person takes over. */

import { productById } from './catalogue.ts';
import { forAi, tickOf, wantsPerson, type Chat, type ChatCounts, type ChatCustomer, type ChatDetail, type ChatRow, type Writer } from './chats.ts';
import type { Env } from './desk.ts';
import { Marketing } from './marketing.ts';
import type { ShopOrder } from './orders.ts';
import { DAY, type Row } from './shop.ts';
import type { Incoming } from './whatsapp.ts';

const KEEP = 90 * DAY;
/** The daily limit for offers in marketing.ts. */
const OFFERS_A_DAY = 100;
const LIST = 100;
const LINES = 200;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY, phone TEXT, at INTEGER, by TEXT, text TEXT, outbox INTEGER);
CREATE INDEX IF NOT EXISTS chats_phone ON chats (phone, id);
CREATE TABLE IF NOT EXISTS talks (phone TEXT PRIMARY KEY, id TEXT UNIQUE, name TEXT, person INTEGER DEFAULT 0, unread INTEGER DEFAULT 0, last INTEGER);
`;
/** The name from the last order is better than the one from WhatsApp. */
const TALKS = `SELECT t.id, t.rowid AS nth, t.phone, COALESCE(k.name, NULLIF(t.name, ''), 'Customer') AS name, t.person, t.unread, t.last, COALESCE(s.out, 0) AS out, s.who FROM talks t LEFT JOIN subscribers s ON s.phone = t.phone LEFT JOIN contacts k ON k.who = s.who`;
const VIEWS: Record<string, string> = { unread: 't.unread > 0', person: 't.person = 1' };

const chatOf = (row: Row): Chat => ({ id: row.id as string, nth: row.nth as number, name: row.name as string, phone: row.phone as string, person: !!row.person, out: !!row.out, unread: row.unread as number });

export class Inbox extends Marketing {
  private writer: Writer = 'ai';
  /** The message of somebody we do not know. It is written down only if they join with it. */
  private stranger?: { phone: string; name: string; text: string };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    this.jobs.push({
      next: () => { const [oldest] = this.rows('SELECT at FROM chats ORDER BY id LIMIT 1'); return oldest ? (oldest.at as number) + KEEP + DAY : null; },
      run: (now) => {
        this.sql.exec('DELETE FROM chats WHERE at < ?', now - KEEP);
        this.sql.exec('DELETE FROM talks WHERE last NOT IN (SELECT id FROM chats)');
      },
    });
  }

  /** Writes a message into the chat with this number. The first one makes the chat. */
  private note(phone: string, by: Writer, text: string, { name = '', outbox = null }: { name?: string; outbox?: number | null } = {}): void {
    const { stranger } = this;
    if (stranger?.phone === phone) {
      this.stranger = undefined;
      this.note(phone, 'customer', stranger.text, stranger);
    }
    this.sql.exec(`INSERT INTO talks (phone, id, name) VALUES (?, ?, ?) ON CONFLICT (phone) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), talks.name)`, phone, crypto.randomUUID().slice(0, 8), name);
    const [{ id }] = this.rows('INSERT INTO chats (phone, at, by, text, outbox) VALUES (?, ?, ?, ?, ?) RETURNING id', phone, Date.now(), by, text, outbox);
    // Order news and offers do not move a chat to the top.
    const talking = by === 'customer' || by === 'ai' || by === 'person';
    this.sql.exec('UPDATE talks SET last = CASE WHEN last IS NULL OR ? THEN ? ELSE last END, unread = unread + ? WHERE phone = ?', talking ? 1 : 0, id, by === 'customer' ? 1 : 0, phone);
  }

  /** `person`: a person of the shop wrote it, not the AI. */
  override say(phone: string, text: string, person = false): Promise<void> {
    this.writer = person ? 'person' : 'ai';
    const done = super.say(phone, text);
    this.writer = 'ai';
    this.tell();
    return done;
  }

  protected override moved(order: ShopOrder): void {
    this.writer = 'news';
    super.moved(order);
    this.writer = 'ai';
  }

  protected override queue(phone: string, text: string, options: { campaign?: number | null; who?: string | null; image?: string | null } = {}): void {
    if (!this.shopPhone()) return;
    super.queue(phone, text, options);
    this.note(phone, options.campaign ? 'offer' : this.writer, text, { outbox: this.rows('SELECT MAX(id) AS id FROM outbox')[0].id as number });
  }

  /** The customer said STOP somewhere else, for example in the rescue chat. It counts here too, also for a number that never wrote to us. */
  stopFor(phone: string): void {
    const number = phone.replace(/\D/g, '').replace(/^0+/, '').replace(/^(?=\d{10}$)/, '91');
    this.sql.exec('INSERT INTO subscribers (phone, at, out) VALUES (?, ?, 1) ON CONFLICT (phone) DO UPDATE SET out = 1', number, Date.now());
    this.sql.exec(`UPDATE outbox SET status = 'skipped' WHERE phone = ? AND status = 'queued'`, number);
  }

  /** The orders of the person with this number, newest first. */
  private ordersOf(phone: string): ShopOrder[] {
    const [person] = this.rows('SELECT who FROM subscribers WHERE phone = ?', phone);
    return person?.who ? this.ordersSince(0).filter((order) => !order.sample && (order.customer ?? order.id) === person.who).reverse() : [];
  }

  /** The chat about a failed delivery, which the rescue agent answers. */
  private rescueOf = (phone: string) => this.ordersOf(phone).find((order) => order.status === 'failed' && order.chat)?.chat ?? null;

  /** `person`: the rescue chat must stay quiet too. */
  override async incoming(message: Extract<Incoming, { kind: 'message' }>): Promise<{ chat: string; link: boolean; person?: boolean } | null> {
    const { id, phone, name, text } = message;
    if (this.rows('SELECT 1 FROM received WHERE id = ?', id).length) return null; // Sent to us twice.
    const [customer] = this.rows('SELECT out FROM subscribers WHERE phone = ?', phone);
    if (!customer) {
      this.stranger = { phone, name, text };
      const answer = super.incoming(message); // Who joins gets the first words at once, before any wait.
      this.stranger = undefined;
      return answer;
    }
    this.note(phone, 'customer', text, { name });
    const [talk] = this.rows('SELECT id, person FROM talks WHERE phone = ?', phone);
    const person = !!talk.person;
    const rescued = !!this.rescueOf(phone);
    const asks = !person && !rescued && !customer.out && wantsPerson(text);
    this.tell({ title: asks ? 'A customer asks for a person on WhatsApp' : 'New WhatsApp message', detail: asks || person ? 'The AI does not answer this chat.' : undefined, link: `inbox/${talk.id}`, tone: asks || person ? 'warn' : undefined });
    if (rescued || (!asks && forAi(person, text))) {
      const rescue = await super.incoming(message);
      return rescue && { ...rescue, person };
    }
    this.sql.exec('INSERT INTO received VALUES (?, ?, ?)', id, phone, Date.now());
    if (asks) {
      this.handOver(phone, true, 'The customer asked for a person.');
      await this.say(phone, 'I have asked a person from the shop to answer you here. They will write as soon as they can.');
    }
    return null;
  }

  private handOver(phone: string, person: boolean, words: string): void {
    this.sql.exec('UPDATE talks SET person = ? WHERE phone = ?', person ? 1 : 0, phone);
    this.note(phone, 'mark', words);
  }

  inboxCounts(): ChatCounts {
    const [{ all, unread, person, waiting }] = this.rows(`SELECT COUNT(*) AS "all", COALESCE(SUM(t.unread > 0), 0) AS unread, COALESCE(SUM(t.person), 0) AS person, COALESCE(SUM(t.person AND NOT t.out AND c.by != 'person'), 0) AS waiting FROM (${TALKS}) t JOIN chats c ON c.id = t.last`);
    return { all, unread, person, waiting } as unknown as ChatCounts;
  }

  /** The newest chats. The search looks at names, words and the last four digits of the number. */
  inboxChats(view: string, search: string): ChatRow[] {
    const where = [VIEWS[view], search && '(instr(lower(t.name), ?1) OR instr(substr(t.phone, -4), ?1) OR EXISTS (SELECT 1 FROM chats WHERE phone = t.phone AND instr(lower(text), ?1)))'].filter(Boolean).join(' AND ');
    return this.rows(`SELECT t.*, c.at, c.by, c.text FROM (${TALKS}) t JOIN chats c ON c.id = t.last ${where && `WHERE ${where}`} ORDER BY c.id DESC LIMIT ${LIST}`, ...(search ? [search.toLowerCase()] : []))
      .map((row) => ({ ...chatOf(row), last: { at: row.at as number, by: row.by as Writer, text: (row.text as string).slice(0, 120) } }));
  }

  inboxChat(id: string): ChatDetail | null {
    const [talk] = this.rows(`${TALKS} WHERE t.id = ?`, id);
    if (!talk) return null;
    const lines = this.rows(`SELECT c.id, c.at, c.by, c.text, c.outbox, o.status, o.seen FROM chats c LEFT JOIN outbox o ON o.id = c.outbox WHERE c.phone = ? ORDER BY c.id DESC LIMIT ${LINES}`, talk.phone).reverse();
    return {
      ...chatOf(talk),
      lines: lines.map((row) => ({ id: row.id as number, at: row.at as number, by: row.by as Writer, text: row.text as string, ...(row.outbox && { tick: tickOf(row.status as string | null, row.seen as string | null) }) })),
    };
  }

  async inboxCustomer(id: string): Promise<ChatCustomer | null> {
    const [talk] = this.rows(`${TALKS} WHERE t.id = ?`, id);
    if (!talk) return null;
    if (talk.who) await this.makeKeys([talk.who as string]);
    const orders = this.ordersOf(talk.phone as string).slice(0, 4);
    return { who: talk.who ? this.keyOf(talk.who as string) : null, orders: orders.map(({ id: order, at, status, total, lines }) => ({ id: order, at, status, total, items: lines.map((line) => line.name ?? productById(line.id)?.name).join(', ') })) };
  }

  inboxRead(id: string): void {
    this.sql.exec('UPDATE talks SET unread = 0 WHERE id = ?', id);
  }

  /** A person takes the chat, or gives it back to the AI. Also names the rescue chat, which must change hands too. */
  inboxTake(id: string, person: boolean): { phone: string; rescue: string | null } | null {
    const [talk] = this.rows(`${TALKS} WHERE t.id = ?`, id);
    if (!talk) return null;
    const phone = talk.phone as string;
    if (!!talk.person !== person) this.handOver(phone, person, person ? 'A person answers now.' : 'The AI answers again.');
    this.tell();
    return { phone, rescue: this.rescueOf(phone) };
  }

  /** Sends the words of a person, who takes the chat with them. For a rescue chat the caller must send them there. */
  async inboxWrite(id: string, text: string): Promise<{ error: string } | { phone: string; rescue: string | null }> {
    if (!this.shopPhone()) return { error: 'WhatsApp is not connected.' };
    const [talk] = this.rows(`${TALKS} WHERE t.id = ?`, id);
    if (!talk) return { error: 'This chat does not exist.' };
    if (talk.out) return { error: 'This customer said STOP. You can write again when they send START.' };
    const { phone, rescue } = this.inboxTake(id, true)!;
    if (!rescue) await this.say(phone, text, true);
    return { phone, rescue };
  }

  /** Offers go out in bulk, so their ticks wait until somebody looks again. */
  override receipt(event: Extract<Incoming, { kind: 'receipt' }>): void {
    super.receipt(event);
    if (this.rows('SELECT 1 FROM outbox WHERE wa_id = ? AND campaign IS NULL AND id > (SELECT MAX(id) FROM outbox) - 50', event.id).length) this.tell();
  }

  /** The shop's number was linked, or its link has ended. */
  numberChanged(phone: string, removed: boolean): void {
    this.setShopPhone(phone);
    this.tell(removed ? { title: 'WhatsApp is not linked any more', detail: 'Customers get no messages until you link it again.', link: 'whatsapp', tone: 'bad' } : null);
  }

  /** Adds what went out in the last 24 hours. */
  override whatsappCounts() {
    const [day] = this.rows(`SELECT COUNT(*) AS sent, COALESCE(SUM(campaign IS NOT NULL), 0) AS offers, COALESCE(SUM(seen IS NOT NULL), 0) AS arrived, COALESCE(SUM(seen = 'read'), 0) AS "read" FROM (SELECT * FROM outbox ORDER BY id DESC LIMIT 500) WHERE status = 'sent' AND sent_at > ?`, Date.now() - DAY);
    return { ...super.whatsappCounts(), day: { ...(day as unknown as { sent: number; offers: number; arrived: number; read: number }), limit: OFFERS_A_DAY } };
  }
}
