/**
 * Who the customers are: what they do in the shop, how an offer can reach them, and their contact details.
 * marketing.ts adds the offers.
 */

import { sizesOf, type CartLine, type Product } from './catalogue.ts';
import { sampleDetails, type Contact } from './contacts.ts';
import { istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { DAY, GROUPS, LEFT_AFTER, people, type Group, type Person } from './growth.ts';
import { sha256 } from './hash.ts';
import { Mail } from './mail.ts';
import { intent, stepsOf, type Channel, type Step } from './offers.ts';
import { sampleVisits } from './samples.ts';
import type { Row } from './shop.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS carts (who TEXT PRIMARY KEY, lines TEXT, at INTEGER, checkout INTEGER, sample INTEGER, name TEXT, city TEXT);
CREATE TABLE IF NOT EXISTS views (who TEXT, product TEXT, times INTEGER, at INTEGER, sample INTEGER, name TEXT, city TEXT, PRIMARY KEY (who, product));
CREATE TABLE IF NOT EXISTS subscribers (phone TEXT PRIMARY KEY, who TEXT, name TEXT, order_id TEXT, at INTEGER, out INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS contacts_phone ON contacts (phone);
CREATE TABLE IF NOT EXISTS joins (code TEXT PRIMARY KEY, who TEXT UNIQUE, at INTEGER);
`;

const PAGE_SIZE = 20;
/** An offer in the shop only makes sense for people who still come. */
const STILL_COMES = 30 * DAY;
const isBrowser = (id: string) => /^[0-9a-f-]{36}$/.test(id);

const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const randomLetters = (count: number) => [...crypto.getRandomValues(new Uint8Array(count))].map((byte) => LETTERS[byte % 32]).join('');

const CART_LINES = 20;
const MOST_OF_ONE = 10;
/** What we keep of a cart that a browser sends. A line with a product, size or quantity that cannot be is dropped. */
const goodLines = (lines: CartLine[], products: Product[]): CartLine[] => lines.slice(0, CART_LINES).flatMap((line) => {
  const product = products.find(({ id }) => id === line?.id);
  if (!product || !Number.isInteger(line.qty) || line.qty < 1 || line.qty > MOST_OF_ONE || (line.size !== undefined && !sizesOf(product).includes(line.size))) return [];
  return [{ id: product.id, qty: line.qty, size: line.size }];
});
const LONGEST_SEARCH = 100;

export interface Visit { lines?: CartLine[]; checkout?: boolean; product?: string; /** The words of a search, and how many products it found. */ search?: string; found?: number; /** They opened the shop. */ opened?: boolean }
interface Search { group?: string; q?: string; page?: number }

export class Customers extends Mail {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  /** Remembers the cart or a product view of one browser. No name or contact is known here. Returns false after too many requests. */
  visit(who: string, visit: Visit, visitor?: string): boolean {
    if (!this.allow('visit', visitor)) return false;
    const now = Date.now();
    if (visit.opened) this.track(who, 'visit');
    if (visit.search && visit.search.length <= LONGEST_SEARCH) this.track(who, 'search', { text: visit.search, found: visit.found });
    const products = this.products();
    if (visit.product && products.some(({ id }) => id === visit.product)) {
      this.track(who, 'view', { product: visit.product });
      this.sql.exec(`INSERT INTO views VALUES (?, ?, 1, ?, 0, 'Demo Customer', 'Mumbai') ON CONFLICT DO UPDATE SET times = times + 1, at = excluded.at`, who, visit.product, now);
    }
    if (!visit.lines) return true;
    const lines = goodLines(visit.lines, products);
    if (visit.checkout) this.track(who, 'checkout');
    else {
      const before = JSON.parse((this.rows('SELECT lines FROM carts WHERE who = ?', who)[0]?.lines as string | undefined) ?? '[]') as CartLine[];
      for (const { id, qty, size } of lines) if (qty > (before.find((line) => line.id === id && line.size === size)?.qty ?? 0)) this.track(who, 'cart', { product: id });
    }
    if (lines.length) this.sql.exec(`INSERT OR REPLACE INTO carts VALUES (?, ?, ?, ?, 0, 'Demo Customer', 'Mumbai')`, who, JSON.stringify(lines), now, visit.checkout ? 1 : 0);
    else this.sql.exec('DELETE FROM carts WHERE who = ?', who);
    return true;
  }

  /** Someone who never told us their name gets a short one from their key, so the merchant can tell them apart. */
  protected everyone(): Person[] {
    const now = Date.now();
    const orders = this.ordersSince(0);
    const samples = this.samplesOn() ? 1 : 0;
    this.addSampleVisits();
    const facts = (row: Row) => ({ who: row.who as string, name: row.name as string, city: row.city as string, sample: !!row.sample });
    const contacts = new Map(this.contacts().map((contact) => [contact.who, contact]));
    return people(
      orders,
      this.rows('SELECT * FROM carts WHERE sample <= ?', samples).map((row) => ({ ...facts(row), lines: JSON.parse(row.lines as string) as CartLine[], at: row.at as number, checkout: !!row.checkout })),
      this.rows('SELECT * FROM views WHERE sample <= ? AND times >= 2 AND at > ? ORDER BY at DESC', samples, now - 14 * DAY).map((row) => ({ ...facts(row), product: row.product as string, times: row.times as number, at: row.at as number })),
      now,
      new Set(this.events(1).filter(({ at, sample }) => !sample && at > now - LEFT_AFTER).map(({ who }) => who)),
    ).map((person) => {
      const { name, city } = contacts.get(person.id) ?? (person.name === 'Demo Customer' ? { name: `Shopper ${this.keyOf(person.id).slice(0, 4).toUpperCase()}`, city: '' } : person);
      return { ...person, name, city };
    });
  }

  /**
   * What the dashboard knows a person by: the start of the hash of their browser number. The number itself opens
   * their own details in the shop, so it never leaves the server.
   */
  private keys = new Map<string, string>();
  protected keyOf = (who: string) => this.keys.get(who) ?? '';
  protected async makeKeys(whos: string[]): Promise<void> {
    await Promise.all(whos.filter((who) => !this.keys.has(who)).map(async (who) => { this.keys.set(who, (await sha256(who)).slice(0, 12)); }));
  }
  /** Everyone, with a key and a name for each. */
  protected async withKeys(): Promise<Person[]> {
    const everyone = this.everyone();
    if (everyone.every(({ id }) => this.keys.has(id))) return everyone;
    await this.makeKeys(everyone.map(({ id }) => id));
    return this.everyone();
  }

  private addSampleVisits(): void {
    const today = istDate(Date.now());
    if (this.get('visits_made') === today) return;
    this.sql.exec('DELETE FROM carts WHERE sample = 1');
    this.sql.exec('DELETE FROM views WHERE sample = 1');
    for (const { who, name, city, kind, lines, at } of sampleVisits(today, Date.now())) {
      if (kind === 'view') this.sql.exec('INSERT OR REPLACE INTO views VALUES (?, ?, 3, ?, 1, ?, ?)', who, lines[0].id, at, name, city);
      else this.sql.exec('INSERT OR REPLACE INTO carts VALUES (?, ?, ?, ?, 1, ?, ?)', who, JSON.stringify(lines), at, kind === 'checkout' ? 1 : 0, name, city);
    }
    this.set('visits_made', today);
  }

  /** What everyone did in the last 90 days, oldest first. */
  protected steps(): Map<string, Step[]> {
    const all = new Map<string, Step[]>();
    for (const { who, at, kind, product } of this.events(90)) {
      if (!all.has(who)) all.set(who, []);
      all.get(who)!.push({ at, kind, product });
    }
    return all;
  }

  // How an offer can reach them

  /** A STOP counts for everyone with this number in their details, also when the number never wrote to us before. */
  protected saidStop = () => new Set(this.rows('SELECT who FROM subscribers WHERE out = 1 UNION SELECT c.who FROM subscribers s JOIN contacts c ON c.phone = s.phone WHERE s.out = 1').map(({ who }) => who as string));
  /** People who can get WhatsApp messages, with their number. */
  protected subscribers = () => new Map(this.rows('SELECT * FROM subscribers WHERE out = 0').map((row) => [row.who as string, row.phone as string]));

  setShopPhone(phone: string): void {
    if (this.get('shop_phone') !== phone) this.set('shop_phone', phone);
  }
  shopPhone(): string | null {
    return this.get('shop_phone') || null;
  }

  /** Offers by email need their agreement, and an address that they confirmed. */
  protected mailFor(who: string): string | null {
    const contact = this.contact(who);
    return contact?.offers && contact.confirmed ? contact.email : null;
  }

  /** Gives a function that says how an offer reaches a person. A STOP on WhatsApp counts for every channel. */
  protected waysTo(): (person: Person, steps: Step[]) => { channels: Channel[]; out: boolean } {
    const now = Date.now();
    const phones = this.shopPhone() ? this.subscribers() : new Map<string, string>();
    const mails = new Set(this.mailReady() ? this.contacts().filter(({ offers, confirmed, email }) => offers && confirmed && email).map(({ who }) => who) : []);
    const stopped = this.saidStop();
    return ({ id, sample, last, cart, looked }, steps) => {
      const active = Math.max(last, cart?.at ?? 0, looked?.at ?? 0, steps.at(-1)?.at ?? 0);
      const channels: Channel[] = [];
      if (sample || (isBrowser(id) && now - active < STILL_COMES)) channels.push('shop');
      if (phones.has(id)) channels.push('whatsapp');
      if (mails.has(id)) channels.push('email');
      return { channels, out: stopped.has(id) };
    };
  }

  /** A shopper sends this code on WhatsApp, so we know which browser is theirs. Null after too many requests. */
  joinCode(who: string): string | null {
    const known = this.rows('SELECT code FROM joins WHERE who = ?', who)[0]?.code as string | undefined;
    if (known || !this.allow('visit')) return known ?? null;
    const code = `JOIN-${randomLetters(6)}`;
    this.sql.exec('INSERT INTO joins VALUES (?, ?, ?)', code, who, Date.now());
    return code;
  }

  // Lists for the merchant

  /** `sort` is spent, last, orders or intent. */
  async customers({ group, q = '', page = 1, sort = 'spent', up = false }: Search & { sort?: string; up?: boolean }) {
    const now = Date.now();
    const everyone = await this.withKeys();
    const steps = this.steps();
    const reach = this.waysTo();
    const wanted = q.trim().toLowerCase();
    const rows = everyone.filter((person) => (!group || person.group === group) && `${person.name} ${person.city}`.toLowerCase().includes(wanted)).map((person) => {
      const mine = stepsOf(person, steps.get(person.id) ?? []);
      const { channels, out } = reach(person, mine);
      const { id, name, city, sample, orders, spent, last } = person;
      return { id: this.keyOf(id), name, city, sample, orders, spent, last, group: person.group, intent: intent(person, mine, now).score, channels, out, whatsapp: channels.includes('whatsapp') };
    });
    const by = (['last', 'orders', 'intent'] as const).find((key) => key === sort) ?? 'spent';
    rows.sort((a, b) => (up ? a[by] - b[by] : b[by] - a[by]) || b.last - a.last);
    return {
      total: rows.length, pageSize: PAGE_SIZE, everyone: everyone.length, samples: everyone.some(({ sample }) => sample),
      groups: Object.fromEntries((Object.keys(GROUPS) as Group[]).map((one) => [one, everyone.filter((person) => person.group === one).length])),
      rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    };
  }

  /** Phone numbers, email and home addresses. Only the owner and managers may read them. `whatsapp` says that they wrote to the shop first. Made-up customers have made-up details. */
  async contactList({ group, q = '', page = 1, all = false }: Search & { all?: boolean }) {
    const wanted = q.trim().toLowerCase();
    const contacts = new Map(this.contacts().map((contact) => [contact.who, contact]));
    const phones = this.subscribers();
    const stopped = this.saidStop();
    const rows = (await this.withKeys()).flatMap((person) => {
      const { id, name, city, sample, orders, last } = person;
      const details: Omit<Contact, 'who' | 'at'> | undefined = sample ? { ...sampleDetails(name, city, id), confirmed: null } : contacts.get(id);
      if (!details || (group && person.group !== group)) return [];
      const { email, phone, address, pincode, offers, confirmed } = details;
      return `${name} ${city} ${email} ${phone} ${pincode}`.toLowerCase().includes(wanted) ? [{ id: this.keyOf(id), name, email, phone, address, city, pincode, offers: offers && !stopped.has(id), confirmed, whatsapp: phones.has(id), sample, orders, last, group: person.group }] : [];
    }).sort((a, b) => Number(a.sample) - Number(b.sample) || a.name.localeCompare(b.name));
    return { total: rows.length, pageSize: PAGE_SIZE, rows: all ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
  }

  /** `id` is a key, or the browser number of an order. */
  async contactOf(id: string) {
    await this.makeKeys([id]);
    const { rows } = await this.contactList({ all: true });
    return rows.find((one) => one.id === id || one.id === this.keyOf(id)) ?? null;
  }
}
