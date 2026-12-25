/**
 * The desk: one Durable Object per TMS key.
 *
 * It holds the database, the shared TMS rate limit and the timers. Having one
 * object per key means the 30-a-minute limit is counted in exactly one place.
 */

import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_POLICY, greeting, isOver, open, reminder, respond, startLanguage,
  type Conversation, type Policy, type Tools, type WriteResult,
} from './agent.ts';
import { askModel, USD_PER_TOKEN } from './llm.ts';
import { savedText } from './replies.ts';
import { sha256 } from './hash.ts';
import { daytime } from './dates.ts';
import type { WhatsAppMethods } from './link.ts';
import type { Agreed } from './orders.ts';
import type { Shop } from './owner.ts';
import { RateLimiter, TmsClient, TmsRefused, TmsUnavailable, type NdrEvent, type Write } from './tms.ts';
import { readWithRules, type Language, type Llm } from './understand.ts';

export interface Env {
  AI: Ai;
  DESK: DurableObjectNamespace<Desk>;
  SHOP: DurableObjectNamespace<Shop>;
  TMS_BASE_URL: string;
  TMS_API_KEY: string;
  /** "on": visitors may look at the dashboard without a password. */
  DEMO?: string;
  EVAL_HOOKS: string;
  REMINDER_MINUTES: string;
  CONSOLE_PASSWORD: string;
  SESSION_SECRET: string;
  /** The object in the WhatsApp Worker (`whatsapp/`). Without that Worker, everything works except WhatsApp. */
  WHATSAPP: DurableObjectNamespace<WhatsAppMethods & Rpc.DurableObjectBranded>;
  /** A second language model, used first when this is set. See llm.ts. */
  MERCURY_API_KEY?: string;
  LOGIN_LIMIT: RateLimit;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
}

export interface Filters {
  status?: string;
  reason?: string;
  brand?: string;
  language?: string;
  q?: string;
  page?: number;
}

export interface Message {
  sender: 'agent' | 'customer' | 'ops';
  text: string;
  at: number;
}

type Row = Record<string, SqlStorageValue>;

const INR_PER_USD = 90;

const MINUTE = 60_000;
const POLL_EVERY = 5 * MINUTE;
const RETRY_EVERY = MINUTE;
const RING_FOR = 45_000;
const MAX_RETRIES = 15;
const PAGE_SIZE = 50;

/** Demo chats per hour. One visitor gets at most a quarter of them. */
const DEMOS = 60;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS phones (conversation_id TEXT PRIMARY KEY, phone TEXT);
CREATE TABLE IF NOT EXISTS shipments (
  awb TEXT PRIMARY KEY, ndr_id TEXT, brand TEXT, reason TEXT, attempted_at TEXT, name TEXT, city TEXT,
  event TEXT, conversation_id TEXT);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, awb TEXT, state TEXT, status TEXT, language TEXT, controller TEXT, rescued INTEGER DEFAULT 0,
  started_at INTEGER, resolved_at INTEGER, updated_at INTEGER, due_at INTEGER, due TEXT,
  tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS conversations_due ON conversations (due_at);
