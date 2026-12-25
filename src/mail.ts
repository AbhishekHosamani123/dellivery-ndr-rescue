/**
 * Sends email from the merchant's own address: order news, offers that the merchant approved, and reports.
 *
 * Letters wait in the table `mails` and go out one by one, order news first. An offer needs two things:
 * the person asked for offers, and confirmed the address with the button in our first letter.
 */

import type { Details } from './contacts.ts';
import { daysStart } from './dates.ts';
import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import { CONFIRM, drawLetter, orderNote, WHY, type Coupon, type Sender } from './letters.ts';
import { freeFrom, MAIL_KINDS, maskAddress, NEWS_A_DAY, oneLine, passwordHelp, shopPath, TROUBLE, type Account, type MailKind, type MailRow, type MailState, type Trouble } from './mailbox.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';
import { lock, readTicket, ticketFor, unlock, type TicketUse } from './seal.ts';
import { deliver, MailError, writeMessage } from './smtp.ts';
import { Tracking } from './tracking.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS mails (id INTEGER PRIMARY KEY, at INTEGER, kind TEXT, who TEXT, campaign INTEGER, address TEXT, subject TEXT, letter TEXT, link TEXT, state TEXT, tries INTEGER DEFAULT 0, due INTEGER, sent_at INTEGER, opened_at INTEGER, problem TEXT);
CREATE INDEX IF NOT EXISTS mails_state ON mails (state, due);
CREATE INDEX IF NOT EXISTS mails_sent ON mails (sent_at);
CREATE TABLE IF NOT EXISTS mail_stops (mark TEXT PRIMARY KEY, at INTEGER);
`;

const MINUTE = 60_000;
const TRIES = 3;
/** Between two letters, because mail servers do not like a flood. */
const PAUSE = 5000;
/** After the server had a problem, and after it refused the password. */
const REST = 10 * MINUTE;
const LONG_REST = 60 * MINUTE;
/** After this, news about an order is old. */
const NEWS_IS_OLD = 12 * 60 * MINUTE;
/** Trying again does not help with these. */
const FINAL: Trouble[] = ['address', 'refused', 'unsure'];

const PAGE_SIZE = 20;
/** Lists for the dashboard. This text goes into SQL, so it never comes from a request. */
const LISTS: Record<string, string> = { all: 'TRUE', news: `kind = 'news'`, offer: `kind = 'offer'`, waiting: `state IN ('queued', 'sending')`, failed: `state = 'failed'` };
const WANT_OFFERS = `FROM contacts c WHERE offers = 1 AND email IS NOT NULL AND who NOT LIKE 'sample-%'`;
/** For example because no address was connected when they ticked the box. */
const NOT_ASKED = `confirmed IS NULL AND NOT EXISTS (SELECT 1 FROM mails m WHERE m.kind = 'confirm' AND m.address = c.email AND m.state <> 'skipped')`;

export interface Letter {
  to: string;
  /** The shopper it is for, or null for the merchant's own mail. */
  who: string | null;
  /** `news` is about the person's own order. `offer` needs their agreement and a confirmed address. */
  kind: MailKind;
  subject: string;
  /** Stands above the text. Without it, the subject does. */
  title?: string;
  /** Plain words. The mail engine adds the shop's design, the product picture and the links. */
  text: string;
  /** A product to show with its photo. */
  product?: string;
  button?: { label: string; url: string };
  campaign?: number;
  /** Shown in a box. An offer of a campaign gets the code of the campaign. */
  coupon?: Coupon;
  /** The order that the news is about, and how far it is. The letter then shows what is in it. */
  order?: { id: string; step: OrderStatus };
}

/** The merchant's account as it is stored. `locked` is the password, which only this server can read. */
interface Box extends Omit<Account, 'password'> { locked: string; site: string }

const testLetter = (to: string): Letter => ({ to, who: null, kind: 'test', subject: 'Your shop can send email now', text: 'This is a test from your dashboard, sent from your own address.\n\nFrom now on, your customers get news about their orders. People who asked for offers get the offers that you approve.', button: { label: 'Open the dashboard', url: '/console#/email' } });
const day = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

export class Mail extends Tracking {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    this.sql.exec(`UPDATE mails SET state = 'failed', problem = ?, letter = NULL WHERE state = 'sending'`, TROUBLE.unsure); // The server stopped in the middle.
    this.jobs.push({ next: () => this.nextMail(), run: (now) => this.sendNextMail(now) });
  }

  // The merchant's account

  private mailBox = () => JSON.parse(this.get('mail') ?? 'null') as Box | null;

  /** Whether the merchant has connected an email address. */
  mailReady(): boolean {
    return !!this.mailBox();
  }

  /** The merchant's own address, or null while none is connected. */
  mailAddress(): string | null {
    return this.mailBox()?.address ?? null;
  }

  /** Sends one test to the merchant's own address, and saves the account only when that worked. */
  async linkMail({ password, ...open }: Account, site: string): Promise<Trouble | null> {
    const trouble = await this.sendTest({ ...open, password, site });
    if (trouble) return trouble;
    const box: Box = { ...open, site, locked: await lock(this.env.SESSION_SECRET, password) };
    this.set('mail', JSON.stringify(box));
    await this.wake();
    return null;
  }

  /** Letters that waited for the mail server go out again after a test that worked. */
  async testMail(): Promise<Trouble | null> {
    const box = this.mailBox()!;
    const trouble = await this.sendTest({ ...box, password: await this.mailPassword(box) });
    if (!trouble) await this.wake();
    return trouble;
  }

  private async sendTest(account: Account & { site: string }): Promise<Trouble | null> {
    const letter = testLetter(account.address);
    const trouble = await this.handMail(letter, account);
    if (trouble) return trouble;
    this.sql.exec(`INSERT INTO mails (at, kind, address, subject, state, sent_at) VALUES (?, 'test', ?, ?, 'sent', ?)`, Date.now(), letter.to, letter.subject, Date.now());
    this.restMail(0, '');
    return null;
  }

  renameMail(name: string): void {
    this.set('mail', JSON.stringify({ ...this.mailBox(), name }));
  }

  unlinkMail(): void {
    this.sql.exec(`DELETE FROM settings WHERE key IN ('mail', 'mail_rest', 'mail_trouble')`);
    this.sql.exec(`UPDATE mails SET state = 'skipped', problem = 'You disconnected your address.', letter = NULL WHERE state = 'queued'`);
  }

  /** Empty when SESSION_SECRET has changed. The mail server then refuses it, and the dashboard asks for it again. */
  private mailPassword = async (box: Box) => (await unlock(this.env.SESSION_SECRET, box.locked)) ?? '';

  // The queue

  /** Puts a letter in the queue. It is sent later, one by one. Does nothing while no address is connected. */
  queueMail(letter: Letter): void {
    if (!this.mailReady() || letter.who?.startsWith('sample-')) return;
    const now = Date.now();
    this.sql.exec(`INSERT INTO mails (at, kind, who, campaign, address, subject, letter, link, state, due) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
      now, letter.kind, letter.who, letter.campaign ?? null, letter.to, oneLine(letter.subject).slice(0, 150), JSON.stringify(letter), letter.button ? shopPath(letter.button.url) : null, now);
    this.ctx.waitUntil(this.wake());
  }

  private mailsToday(now: number): { all: number; news: number } {
    const { n, news } = this.rows(`SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE kind = 'news') AS news FROM mails WHERE sent_at >= ?`, daysStart(1, now))[0];
    return { all: n as number, news: news as number };
  }

  private nextMail(): number | null {
    if (!this.mailReady()) return null;
    const now = Date.now();
    const sent = this.mailsToday(now);
    const times = this.rows(`SELECT kind, MIN(due) AS due FROM mails WHERE state = 'queued' GROUP BY kind`).map(({ kind, due }) => Math.max(due as number, freeFrom(now, kind as MailKind, sent)));
    return times.length ? Math.max(Math.min(...times), Number(this.get('mail_rest') ?? 0)) : null;
  }

  /** `trouble` is shown in the dashboard until a letter goes through. */
  private restMail(time: number, trouble: Trouble | ''): void {
    this.set('mail_rest', String(Date.now() + time));
    this.set('mail_trouble', trouble);
  }

  private async sendNextMail(now: number): Promise<void> {
    const box = this.mailBox()!;
    const sent = this.mailsToday(now);
    const kinds = MAIL_KINDS.filter((kind) => freeFrom(now, kind, sent) <= now);
    const [row] = this.rows(`SELECT * FROM mails WHERE state = 'queued' AND due <= ? AND kind IN (${kinds.map(() => '?').join()}) ORDER BY kind = 'offer', due, id LIMIT 1`, now, ...kinds);
    if (!row) return;
    const id = row.id as number;
    const letter = JSON.parse(row.letter as string) as Letter;
    const [reason, password] = await Promise.all([this.unwantedMail(letter, row.at as number), this.mailPassword(box)]);
    if (reason) return this.finishMail(id, 'skipped', reason);
    // The merchant may have disconnected the address in the meantime.
    if (!this.rows(`UPDATE mails SET state = 'sending', tries = tries + 1 WHERE id = ? AND state = 'queued' RETURNING id`, id).length) return;
    const trouble = await this.handMail(letter, { ...box, password }, id);
    if (!trouble) {
      this.finishMail(id, 'sent');
      this.restMail(PAUSE, '');
    } else if (trouble === 'password') {
      this.sql.exec(`UPDATE mails SET state = 'queued', tries = tries - 1 WHERE id = ?`, id);
      this.restMail(LONG_REST, trouble);
    } else if (FINAL.includes(trouble)) {
      this.finishMail(id, 'failed', TROUBLE[trouble]);
      this.restMail(PAUSE, '');
    } else {
      if (row.tries === TRIES - 1) this.finishMail(id, 'failed', TROUBLE[trouble]);
      else this.sql.exec(`UPDATE mails SET state = 'queued', due = ? WHERE id = ?`, Date.now() + REST, id);
      this.restMail(REST, trouble);
    }
  }

  /** The words of a letter can be personal, so they are not kept after its end. */
  private finishMail(id: number, state: 'sent' | 'failed' | 'skipped', problem: string | null = null): void {
    this.sql.exec('UPDATE mails SET state = ?, problem = ?, sent_at = ?, letter = NULL WHERE id = ?', state, problem, state === 'sent' ? Date.now() : null, id);
  }

  /** Things change while a letter waits. Returns why it must not go out any more, or null. */
  private async unwantedMail({ kind, to, who, campaign }: Letter, queued: number): Promise<string | null> {
    if (kind === 'news') {
      if (Date.now() - queued > NEWS_IS_OLD) return 'The news was too old.';
      const today = this.rows(`SELECT COUNT(*) AS n FROM mails WHERE kind = 'news' AND address = ? AND sent_at >= ?`, to, daysStart(1))[0].n as number;
      return today < NEWS_A_DAY ? null : `This address got ${NEWS_A_DAY} letters about orders today.`;
    }
    if (kind !== 'offer' && kind !== 'confirm') return null;
    if (await this.hasStopped(to)) return 'They stopped our offers.';
    const contact = this.contact(who ?? '');
    if (contact?.email !== to || !contact.offers) return 'They want no offers.';
    if (kind === 'confirm') return contact.confirmed ? 'The address is confirmed already.' : null;
    if (!contact.confirmed) return 'The address is not confirmed.';
    if (campaign && this.campaignIsOver(campaign)) return 'The campaign is over.';
    if (campaign && this.rows('SELECT 1 FROM coupon_uses u JOIN campaigns c ON c.code = u.code WHERE c.id = ? AND u.who = ?', campaign, who).length) return 'They have used the offer.';
    return null;
  }

  private campaignIsOver = (campaign: number) => this.rows(`SELECT 1 FROM campaigns WHERE id = ? AND (status IN ('stopped', 'ended') OR ends < ?)`, campaign, Date.now()).length > 0;

  /** Hands a letter to the merchant's mail server. Returns what went wrong, or null. */
  private async handMail(letter: Letter, account: Account & { site: string }, id?: number): Promise<Trouble | null> {
    const { connect } = await import('cloudflare:sockets'); // Exists only on Cloudflare, so tests of other parts do not need it.
    const content = await this.writeMail(letter, account, id);
    await this.ctx.storage.sync(); // The mark "sending" must be on the disk before the letter leaves.
    try {
      await deliver(connect, account, letter.to, writeMessage({ from: account, to: letter.to, subject: letter.subject, ...content, at: Date.now(), id: crypto.randomUUID() }));
      return null;
    } catch (error) {
      return error instanceof MailError ? error.kind : 'server';
    }
  }

  // What is in a letter

  /** `id` is the letter's number in the queue. A preview and a test have none, so their links are not signed or counted. */
  private async writeMail(letter: Letter, sender: Sender, id?: number): Promise<{ html: string; text: string; stop?: string }> {
    const { kind, who, order, campaign, button } = letter;
    const signed = async (use: TicketUse) => (id ? `${sender.site}/mail/${use}/${await ticketFor(this.env.SESSION_SECRET, use, id)}` : `${sender.site}/`);
    const url = button && (kind === 'confirm' ? await signed('confirm') : who && id ? await signed('open') : `${sender.site}${shopPath(button.url)}`);
    const stop = kind === 'offer' ? await signed('stop') : undefined;
    const [run] = campaign ? this.rows('SELECT code, percent, ends FROM campaigns WHERE id = ?', campaign) : [];
    return {
      ...drawLetter(sender, {
        title: letter.title ?? letter.subject, text: letter.text, why: WHY[kind], stop,
        product: this.products().find((product) => product.id === letter.product),
        coupon: letter.coupon ?? (run && { code: run.code as string, percent: run.percent as number, until: day(run.ends as number) }),
        order: (order && this.order(order.id)) ?? undefined, step: order?.step,
        button: button && { label: button.label, url: url! },
      }),
      stop,
    };
  }

  /** The finished page of a letter, to look at before anything is sent. */
  async letterHtml(letter: Letter): Promise<string> {
    return (await this.writeMail(letter, this.mailBox() ?? { name: 'Shopi', address: 'your own address', site: this.get('site') ?? '' })).html;
  }

  // Order news

  protected override placed(order: ShopOrder): void {
    super.placed(order);
    this.orderMail(order);
  }

  protected override moved(order: ShopOrder): void {
    super.moved(order);
    if (order.status !== 'failed') this.orderMail(order);
  }

  /** A failed delivery is told only now, because the letter leads to the chat about it. */
  override endFailure(id: string, made: { id: string; awb: string } | null): ShopOrder {
    const order = super.endFailure(id, made);
    if (made) this.orderMail(order);
    return order;
  }

  private orderMail(order: ShopOrder): void {
    const note = orderNote(order, order.status);
    if (!note || order.sample || !order.to?.email) return;
    const { button: { label, path }, ...words } = note;
    this.queueMail({ to: order.to.email, who: order.customer ?? order.id, kind: 'news', ...words, button: { label, url: path }, order: { id: order.id, step: order.status } });
  }

  // Who agreed to offers

  /** An address that was confirmed once stays confirmed, also when its owner comes back with another browser. */
  override saveContact(who: string, details: Details): void {
    super.saveContact(who, details);
    this.sql.exec('UPDATE contacts SET confirmed = (SELECT MAX(confirmed) FROM contacts WHERE email = ?) WHERE who = ?', details.email, who);
    this.askToConfirm(who);
  }

  /** Asks people who want offers whether the address is theirs, one time for each address. Returns how many were asked. */
  askToConfirm(who?: string): number {
    if (!this.mailReady()) return 0;
    const people = this.rows(`SELECT email, MAX(who) AS who ${WANT_OFFERS} AND ${NOT_ASKED} AND who = COALESCE(?, who) GROUP BY email`, who ?? null);
    for (const one of people) this.queueMail({ to: one.email as string, who: one.who as string, kind: 'confirm', subject: CONFIRM.subject, text: CONFIRM.text, button: { label: CONFIRM.label, url: '/' } });
    return people.length;
  }

  /** Their letters stay in the counts, but nobody can see any more whose they were. */
  override forgetContact(who: string): void {
    super.forgetContact(who);
    this.sql.exec(`UPDATE mails SET state = 'skipped', problem = 'They deleted their details.' WHERE who = ? AND state = 'queued'`, who);
    this.sql.exec('UPDATE mails SET who = NULL, address = NULL, letter = NULL WHERE who = ?', who);
  }

  /** Only a fingerprint of the address is kept, so it works for good, even after someone deleted their details. */
  private hasStopped = async (address: string) => this.rows('SELECT 1 FROM mail_stops WHERE mark = ?', await sha256(address)).length > 0;

  /** For the pages behind the links in a letter. `on` says whether offers go to this address. Null when we did not make the link, or do not have the address any more. */
  async mailChoice(use: 'confirm' | 'stop', ticket: string): Promise<{ address: string; on: boolean } | null> {
    const address = await this.addressOf(use, ticket);
    if (!address) return null;
    const [{ agreed }] = this.rows('SELECT MAX(offers = 1 AND confirmed IS NOT NULL) AS agreed FROM contacts WHERE email = ?', address);
    return agreed === null ? null : { address: maskAddress(address), on: !!agreed && !(await this.hasStopped(address)) };
  }

  /** The person pressed the button on that page. */
  async chooseOffers(use: 'confirm' | 'stop', ticket: string, on: boolean): Promise<void> {
    const address = await this.addressOf(use, ticket);
    if (!address) return;
    const mark = await sha256(address);
    if (on) {
      this.sql.exec('DELETE FROM mail_stops WHERE mark = ?', mark);
      this.sql.exec('UPDATE contacts SET offers = 1, confirmed = COALESCE(confirmed, ?) WHERE email = ?', Date.now(), address);
    } else {
      this.sql.exec('INSERT OR IGNORE INTO mail_stops VALUES (?, ?)', mark, Date.now());
      this.sql.exec('UPDATE contacts SET offers = 0 WHERE email = ?', address);
    }
  }

  private async addressOf(use: 'confirm' | 'stop', ticket: string): Promise<string | null> {
    const id = await readTicket(this.env.SESSION_SECRET, use, ticket);
    return ((id && this.rows('SELECT address FROM mails WHERE id = ?', id)[0]?.address) || null) as string | null;
  }

  /** Where the link in a letter leads. `seen` notes that a person opened it. */
  async openMail(ticket: string, seen: boolean): Promise<string> {
    const id = await readTicket(this.env.SESSION_SECRET, 'open', ticket);
    if (id && seen) this.sql.exec('UPDATE mails SET opened_at = COALESCE(opened_at, ?) WHERE id = ?', Date.now(), id);
    return ((id && this.rows('SELECT link FROM mails WHERE id = ?', id)[0]?.link) || '/') as string;
  }

  // For the dashboard

  mailState(): MailState {
    const box = this.mailBox();
    const trouble = this.get('mail_trouble') as Trouble | '' | null;
    const count = (query: string, ...values: SqlStorageValue[]) => this.rows(query, ...values)[0].n as number;
    const people = (which: string) => count(`SELECT COUNT(DISTINCT email) AS n ${WANT_OFFERS} AND ${which}`);
    return {
      box: box && { address: box.address, name: box.name, host: box.host, port: box.port },
      trouble: (box && trouble && (trouble === 'password' ? passwordHelp(box.host) : TROUBLE[trouble])) || null,
      today: this.mailsToday(Date.now()).all,
      waiting: count(`SELECT COUNT(*) AS n FROM mails WHERE ${LISTS.waiting}`),
      failed: count(`SELECT COUNT(*) AS n FROM mails WHERE ${LISTS.failed} AND at >= ?`, daysStart(7)),
      agreed: people('confirmed IS NOT NULL'),
      unconfirmed: people('confirmed IS NULL'),
      unasked: people(NOT_ASKED),
      next: this.nextMail(),
    };
  }

  /** `list` is one of LISTS. */
  mails(list: string, page: number): { rows: MailRow[]; total: number; pageSize: number } {
    const where = LISTS[Object.hasOwn(LISTS, list) ? list : 'all'];
    const rows = this.rows(`SELECT *, (SELECT name FROM contacts c WHERE c.who = m.who) AS name FROM mails m WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, PAGE_SIZE, (page - 1) * PAGE_SIZE);
    return {
      total: this.rows(`SELECT COUNT(*) AS n FROM mails WHERE ${where}`)[0].n as number,
      pageSize: PAGE_SIZE,
      rows: rows.map((row) => ({
        id: row.id as number, kind: row.kind as MailKind, subject: row.subject as string, name: row.name as string | null, to: row.address ? maskAddress(row.address as string) : null,
        state: row.state as MailRow['state'], problem: row.problem as string | null, at: (row.sent_at ?? row.at) as number, opened: !!row.opened_at,
      })),
    };
  }

  /** What became of the letters of a campaign. `clicked` counts people who opened its link. */
  mailResults(campaign: number): { queued: number; sent: number; failed: number; clicked: number; skipped: number } {
    const count = (where: string) => this.rows(`SELECT COUNT(*) AS n FROM mails WHERE campaign = ? AND ${where}`, campaign)[0].n as number;
    const waiting = count(LISTS.waiting);
    const over = this.campaignIsOver(campaign); // Then the letters that still wait are not sent.
    return { queued: over ? 0 : waiting, sent: count(`state = 'sent'`), failed: count(`state = 'failed'`), clicked: count('opened_at IS NOT NULL'), skipped: count(`state = 'skipped'`) + (over ? waiting : 0) };
  }
}
