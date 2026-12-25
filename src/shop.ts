/**
 * The shop's products, stock and orders. marketing.ts adds customers and campaigns, and team.ts the people who work here.
 *
 * It also makes sample orders, so the dashboard has something to show. They are
 * marked as samples everywhere and can be switched off.
 */

import { DurableObject } from 'cloudflare:workers';
import { priceCart, PRODUCTS, productById, setProducts, type CartLine, type Product } from './catalogue.ts';
import type { Contact, Details } from './contacts.ts';
import { istDate, type Span } from './dates.ts';
import type { Env } from './desk.ts';
import { couponOff } from './growth.ts';
import type { News } from './news.ts';
import { lineName, NEXT, type OrderStatus, type ShopOrder } from './orders.ts';
import { sampleDay } from './samples.ts';

const BACK_IN_STOCK: OrderStatus[] = ['returned', 'cancelled'];
const NOT_A_SALE = BACK_IN_STOCK;

export const DAY = 86_400_000;
const HISTORY_DAYS = 1130;
const PAGE_SIZE = 20;
export const LOW_STOCK = 5;
/** Per hour, for the whole shop. One visitor gets at most a quarter of it. */
const LIMITS = { order: 60, search: 200, advice: 100, visit: 3000, coupon: 300, ask: 100 };
const MOST_PIECES = 20;
/** Change this when the samples change, so that old ones are made again. */
const SAMPLES = '6';
/** What we assume a product costs to buy, until the merchant types the real cost. */
export const COST_SHARE = 0.55;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, price INTEGER, was INTEGER, stock INTEGER, hidden INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, at INTEGER, status TEXT, sample INTEGER, data TEXT);
CREATE INDEX IF NOT EXISTS orders_real ON orders (sample, status);
DROP INDEX IF EXISTS orders_at;
CREATE TABLE IF NOT EXISTS order_keys (key TEXT PRIMARY KEY, order_id TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS own_products (id TEXT PRIMARY KEY, data TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS stock_moves (id INTEGER PRIMARY KEY, at INTEGER, product TEXT, change INTEGER, stock INTEGER, why TEXT);
CREATE TABLE IF NOT EXISTS contacts (who TEXT PRIMARY KEY, name TEXT, email TEXT, phone TEXT, address TEXT, city TEXT, pincode TEXT, offers INTEGER, confirmed INTEGER, at INTEGER);
`;

/** Ready-made order lists. `assigned` says who does which order. */
const OPEN: OrderStatus[] = ['new', 'packed', 'shipped', 'failed'];
const VIEWS: Record<string, (order: ShopOrder, assigned: Map<string, string>) => boolean> = {
  late: ({ status, at }) => (status === 'new' || status === 'packed') && at < Date.now() - DAY,
  free: ({ id, status }, assigned) => OPEN.includes(status) && !assigned.has(id),
  big: ({ status, total }) => OPEN.includes(status) && total >= 2000,
  real: ({ sample }) => !sample,
};

/** `key` is made by the checkout page. The same key gives the same order, so a repeated request cannot order twice. */
export type Checkout = Details & { key?: string; paid?: 'test' };

export interface ProductChange { price?: number; stock?: number; cost?: number; hidden?: boolean }
export interface Discount { code: string; percent: number }
/** `own` is set for a product that the merchant added. */
export type LiveProduct = Product & { stock: number; cost: number; hidden: boolean; own?: boolean };
/** Work that must be done at a certain time. `next` says when, or null for nothing to do. */
export interface Job { next: () => number | null; run: (now: number) => Promise<void> | void }

export class Store extends DurableObject<Env> {
  protected sql: SqlStorage;
  /** Every order, while the shop is awake. Reading them all again for each page would use up the free daily limit. */
  private known: Map<string, ShopOrder> | null = null;
  /** Each part of the shop adds its own timed work. One alarm serves them all. */
  protected jobs: Job[] = [];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    if (!this.sql.exec(`SELECT 1 FROM pragma_table_info('products') WHERE name = 'cost'`).toArray().length) this.sql.exec('ALTER TABLE products ADD COLUMN cost INTEGER');
    PRODUCTS.forEach(({ id, price, was }, index) =>
      this.sql.exec('INSERT OR IGNORE INTO products (id, price, was, stock) VALUES (?, ?, ?, ?)', id, price, was, 3 + ((index * 17) % 46)));
    this.sql.exec('UPDATE products SET cost = ROUND(price * ?) WHERE cost IS NULL', COST_SHARE);
    if (this.get('samples_made') !== SAMPLES) {
      this.sql.exec('DELETE FROM orders WHERE sample = 1');
      this.set('sampled_until', '0');
      this.set('visits_made', '');
      this.set('samples_made', SAMPLES);
    }
  }

  // Products

  /** `own_products` holds what the merchant added, and new names or texts for our own products. */
  products(): LiveProduct[] {
    const live = new Map(this.sql.exec('SELECT * FROM products').toArray().map((row) => [row.id as string, row]));
    const changed = this.sql.exec('SELECT data FROM own_products ORDER BY at').toArray().map((row) => JSON.parse(row.data as string) as Product);
    setProducts(changed);
    const added = changed.filter(({ id }) => !PRODUCTS.some((product) => product.id === id));
    return [...PRODUCTS, ...added].map(({ id }) => {
      const row = live.get(id)!;
      return { ...productById(id)!, price: row.price as number, was: row.was as number, stock: row.stock as number, cost: row.cost as number, hidden: !!row.hidden, own: added.some((product) => product.id === id) || undefined };
    });
  }

  changeProduct(id: string, { price, stock, cost, hidden }: ProductChange): boolean {
    const old = this.products().find((product) => product.id === id);
    if (!old) return false;
    if (stock !== undefined && stock !== old.stock) this.noteStock(id, stock - old.stock, stock, 'merchant');
    if (price !== undefined) this.sql.exec('UPDATE products SET price = ?, was = MAX(was, ?) WHERE id = ?', price, price, id);
    if (stock !== undefined) this.sql.exec('UPDATE products SET stock = ? WHERE id = ?', stock, id);
    if (cost !== undefined) this.sql.exec('UPDATE products SET cost = ? WHERE id = ?', cost, id);
    if (hidden !== undefined) this.sql.exec('UPDATE products SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
    return true;
  }

  // Orders

  /**
   * Prices the order here, so a price sent by the browser is never used. Returns a problem as text.
   * Without details it is a demo order, which takes nothing from the stock, so the demo never sells out.
   */
  placeOrder(lines: CartLine[], who?: string, coupon?: Discount, details?: Checkout, visitor?: string): ShopOrder | string {
    const products = this.products().filter((product) => !product.hidden);
    const { items, ...cost } = priceCart(lines, products, (cart) => (coupon ? couponOff(coupon.percent, cart as { product: (typeof products)[number]; qty: number }[]).discount : 0), !!details?.paid);
    if (!items.length) return 'The order has no products that are on sale.';
    if (items.reduce((sum, { qty }) => sum + qty, 0) > MOST_PIECES) return `One order can have up to ${MOST_PIECES} pieces.`;
    const wanted = new Map<string, number>();
    for (const { product, qty } of items) wanted.set(product.id, (wanted.get(product.id) ?? 0) + qty);
    for (const { id, name, stock } of details ? products : []) {
      if ((wanted.get(id) ?? 0) > stock) return stock ? `Only ${stock} left of ${name}.` : `${name} is sold out.`;
    }
    if (!this.allow('order', visitor)) return 'Too many orders this hour. Please try later.';
    const now = Date.now();
    const order: ShopOrder = {
      id: `SH-${newCode()}`, at: now, name: details?.name ?? 'Demo Customer', city: details?.city ?? 'Mumbai', customer: who,
      to: details && { phone: details.phone, email: details.email, address: details.address, pincode: details.pincode },
      lines: items.map(({ product, qty, size }) => ({ id: product.id, name: product.name, qty, size, price: product.price })), ...cost, coupon: cost.discount ? coupon?.code : undefined, paid: details?.paid,
      status: 'new', chat: null, awb: null, history: [{ status: 'new', at: now }], sample: false,
    };
    this.save(order);
    if (details?.key) this.sql.exec('INSERT INTO order_keys VALUES (?, ?)', details.key, order.id);
    if (details) this.moveStock(order, -1);
    this.placed(order);
    this.tell({ title: `New order: ₹${order.total.toLocaleString('en-IN')} from ${order.city}`, detail: order.lines.map(({ name, qty }) => (qty > 1 ? `${qty} × ${name}` : name)).join(', '), link: `orders/${order.id}`, tone: 'good' });
    return order;
  }

  protected orderWithKey(key?: string): ShopOrder | null {
    const found = key && this.rows('SELECT order_id FROM order_keys WHERE key = ?', key)[0];
    return found ? this.order(found.order_id as string) : null;
  }

  order(id: string): ShopOrder | null {
    if (this.known) return this.known.get(id) ?? null;
    const row = this.sql.exec('SELECT data FROM orders WHERE id = ?', id).toArray()[0];
    return row ? (JSON.parse(row.data as string) as ShopOrder) : null;
  }

  /** Returns null when the order cannot take that step. */
  move(id: string, status: OrderStatus): ShopOrder | null {
    const order = this.order(id);
    if (!order || !NEXT[order.status].includes(status)) return null;
    this.step(order, status);
    if (BACK_IN_STOCK.includes(status) && !order.sample && order.to) this.moveStock(order, 1);
    return order;
  }

  /** Marks the order failed before the chat is made, so two clicks cannot make two chats. */
  beginFailure(id: string): ShopOrder | null {
    const order = this.order(id);
    if (!order || !['new', 'packed', 'shipped'].includes(order.status)) return null;
    this.step(order, 'failed');
    return order;
  }

  /** Saves the chat, or puts the order back when it could not be made. */
  endFailure(id: string, made: { id: string; awb: string } | null): ShopOrder {
    const order = this.order(id)!;
    if (made) Object.assign(order, { chat: made.id, awb: made.awb });
    else {
      order.history.pop();
      order.status = order.history.at(-1)!.status;
    }
    this.save(order);
    return order;
  }

  /** `view` is one of VIEWS, and `member` is who an order is assigned to. */
  orders({ status, q, page = 1, all = false, view, member, sort, up }: { status?: string; q?: string; page?: number; all?: boolean; view?: string; member?: string; sort?: string; up?: boolean }) {
    const words = (q ?? '').trim().toLowerCase();
    const assigned = view === 'free' || member ? this.assigned() : new Map<string, string>();
    const found = this.ordersSince(0).filter((order) => (!view || !Object.hasOwn(VIEWS, view) || VIEWS[view](order, assigned))
      && (!member || assigned.get(order.id) === member) && (!words || textOf(order).includes(words)));
    const counts: Partial<Record<OrderStatus, number>> = {};
    for (const order of found) counts[order.status] = (counts[order.status] ?? 0) + 1;
    const by = sort === 'total' ? ({ total }: ShopOrder) => total : ({ at }: ShopOrder) => at;
    const rows = (status ? found.filter((order) => order.status === status) : found).sort((a, b) => (by(a) - by(b)) * (up ? 1 : -1));
    return { rows: all ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), counts, total: rows.length, pageSize: PAGE_SIZE };
  }

  orderCounts() {
    return this.orders({}).counts;
  }

  /** How many orders each view has. */
  viewCounts(): Record<string, number> {
    const [orders, assigned] = [this.ordersSince(0), this.assigned()];
    return Object.fromEntries(Object.entries(VIEWS).map(([view, fits]) => [view, orders.filter((order) => fits(order, assigned)).length]));
  }

  private assigned = () => new Map(this.rows('SELECT order_id, member FROM assigned').map((row) => [row.order_id as string, row.member as string]));

  // Reports

  /** Everything on the overview page. Each figure is compared with the same number of days before. */
  overview({ days, now = Date.now() }: Partial<Span> & { days: number }) {
    this.addSamples();
    const dates = Array.from({ length: days * 2 }, (_, index) => istDate(now, index - days * 2 + 1));
    const orders = this.ordersSince(now - (days * 2 + 1) * DAY);
    const perDay = new Map(dates.map((date) => [date, { date, sales: 0, orders: 0 }]));
    const empty = () => ({ sales: 0, orders: 0, delivered: 0, ended: 0 });
    const totals = [empty(), empty()]; // Before, now.
    const sold = new Map<string, { units: number; sales: number }>();
    for (const order of orders) {
      const date = istDate(order.at);
      const day = perDay.get(date);
      if (!day) continue;
      const current = date >= dates[days];
      const total = totals[current ? 1 : 0];
      if (['delivered', 'returned', 'failed'].includes(order.status)) total.ended++;
      if (order.status === 'delivered') total.delivered++;
      if (NOT_A_SALE.includes(order.status)) continue;
      const paid = order.subtotal - (order.discount ?? 0); // Delivery and cash fees are not sales.
      day.sales += paid;
      day.orders++;
      total.sales += paid;
      total.orders++;
      if (!current) continue;
      for (const { id, qty, price } of order.lines) {
        const one = sold.get(id) ?? { units: 0, sales: 0 };
        sold.set(id, { units: one.units + qty, sales: one.sales + (qty * price * paid) / (order.subtotal || 1) });
      }
    }
    const all = [...perDay.values()];
    const kinds = new Map<string, number>();
    for (const [id, { sales }] of sold) kinds.set(productById(id)!.kind, (kinds.get(productById(id)!.kind) ?? 0) + sales);
    const { counts } = this.orders({});
    return {
      days: all.slice(days).map((day, index) => ({ ...day, before: all[index].sales })),
      totals: { before: totals[0], now: totals[1] },
      counts,
      kinds: [...kinds].map(([kind, sales]) => ({ kind, sales: Math.round(sales) })).sort((a, b) => b.sales - a.sales),
      best: [...sold].map(([id, one]) => ({ id, name: productById(id)!.name, units: one.units, sales: Math.round(one.sales) })).sort((a, b) => b.sales - a.sales).slice(0, 5),
      lowStock: this.products().filter((product) => !product.hidden && product.stock <= LOW_STOCK).map(({ id, name, stock }) => ({ id, name, stock })),
      samples: this.samplesOn(),
    };
  }

  /** Units sold in the last 30 days, by product. */
  sold(): Record<string, number> {
    const units: Record<string, number> = {};
    for (const { status, lines } of this.ordersSince(Date.now() - 30 * DAY)) {
      if (!NOT_A_SALE.includes(status)) for (const { id, qty } of lines) units[id] = (units[id] ?? 0) + qty;
    }
    return units;
  }

  showSamples(on: boolean): void {
    this.set('samples', on ? 'on' : 'off');
  }

  /** Counts public requests. `visitor` is an internet address, kept only in memory. */
  allow(what: keyof typeof LIMITS, visitor?: string): boolean {
    const hour = String(Math.floor(Date.now() / 3_600_000));
    const [savedHour, count] = (this.get(`used_${what}`) ?? '').split(':');
    const used = savedHour === hour ? Number(count) : 0;
    const key = `${hour} ${what} ${visitor}`;
    const mine = visitor ? this.visitors.get(key) ?? 0 : 0;
    if (used >= LIMITS[what] || mine >= LIMITS[what] / 4) return false;
    if (visitor) this.visitors.set(key, mine + 1);
    this.set(`used_${what}`, `${hour}:${used + 1}`);
    return true;
  }
  private visitors = new Map<string, number>();

  // News for the open dashboards

  /** A dashboard keeps this line open. It hears that something changed, and then loads what it shows. */
  override fetch(request: Request): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [request.headers.get('role')!]);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketClose(line: WebSocket): void {
    line.close();
  }

  /** `news` is also shown as a short message. Without `team`, the order team only hears that something changed. */
  tell(news: News | null = null, team = true): void {
    for (const line of this.ctx.getWebSockets()) line.send(JSON.stringify(team || !this.ctx.getTags(line).includes('orders') ? news : null));
  }

  // Contact details of shoppers

  contact(who: string): Contact | null {
    const row = this.sql.exec('SELECT * FROM contacts WHERE who = ?', who).toArray()[0];
    return row ? readContact(row) : null;
  }

  contacts(): Contact[] {
    return this.sql.exec('SELECT * FROM contacts ORDER BY at DESC').toArray().map(readContact);
  }

  /** A new email address has to be confirmed again. */
  saveContact(who: string, { name, email, phone, address, city, pincode, offers }: Details): void {
    const old = this.contact(who);
    const confirmed = old?.email === email ? old.confirmed : null;
    this.sql.exec('INSERT OR REPLACE INTO contacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', who, name, email, phone, address, city, pincode, offers ? 1 : 0, confirmed, Date.now());
  }

  forgetContact(who: string): void {
    this.sql.exec('DELETE FROM contacts WHERE who = ?', who);
  }

  // Timed work

  /** A job that failed waits a minute, so it cannot run again and again. */
  private held = new Map<Job, number>();
  private due(job: Job): number | null {
    const next = job.next();
    return next === null ? null : Math.max(next, this.held.get(job) ?? 0);
  }

  /** Sets the alarm for the next job. Call it after adding work. */
  protected async wake(): Promise<void> {
    const times = this.jobs.map((job) => this.due(job)).filter((time) => time !== null);
    if (times.length) await this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(...times)));
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    for (const job of this.jobs) {
      const due = this.due(job);
      if (due === null || due > now) continue;
      try {
        await job.run(now);
      } catch (error) {
        console.error('A timed job failed:', (error as Error).message);
        this.held.set(job, now + 60_000);
      }
    }
    await this.wake();
  }

  // Storage helpers

  protected rows = (query: string, ...values: SqlStorageValue[]) => this.sql.exec(query, ...values).toArray() as Row[];

  /** Every order since then, with the samples unless they are switched off. */
  protected ordersSince(at: number): ShopOrder[] {
    this.addSamples();
    this.known ??= new Map(this.sql.exec('SELECT id, data FROM orders').toArray().map((row) => [row.id as string, JSON.parse(row.data as string) as ShopOrder]));
    const samples = this.samplesOn();
    return [...this.known.values()].filter((order) => order.at >= at && (samples || !order.sample)).sort((a, b) => a.at - b.at);
  }

  protected samplesOn = () => this.get('samples') !== 'off';

  /** Adds the sample orders since the last visit, up to this minute, and finishes the old ones. */
  protected addSamples(): void {
    const now = Date.now();
    const last = Number(this.get('sampled_until') ?? 0);
    if (now - last < 300_000) return;
    const days = Math.min(HISTORY_DAYS, Math.ceil((now - last) / DAY));
    this.ctx.storage.transactionSync(() => {
      for (let ago = days; ago >= 0; ago--) {
        for (const order of sampleDay(istDate(now, -ago), ago, now)) if (order.at > last && order.at <= now) this.save(order);
      }
      const old = this.sql.exec(`SELECT data FROM orders WHERE sample = 1 AND status IN ('new', 'packed', 'shipped') AND at < ?`, now - 4 * DAY).toArray();
      for (const row of old) this.step(JSON.parse(row.data as string) as ShopOrder, 'delivered');
      this.set('sampled_until', String(now));
    });
  }

  protected step(order: ShopOrder, status: OrderStatus): void {
    order.status = status;
    order.history.push({ status, at: Date.now() });
    this.save(order);
    this.moved(order);
    if (!order.sample) this.tell();
  }

  /** Called after someone ordered. Sample orders do not come here. */
  protected placed(_order: ShopOrder): void {}

  /** Called after each step of an order. */
  protected moved(_order: ShopOrder): void {}

  protected save(order: ShopOrder): void {
    this.sql.exec('INSERT OR REPLACE INTO orders (id, at, status, sample, data) VALUES (?, ?, ?, ?, ?)', order.id, order.at, order.status, order.sample ? 1 : 0, JSON.stringify(order));
    this.known?.set(order.id, order);
  }

  protected moveStock(order: ShopOrder, sign: 1 | -1): void {
    for (const { id, qty } of order.lines) {
      const row = this.sql.exec('UPDATE products SET stock = MAX(0, stock + ?) WHERE id = ? RETURNING stock', sign * qty, id).toArray()[0];
      if (row) this.noteStock(id, sign * qty, row.stock as number, sign < 0 ? 'order' : 'back');
    }
  }

  /** Writes down why the stock changed: an order, a parcel that came back, or the merchant. */
  protected noteStock(product: string, change: number, stock: number, why: 'order' | 'back' | 'merchant'): void {
    this.sql.exec('INSERT INTO stock_moves (at, product, change, stock, why) VALUES (?, ?, ?, ?, ?)', Date.now(), product, change, stock, why);
  }

  protected get(key: string): string | null {
    return (this.sql.exec('SELECT value FROM settings WHERE key = ?', key).toArray()[0]?.value as string | undefined) ?? null;
  }

  protected set(key: string, value: string): void {
    this.sql.exec('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
  }
}

export type Row = Record<string, SqlStorageValue>;
/** What the search looks through. */
const textOf = ({ id, name, city, awb, lines }: ShopOrder) => [id, name, city, awb, ...lines.map(lineName)].join(' ').toLowerCase();
const readContact = (row: Row): Contact => ({
  who: row.who as string, name: row.name as string, email: row.email as string | null, phone: row.phone as string | null, address: row.address as string | null,
  city: row.city as string, pincode: row.pincode as string | null, offers: !!row.offers, confirmed: row.confirmed as number | null, at: row.at as number,
});

/** Order numbers cannot be guessed, because they open the order's page. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => LETTERS[byte % 32]).join('');