CREATE INDEX IF NOT EXISTS conversations_status ON conversations (status);
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, conversation_id TEXT, sender TEXT, text TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS messages_conversation ON messages (conversation_id);
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY, conversation_id TEXT, awb TEXT, action TEXT, body TEXT, status TEXT, tries INTEGER DEFAULT 0, at INTEGER);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, awb TEXT, at INTEGER, kind TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS events_awb ON events (awb);
CREATE TABLE IF NOT EXISTS calls (conversation_id TEXT PRIMARY KEY, state TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS opted_out (customer TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`;

type Metrics = ReturnType<Desk['count']>;

export class Desk extends DurableObject<Env> {
  private sql: SqlStorage;
  private limiter = new RateLimiter();
  /** One stub, so that messages keep their order. */
  private shop = this.env.SHOP.get(this.env.SHOP.idFromName('main'));
  private locks = new Map<string, Promise<unknown>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
  }

  /** Must be called before anything else. The main desk also imports and polls the NDR feed. */
  async setUp(id: string, tmsKey: string, isMain: boolean): Promise<void> {
    if (this.setting('tms_key') === tmsKey) return;
    this.setSetting('id', id);
    this.setSetting('tms_key', tmsKey);
    if (isMain) {
      this.setSetting('import_page', '1');
      await this.wakeAt(Date.now());
    }
  }

  // Conversations

  /**
   * Starts a chat for a shipment. Returns null when the TMS has no NDR for it.
   * Sandbox test deliveries all share one phone number, so an opt-out on one
   * test (`isTest`) must not silence the others.
   */
  async start(awb: string, isTest = false): Promise<{ id: string; messages: Message[] } | null> {
    return this.oneAtATime(awb, async () => {
      let event = this.savedEvent(awb);
      if (!event) {
        event = await this.tms().ndrFor(awb);
        if (!event) return null;
        this.saveEvent(event);
      }
      const existing = this.first('SELECT conversation_id AS id FROM shipments WHERE awb = ?', awb)?.id as string | null;
      if (existing) return { id: existing, messages: this.messages(existing) };

      const id = `${this.setting('id')}-${crypto.randomUUID()}`;
      const policy = this.brands()[event.brand] ?? DEFAULT_POLICY;
      const wanted = startLanguage(event.customer.preferred_language, event.address.city);
      const c: Conversation = {
        policy,
        order: { name: event.customer.name, brand: event.brand, item: event.items[0]?.name ?? 'your order', amount: event.cod_amount },
        address: { line1: event.address.line1, landmark: event.address.landmark ?? '', city: event.address.city, pincode: event.address.pincode },
        reason: event.reason_code,
        language: policy.languages.includes(wanted) ? wanted : policy.languages[0] ?? 'en',
        status: 'open', asked: 'want', draft: {}, outcomes: [], unclear: 0,
      };
      const blocked = !isTest && !!this.first('SELECT 1 AS x FROM opted_out WHERE customer = ?', await customerId(event));
      const now = Date.now();
      if (blocked) c.status = 'opted_out';
      const opening = blocked ? [] : open(c);
      this.sql.exec(
        `INSERT INTO conversations (id, awb, state, status, language, controller, started_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'agent', ?, ?)`,
        id, awb, JSON.stringify(c), c.status, c.language, now, now,
      );
      this.sql.exec('UPDATE shipments SET conversation_id = ? WHERE awb = ?', id, awb);
      this.log(awb, blocked ? 'NOT_CONTACTED' : 'CONVERSATION_STARTED', blocked ? 'Customer opted out earlier' : `Language: ${c.language}`);
      for (const text of opening) this.say(id, 'agent', text);
      if (!blocked) await this.setDue(id, 'remind');
      return { id, messages: this.messages(id) };
    });
  }

  /** What the customer sees. `over` means the agent has nothing more to ask. */
  chat(id: string) {
    const row = this.first('SELECT c.status, c.state, s.brand FROM conversations c JOIN shipments s ON s.awb = c.awb WHERE c.id = ?', id);
    if (!row) return null;
    const c = JSON.parse(row.state as string) as Conversation;
    const ringing = !!this.first(`SELECT 1 AS x FROM calls WHERE conversation_id = ? AND state = 'ringing' AND at > ?`, id, Date.now() - RING_FOR);
    return { messages: this.messages(id), brand: row.brand as string, status: row.status as string, language: c.language, over: isOver(c), ringing, agreed: this.agreed(id, c) };
  }

  // Voice calls. The customer's browser rings, speaks and listens. What it hears goes to `receive`, like a typed message.

  /** Rings the customer. Returns the reason when the agent may not call. */
  async ring(id: string): Promise<string | null> {
    const row = this.first('SELECT awb, state, controller FROM conversations WHERE id = ?', id);
    if (!row) return 'No such chat.';
    if (row.controller === 'human') return 'Hand the chat back to the agent first.';
    if (isOver(JSON.parse(row.state as string) as Conversation)) return 'There is nothing left to ask this customer.';
    this.sql.exec(`INSERT OR REPLACE INTO calls VALUES (?, 'ringing', ?)`, id, Date.now());
    this.log(row.awb as string, 'CALL_STARTED');
    await this.wakeAt(Date.now() + RING_FOR);
    return null;
  }

  /** The customer answers, or changes the language. Returns the first words, or null when there is nothing to talk about. */
  async answerCall(id: string, wanted?: Language): Promise<{ text: string; language: Language; languages: Language[] } | null> {
    return this.oneAtATime(id, async () => {
      const row = this.first('SELECT awb, state, controller FROM conversations WHERE id = ?', id);
      const c = row && (JSON.parse(row.state as string) as Conversation);
      if (!c || row.controller === 'human' || isOver(c)) return null;
      const text = greeting(c, Date.now(), wanted);
      if (this.first('SELECT state FROM calls WHERE conversation_id = ?', id)?.state !== 'talking') {
        this.sql.exec(`INSERT OR REPLACE INTO calls VALUES (?, 'talking', ?)`, id, Date.now());
        this.log(row.awb as string, 'CALL_ANSWERED');
      }
      this.saveState(id, c);
      this.say(id, 'agent', text);
      await this.setDue(id, 'remind');
      return { text, language: c.language, languages: c.policy.languages };
    });
  }

  /** The customer hangs up, or does not want to talk. */
  endCall(id: string): void {
    const row = this.first('SELECT s.awb, k.state, k.at FROM calls k JOIN shipments s ON s.conversation_id = k.conversation_id WHERE k.conversation_id = ?', id);
    if (row?.state === 'ringing') this.log(row.awb as string, 'CALL_DECLINED');
    if (row?.state === 'talking') this.log(row.awb as string, 'CALL_ENDED', `${Math.round((Date.now() - (row.at as number)) / 1000)} seconds`);
    this.sql.exec('DELETE FROM calls WHERE conversation_id = ?', id);
  }

  /** From now on this chat also goes to WhatsApp, starting with what we have said since the customer last wrote. */
  linkWhatsapp(id: string, phone: string): void {
    const known = this.first('SELECT phone FROM phones WHERE conversation_id = ?', id)?.phone;
    if (known === phone || !this.first('SELECT 1 AS x FROM conversations WHERE id = ?', id)) return;
    this.sql.exec('INSERT OR REPLACE INTO phones VALUES (?, ?)', id, phone);
    const messages = this.messages(id);
    const unanswered = messages.slice(messages.findLastIndex(({ sender }) => sender === 'customer') + 1);
    for (const { text, sender } of unanswered) this.ctx.waitUntil(this.shop.say(phone, text, sender === 'ops'));
  }

  /** Handles one customer message. Returns our replies once every TMS write has finished. */
  async receive(id: string, text: string): Promise<Message[] | null> {
    return this.oneAtATime(id, async () => {
      const row = this.first('SELECT * FROM conversations WHERE id = ?', id);
      if (!row) return null;
      const last = this.say(id, 'customer', text);
      const c = JSON.parse(row.state as string) as Conversation;
      // A person is handling this chat, but STOP must always work.
      if (row.controller === 'human' && !readWithRules(text, Date.now()).facts.stop) return [];

      this.sql.exec('UPDATE conversations SET due_at = NULL WHERE id = ?', id);
      const awb = row.awb as string;
      const before = c.status;
      const replies = await respond(c, text, this.toolsFor(id, awb));
      // First stop, then answer: stopping drops every message that still waits, and our answer must not be one of them.
      if (c.status === 'opted_out' && before !== 'opted_out') await this.rememberOptOut(id, awb);
      for (const reply of replies) this.say(id, 'agent', reply);
      this.saveState(id, c);
      if (c.status !== before) this.log(awb, `CONVERSATION_${c.status.toUpperCase()}`);
      this.report(awb, before, c);
      if (c.status === 'needs_ops') this.sql.exec(`UPDATE conversations SET controller = 'human' WHERE id = ?`, id);
      if (c.status === 'open') await this.setDue(id, 'remind');
      return this.messages(id, last);
    });
  }

  /** Tells the open dashboards how this chat goes on. */
  private report(awb: string, before: string, c: Conversation): void {
    const link = `deliveries/${awb}`;
    this.ctx.waitUntil(this.shop.tell(c.status === before ? null
      : c.status === 'needs_ops' ? { title: 'A customer needs a person', detail: `${c.order.brand}: ${c.order.item}`, link, tone: 'warn' }
        : c.status === 'resolved' && !c.outcomes.includes('rto') ? { title: 'The agent saved a delivery', detail: `${c.order.brand}: ${c.order.item}`, link, tone: 'good' } : null));
  }

  // Ops console

  list(filters: Filters) {
    const where: string[] = [];
    const values: string[] = [];
    const add = (sql: string, ...value: string[]) => {
      where.push(sql);
      values.push(...value);
    };
    if (filters.status === 'waiting') add('c.id IS NULL');
    else if (filters.status === 'rescued') add('c.rescued = 1');
    else if (filters.status) add('c.status = ?', filters.status);
    if (filters.reason) add('s.reason = ?', filters.reason);
    if (filters.brand) add('s.brand = ?', filters.brand);
    if (filters.language) add('c.language = ?', filters.language);
    if (filters.q) add('(s.awb LIKE ? OR s.name LIKE ?)', `%${filters.q}%`, `%${filters.q}%`);
    const from = `FROM shipments s LEFT JOIN conversations c ON c.id = s.conversation_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    const total = this.first(`SELECT COUNT(*) AS n ${from}`, ...values)!.n as number;
    const rows = this.sql.exec(
      `SELECT s.awb, s.brand, s.reason, s.name, s.city, s.attempted_at, c.id, c.status, c.language, c.controller, c.rescued, c.updated_at,
         (SELECT text FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message
       ${from} ORDER BY c.updated_at DESC NULLS LAST, s.attempted_at DESC LIMIT ${PAGE_SIZE} OFFSET ?`,
      ...values, ((filters.page ?? 1) - 1) * PAGE_SIZE,
    ).toArray();
    return { rows, total, pageSize: PAGE_SIZE };
  }

  /** The latest chats. */
  chatIds(): string[] {
    return this.sql.exec<{ id: string }>('SELECT id FROM conversations ORDER BY rowid DESC LIMIT 2000').toArray().map(({ id }) => id);
  }

  /** How the given rescue chats are going, by chat id. */
  outcomes(ids: string[]): Record<string, { status: string; rescued: boolean; agreed: Agreed }> {
    return Object.fromEntries(ids.flatMap((id) => {
      const row = this.first('SELECT status, rescued, state FROM conversations WHERE id = ?', id);
      return row ? [[id, { status: row.status as string, rescued: !!row.rescued, agreed: this.agreed(id, JSON.parse(row.state as string) as Conversation) }]] : [];
    }));
  }

  private agreed(id: string, { outcomes }: Conversation): Agreed {
    const saved = (action: Write['action']): Write['body'] | null => {
      const row = this.first(`SELECT body FROM decisions WHERE conversation_id = ? AND action = ? AND status IN ('saved', 'pending') ORDER BY at DESC LIMIT 1`, id, action);
      return row && JSON.parse(row.body as string);
    };
    const [again, address] = [saved('reattempt'), saved('address')];
    return {
      result: outcomes.includes('rto') ? 'return' : outcomes.length ? 'again' : null, day: again?.date ?? null, slot: again?.slot ?? null,
      online: outcomes.includes('prepaid'), address: address && [address.line1, address.landmark, address.city, address.pincode].filter(Boolean).join(', '),
    };
  }

  /** How many chats wait for a person. */
  waiting(): number {
    return this.first(`SELECT COUNT(*) AS n FROM conversations WHERE status = 'needs_ops'`)!.n as number;
  }

  detail(awb: string) {
    const shipment = this.first('SELECT awb, event, conversation_id AS id FROM shipments WHERE awb = ?', awb);
    if (!shipment) return null;
    const id = shipment.id as string | null;
    return {
      event: JSON.parse(shipment.event as string) as NdrEvent,
      conversation: id && this.first('SELECT id, status, language, controller, rescued, started_at, resolved_at, tokens_in, tokens_out FROM conversations WHERE id = ?', id),
      messages: id ? this.messages(id) : [],
      timeline: this.sql.exec('SELECT at, kind, detail FROM events WHERE awb = ? ORDER BY id', awb).toArray(),
      decisions: this.sql.exec('SELECT action, body, status, at FROM decisions WHERE awb = ? ORDER BY at', awb).toArray(),
    };
  }

  /** These figures read thousands of rows, so they are kept until something changes. */
  metrics(): Metrics {
    const kept = this.setting('metrics');
    if (kept) return JSON.parse(kept);
    const fresh = this.count();
    this.setSetting('metrics', JSON.stringify(fresh));
    return fresh;
  }

  private count() {
    const m = this.first(`SELECT COUNT(*) AS contacted, SUM(resolved_at IS NOT NULL) AS resolved, SUM(rescued) AS rescued,
      SUM(status = 'needs_ops') AS needs_ops, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out
      FROM conversations WHERE id IN (SELECT conversation_id FROM shipments) AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = conversations.id)`)!;
    const times = this.sql.exec(`SELECT resolved_at - started_at AS t FROM conversations WHERE resolved_at IS NOT NULL ORDER BY t`).toArray();
    const rescued = Number(m.rescued ?? 0);
    const costInr = (Number(m.tokens_in ?? 0) * USD_PER_TOKEN.input + Number(m.tokens_out ?? 0) * USD_PER_TOKEN.output) * INR_PER_USD;
    const pick = (column: string) =>
      this.sql.exec(`SELECT DISTINCT ${column} AS v FROM shipments ORDER BY v`).toArray().map((row) => row.v as string);
    return {
      shipments: this.first('SELECT COUNT(*) AS n FROM shipments')!.n as number,
      contacted: m.contacted as number,
      resolved: Number(m.resolved ?? 0),
      needsOps: Number(m.needs_ops ?? 0),
      rescued,
      medianMs: times.length ? (times[Math.floor(times.length / 2)].t as number) : null,
      costInr,
      costPerRescue: rescued ? costInr / rescued : null,
      importing: this.setting('import_page') !== null,
      brands: pick('brand'),
      reasons: pick('reason'),
    };
  }

  /** The chats that started since a time, by reason, the most common one first. `saved` also counts older chats that were rescued since then. */
  work(since: number): { reason: string; chats: number; rescued: number; waiting: number; saved: number }[] {
    return this.sql.exec(
      `SELECT s.reason, SUM(c.started_at >= ?1) AS chats, SUM(c.started_at >= ?1 AND c.rescued) AS rescued, SUM(c.started_at >= ?1 AND c.status = 'needs_ops') AS waiting, SUM(c.rescued AND c.resolved_at >= ?1) AS saved
       FROM conversations c JOIN shipments s ON s.conversation_id = c.id
       WHERE (c.started_at >= ?1 OR c.resolved_at >= ?1) AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = c.id) GROUP BY s.reason ORDER BY chats DESC`, since,
    ).toArray().map((row) => ({ reason: row.reason as string, chats: Number(row.chats ?? 0), rescued: Number(row.rescued ?? 0), waiting: Number(row.waiting ?? 0), saved: Number(row.saved ?? 0) }));
  }

  /** A person takes the chat, or hands it back to the agent. */
  async control(id: string, controller: 'human' | 'agent'): Promise<void> {
    await this.oneAtATime(id, async () => {
      const row = this.first('SELECT awb, state, controller FROM conversations WHERE id = ?', id);
      if (!row || row.controller === controller) return;
      this.sql.exec('UPDATE conversations SET controller = ?, due_at = NULL WHERE id = ?', controller, id);
      const c = JSON.parse(row.state as string) as Conversation;
      if (controller === 'agent' && c.status === 'needs_ops') {
        c.status = 'open';
        this.saveState(id, c);
      }
      this.log(row.awb as string, controller === 'human' ? 'OPS_TOOK_OVER' : 'OPS_HANDED_BACK');
    });
  }

  /** Returns false when the customer opted out or nobody has taken over. */
  async sendAsOps(id: string, text: string): Promise<boolean> {
    return this.oneAtATime(id, async () => {
      const row = this.first('SELECT status, controller FROM conversations WHERE id = ?', id);
      if (!row || row.status === 'opted_out' || row.controller !== 'human') return false;
      this.say(id, 'ops', text);
      return true;
    });
  }

  /** Sends the reminder now instead of waiting for the timer. */
  async remindNow(id: string): Promise<boolean> {
    const row = this.first('SELECT due, due_at, controller FROM conversations WHERE id = ?', id);
    if (!row?.due_at) return false;
    await this.runDue(id, true);
    return row.due === 'remind' && row.controller === 'agent';
  }

  /** Contacts the newest shipments that have no chat yet. */
  async contactNext(count: number): Promise<number> {
    const rows = this.sql.exec('SELECT awb FROM shipments WHERE conversation_id IS NULL ORDER BY attempted_at DESC LIMIT ?', count).toArray();
    for (const row of rows) await this.start(row.awb as string);
    return rows.length;
  }

  /** Creates a new failed delivery in the sandbox and starts its chat. */
  async createTest(reason: string, language: string, name: string, order?: Partial<NdrEvent>): Promise<{ id: string; awb: string } | null> {
    let event: NdrEvent;
    let used: boolean;
    let tries = 0;
    // The sandbox gives some parcel numbers a second time. A new order must never land in the chat of an earlier shopper.
    do {
      event = await this.tms().createTestNdr({ reason_code: reason, language, customer_name: name }, crypto.randomUUID());
      used = !!this.first('SELECT conversation_id AS id FROM shipments WHERE awb = ?', event.awb)?.id;
    } while (used && ++tries < 4);
    // The sandbox always invents its own product, so orders from the demo shop keep their own details here.
    event = { ...event, ...order };
    if (!this.saveEvent(event)) {
      this.sql.exec('UPDATE shipments SET conversation_id = NULL, ndr_id = ?, brand = ?, reason = ?, attempted_at = ?, name = ?, city = ?, event = ? WHERE awb = ?',
        event.ndr_id, event.brand, event.reason_code, event.attempted_at, event.customer.name, event.address.city, JSON.stringify(event), event.awb);
    }
    const started = await this.start(event.awb, true);
    return started && { id: started.id, awb: event.awb };
  }

  /** Counts public demo chats, so one visitor cannot use up the TMS limit. */
  allowDemo(visitor = ''): boolean {
    const hour = String(Math.floor(Date.now() / (60 * MINUTE)));
    const [savedHour, count] = (this.setting('demos') ?? '').split(':');
    const used = savedHour === hour ? Number(count) : 0;
    const mine = this.visitors.get(hour + visitor) ?? 0;
    if (used >= DEMOS || mine >= DEMOS / 4) return false;
    this.visitors.set(hour + visitor, mine + 1);
    this.setSetting('demos', `${hour}:${used + 1}`);
    return true;
  }
  private visitors = new Map<string, number>();

  brands(): Record<string, Policy> {
    return JSON.parse(this.setting('brands') ?? '{}');
  }

  saveBrand(brand: string, policy: Policy): void {
    this.setSetting('brands', JSON.stringify({ ...this.brands(), [brand]: policy }));
  }

  /** The TMS webhook can drop events, so it only makes us poll sooner. */
  async pollSoon(): Promise<void> {
    this.setSetting('poll_at', '0');
    await this.wakeAt(Date.now() + 1000);
  }

  // Timers

  async alarm(): Promise<void> {
    try {
      if (this.setting('import_page') !== null) await this.importNextPages();
      else if (this.setting('poll_at') !== null && Number(this.setting('poll_at')) <= Date.now()) await this.poll();
    } catch (error) {
      if (!(error instanceof TmsUnavailable || error instanceof TmsRefused)) throw error;
      console.warn('NDR feed not reachable, trying again later');
      if (this.setting('import_page') === null) this.setSetting('poll_at', String(Date.now() + MINUTE));
    }
    await this.retryPending();
    this.missCalls();
    const due = this.sql.exec('SELECT id FROM conversations WHERE due_at <= ? LIMIT 50', Date.now()).toArray();
    for (const row of due) await this.runDue(row.id as string);
    await this.scheduleNext();
  }

  /** First run: reads the whole feed, a few pages at a time. */
  private async importNextPages(): Promise<void> {
    for (let n = 0; n < 5; n++) {
      const page = await this.tms(true).openNdrs(Number(this.setting('import_page')), PAGE_SIZE);
      for (const event of page.data) this.saveEvent(event);
      if (page.next_page === null) {
        this.sql.exec(`DELETE FROM settings WHERE key = 'import_page'`);
        this.setSetting('poll_at', String(Date.now() + POLL_EVERY));
        return;
      }
      this.setSetting('import_page', String(page.next_page));
    }
  }

  /** New NDRs are added at the end of the feed, so the last two pages are enough. */
  private async poll(): Promise<void> {
    const { total } = await this.tms(true).openNdrs(1, 1);
    const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
    for (let page = Math.max(1, last - 1); page <= last; page++) {
      for (const event of (await this.tms(true).openNdrs(page, PAGE_SIZE)).data) {
        if (this.saveEvent(event)) await this.start(event.awb);
      }
    }
    this.setSetting('poll_at', String(Date.now() + POLL_EVERY));
  }

  /** One reminder, then the ops team. */
  private async runDue(id: string, now = false): Promise<void> {
    await this.oneAtATime(id, async () => {
      const row = this.first('SELECT awb, state, due, due_at, controller FROM conversations WHERE id = ?', id);
      if (!row?.due_at || (!now && (row.due_at as number) > Date.now())) return;
      this.sql.exec('UPDATE conversations SET due_at = NULL WHERE id = ?', id);
      const c = JSON.parse(row.state as string) as Conversation;
      if (row.controller === 'human' || c.status !== 'open') return;
      if (row.due === 'remind') {
        for (const text of reminder(c, Date.now())) this.say(id, 'agent', text);
        this.log(row.awb as string, 'REMINDER_SENT');
        if (c.policy.calls) await this.ring(id);
        await this.setDue(id, 'hand_over');
      } else {
        c.status = 'needs_ops';
        this.saveState(id, c);
        this.log(row.awb as string, 'CONVERSATION_NEEDS_OPS', 'No reply after one reminder');
      }
    });
  }

  private missCalls(): void {
    const missed = this.sql.exec(`SELECT k.conversation_id AS id, s.awb FROM calls k JOIN shipments s ON s.conversation_id = k.conversation_id
      WHERE k.state = 'ringing' AND k.at <= ?`, Date.now() - RING_FOR).toArray();
    for (const { id, awb } of missed) {
      this.log(awb as string, 'CALL_MISSED');
      this.sql.exec('DELETE FROM calls WHERE conversation_id = ?', id);
    }
  }

  /** Sends decisions again that the TMS may not have received. The key stays the same, so nothing is booked twice. */
  private async retryPending(): Promise<void> {
    const pending = this.sql.exec(`SELECT id, conversation_id FROM decisions WHERE status = 'pending' AND at <= ?`, Date.now() - RETRY_EVERY / 2).toArray();
    for (const { id, conversation_id } of pending) {
      await this.oneAtATime(conversation_id as string, async () => {
        const row = this.first(`SELECT * FROM decisions WHERE id = ? AND status = 'pending'`, id as string);
        if (!row) return;
        const write: Write = { id: row.id as string, action: row.action as Write['action'], body: JSON.parse(row.body as string) };
        const result = await this.send(row.awb as string, write);
        const c = JSON.parse(this.first('SELECT state FROM conversations WHERE id = ?', row.conversation_id as string)!.state as string) as Conversation;
        if (result.ok) {
          if (c.status !== 'opted_out') this.say(row.conversation_id as string, 'agent', savedText(c.language, write.action, write.body, result.paymentLink));
          return;
        }
        this.sql.exec('UPDATE decisions SET tries = tries + 1 WHERE id = ?', write.id);
        if (result.pending && (row.tries as number) < MAX_RETRIES) return;
        this.sql.exec(`UPDATE decisions SET status = 'failed' WHERE id = ?`, write.id);
        this.log(row.awb as string, 'TMS_WRITE_FAILED', write.action);
        if (c.status !== 'opted_out') {
          c.status = 'needs_ops';
          this.saveState(row.conversation_id as string, c);
        }
      });
    }
  }

  private async setDue(id: string, step: 'remind' | 'hand_over'): Promise<void> {
    const reminded = this.first(`SELECT due FROM conversations WHERE id = ?`, id)?.due === 'hand_over';
    const soon = Date.now() + Number(this.env.REMINDER_MINUTES) * MINUTE;
    // A customer who was already reminded once is not reminded again.
    const due = reminded ? 'hand_over' : step;
    const at = due === 'remind' ? daytime(soon) : soon;
    this.sql.exec('UPDATE conversations SET due = ?, due_at = ? WHERE id = ?', due, at, id);
    await this.wakeAt(at);
  }

  private async scheduleNext(): Promise<void> {
    const times: number[] = [];
    if (this.setting('import_page') !== null) times.push(Date.now() + 1000);
    if (this.setting('poll_at') !== null) times.push(Number(this.setting('poll_at')));
    if (this.first(`SELECT 1 AS x FROM decisions WHERE status = 'pending'`)) times.push(Date.now() + RETRY_EVERY);
    const due = this.first('SELECT MIN(due_at) AS at FROM conversations')?.at;
    if (due) times.push(due as number);
    const rang = this.first(`SELECT MIN(at) AS at FROM calls WHERE state = 'ringing'`)?.at;
    if (rang) times.push((rang as number) + RING_FOR);
    if (times.length) await this.wakeAt(Math.min(...times));
  }

  private async wakeAt(at: number): Promise<void> {
    const current = await this.ctx.storage.getAlarm();
    if (current === null || at < current) await this.ctx.storage.setAlarm(at);
  }

  // TMS and LLM

  private tms(background = false): TmsClient {
    return new TmsClient(this.env.TMS_BASE_URL, this.setting('tms_key') ?? '', { limiter: this.limiter, background });
  }

  private toolsFor(id: string, awb: string): Tools {
    return {
      now: () => Date.now(),
      llm: this.llm,
      isServiceable: async (pincode) => {
        try {
          return await this.tms().isServiceable(pincode);
        } catch {
          return null;
        }
      },
      save: (action, body) => this.decide(id, awb, action, body),
      onUsage: ({ inputTokens, outputTokens }) => {
        this.sql.exec('UPDATE conversations SET tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?', inputTokens, outputTokens, id);
      },
      onLlmError: (error) => console.warn('LLM failed, using rules:', error instanceof Error ? error.name : 'unknown'),
    };
  }

  private llm: Llm = (system, user) => askModel(this.env, system, user);

  /** Saves a decision before sending it, so a crash can never lose it or send it twice. */
  private async decide(id: string, awb: string, action: Write['action'], body: Write['body']): Promise<WriteResult> {
    // A newer decision replaces an older one that is still waiting.
    this.sql.exec(
      `UPDATE decisions SET status = 'replaced' WHERE conversation_id = ? AND status = 'pending' AND action != 'opt-out'
       AND (action = ? OR action = 'rto' OR ? = 'rto')`, id, action, action);
    const write: Write = { id: crypto.randomUUID(), action, body };
    this.sql.exec(`INSERT INTO decisions (id, conversation_id, awb, action, body, status, at) VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      write.id, id, awb, action, JSON.stringify(body), Date.now());
    const result = await this.send(awb, write);
    if (!result.ok && result.pending) {
      this.log(awb, 'TMS_WRITE_PENDING', action);
      await this.wakeAt(Date.now() + RETRY_EVERY);
    }
    return result;
  }

  private async send(awb: string, write: Write): Promise<WriteResult> {
    try {
      const shipment = await this.tms().write(awb, write);
      this.sql.exec(`UPDATE decisions SET status = 'saved' WHERE id = ?`, write.id);
      this.log(awb, TMS_EVENTS[write.action], Object.values(write.body).join(', '));
      return { ok: true, paymentLink: shipment.payment_link ?? undefined };
    } catch (error) {
      if (error instanceof TmsUnavailable) return { ok: false, pending: true };
      if (!(error instanceof TmsRefused)) throw error;
      this.sql.exec(`UPDATE decisions SET status = 'refused' WHERE id = ?`, write.id);
      this.log(awb, 'TMS_REFUSED', `${write.action}: ${error.code}`);
      return { ok: false, pending: false, code: error.code };
    }
  }

  // Storage helpers

  /** Runs tasks for one chat in order, so two quick messages cannot both book a slot. */
  private oneAtATime<T>(key: string, task: () => Promise<T>): Promise<T> {
    const run = (this.locks.get(key) ?? Promise.resolve()).then(task, task);
    const settled = run.then(() => {}, () => {});
    this.locks.set(key, settled);
    void settled.then(() => {
      if (this.locks.get(key) === settled) this.locks.delete(key);
    });
    return run;
  }

  private first(query: string, ...values: SqlStorageValue[]): Row | null {
    return this.sql.exec(query, ...values).toArray()[0] ?? null;
  }

  private setting(key: string): string | null {
    return (this.first('SELECT value FROM settings WHERE key = ?', key)?.value as string) ?? null;
  }

  private setSetting(key: string, value: string): void {
    this.sql.exec('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
  }

  private savedEvent(awb: string): NdrEvent | null {
    const row = this.first('SELECT event FROM shipments WHERE awb = ?', awb);
    return row && (JSON.parse(row.event as string) as NdrEvent);
  }

  /** Returns true when the shipment is new to us. */
  private saveEvent(event: NdrEvent): boolean {
    if (this.first('SELECT 1 AS x FROM shipments WHERE awb = ?', event.awb)) return false;
    this.sql.exec(
      'INSERT INTO shipments (awb, ndr_id, brand, reason, attempted_at, name, city, event) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      event.awb, event.ndr_id, event.brand, event.reason_code, event.attempted_at, event.customer.name, event.address.city, JSON.stringify(event),
    );
    this.sql.exec('INSERT INTO events (awb, at, kind, detail) VALUES (?, ?, ?, ?)', event.awb, Date.parse(event.attempted_at), 'DELIVERY_FAILED', event.courier_remark);
    this.changed();
    return true;
  }

  private saveState(id: string, c: Conversation): void {
    this.changed();
    const rescued = c.outcomes.some((outcome) => outcome !== 'rto') && !c.outcomes.includes('rto') ? 1 : 0;
    this.sql.exec(
      `UPDATE conversations SET state = ?, status = ?, language = ?, rescued = ?,
       resolved_at = CASE WHEN ? = 'resolved' THEN COALESCE(resolved_at, ?) ELSE resolved_at END WHERE id = ?`,
      JSON.stringify(c), c.status, c.language, rescued, c.status, Date.now(), id,
    );
  }

  private say(id: string, sender: Message['sender'], text: string): number {
    const now = Date.now();
    this.sql.exec('INSERT INTO messages (conversation_id, sender, text, at) VALUES (?, ?, ?, ?)', id, sender, text, now);
    this.sql.exec('UPDATE conversations SET updated_at = ? WHERE id = ?', now, id);
    const phone = sender !== 'customer' && (this.first('SELECT phone FROM phones WHERE conversation_id = ?', id)?.phone as string | undefined);
    if (phone) this.ctx.waitUntil(this.shop.say(phone, text, sender === 'ops'));
    return this.first('SELECT MAX(id) AS id FROM messages WHERE conversation_id = ?', id)!.id as number;
  }

  private messages(id: string, after = 0): Message[] {
    return this.sql.exec('SELECT sender, text, at FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id', id, after)
      .toArray() as unknown as Message[];
  }

  private changed = () => this.sql.exec(`DELETE FROM settings WHERE key = 'metrics'`);

  private log(awb: string, kind: string, detail = ''): void {
    this.changed();
    this.sql.exec('INSERT INTO events (awb, at, kind, detail) VALUES (?, ?, ?, ?)', awb, Date.now(), kind, detail);
  }

  /** One STOP is enough: it also ends the shop's offers on WhatsApp. */
  private async rememberOptOut(id: string, awb: string): Promise<void> {
    const event = this.savedEvent(awb)!;
    this.sql.exec('INSERT OR IGNORE INTO opted_out (customer) VALUES (?)', await customerId(event));
    const linked = this.first('SELECT phone FROM phones WHERE conversation_id = ?', id)?.phone as string | undefined;
    const phones = new Set([event.customer.phone, linked].filter((phone) => phone && /^\+?[\d ()-]{10,}$/.test(phone)) as string[]);
    await Promise.all([...phones].map((phone) => this.shop.stopFor(phone))).catch((problem) => console.error('Could not tell the shop about a STOP', problem));
  }
}

const TMS_EVENTS: Record<Write['action'], string> = {
  reattempt: 'REATTEMPT_SCHEDULED', address: 'ADDRESS_UPDATED', 'payment-mode': 'SWITCHED_TO_PREPAID', rto: 'RTO_CONFIRMED', 'opt-out': 'CUSTOMER_OPTED_OUT',
};


/** Identifies a customer across orders without keeping the phone number in this table. */
const customerId = (event: NdrEvent) => sha256(`${event.customer.phone}:${event.customer.name.toLowerCase()}`);
