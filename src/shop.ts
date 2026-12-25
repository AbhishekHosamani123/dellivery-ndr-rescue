/**
 * The shop's products, stock and orders. marketing.ts adds customers and campaigns, and team.ts the people who work here.
 *
 * It also makes sample orders, so the dashboard has something to show. They are
 * marked as samples everywhere and can be switched off.
 */

import { DurableObject } from 'cloudflare:workers';
import { priceCart, PRODUCTS, productById, type CartLine, type Product } from './catalogue.ts';
import { istDate } from './dates.ts';
import { couponOff } from './growth.ts';
import type { Env } from './desk.ts';
import { NEXT, type OrderStatus, type ShopOrder } from './orders.ts';
import { sampleDay } from './samples.ts';

const BACK_IN_STOCK: OrderStatus[] = ['returned', 'cancelled'];
const NOT_A_SALE = BACK_IN_STOCK;

export const DAY = 86_400_000;
const HISTORY_DAYS = 180;
const PAGE_SIZE = 20;
export const LOW_STOCK = 5;
/** Per hour. */
const LIMITS = { order: 120, search: 200, advice: 100, visit: 3000, coupon: 300 };
/** Change this when the samples change, so that old ones are made again. */
const SAMPLES = '2';
/** What we assume a product costs to buy, until the merchant types the real cost. */
const COST_SHARE = 0.55;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, price INTEGER, was INTEGER, stock INTEGER, hidden INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, at INTEGER, status TEXT, sample INTEGER, search TEXT, data TEXT);
CREATE INDEX IF NOT EXISTS orders_at ON orders (at);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`;

/** Ready-made order lists. The text goes into SQL, so it never comes from a request. */
const OPEN = `status IN ('new', 'packed', 'shipped', 'failed')`;
const VIEWS: Record<string, string> = {
  late: `status IN ('new', 'packed') AND at < unixepoch() * 1000 - 86400000`,
  free: `${OPEN} AND id NOT IN (SELECT order_id FROM assigned)`,
  big: `${OPEN} AND json_extract(data, '$.total') >= 2000`,
  real: 'sample = 0',
};

export interface ProductChange { price?: number; stock?: number; cost?: number; hidden?: boolean }
export interface Discount { code: string; percent: number }

export class Store extends DurableObject<Env> {
  protected sql: SqlStorage;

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
      this.set('samples_made', SAMPLES);
    }
  }

  // Products

  products(): (Product & { stock: number; cost: number; hidden: boolean })[] {
    const live = new Map(this.sql.exec('SELECT * FROM products').toArray().map((row) => [row.id as string, row]));
    return PRODUCTS.map((product) => {
      const row = live.get(product.id)!;
      return { ...product, price: row.price as number, was: row.was as number, stock: row.stock as number, cost: row.cost as number, hidden: !!row.hidden };
    });
  }

  changeProduct(id: string, { price, stock, cost, hidden }: ProductChange): boolean {
    if (!productById(id)) return false;
    if (price !== undefined) this.sql.exec('UPDATE products SET price = ?, was = MAX(was, ?) WHERE id = ?', price, price, id);
    if (stock !== undefined) this.sql.exec('UPDATE products SET stock = ? WHERE id = ?', stock, id);
    if (cost !== undefined) this.sql.exec('UPDATE products SET cost = ? WHERE id = ?', cost, id);
    if (hidden !== undefined) this.sql.exec('UPDATE products SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
    return true;
  }

  // Orders

  /** Prices the order here, so a price sent by the browser is never used. Returns a problem as text. */
  placeOrder(lines: CartLine[], who?: string, coupon?: Discount): ShopOrder | string {
    if (!this.allow('order')) return 'Too many orders this hour. Please try later.';
    const products = this.products().filter((product) => !product.hidden);
    const { items, ...cost } = priceCart(lines, products, (cart) => (coupon ? couponOff(coupon.percent, cart as { product: (typeof products)[number]; qty: number }[]).discount : 0));
    if (!items.length) return 'The order has no products that are on sale.';
    const wanted = new Map<string, number>();
    for (const { product, qty } of items) wanted.set(product.id, (wanted.get(product.id) ?? 0) + qty);
    for (const { id, name, stock } of products) {
      if ((wanted.get(id) ?? 0) > stock) return stock ? `Only ${stock} left of ${name}.` : `${name} is sold out.`;
    }
    const now = Date.now();
    const order: ShopOrder = {
      id: `SH-${newCode()}`, at: now, name: 'Demo Customer', city: 'Mumbai', customer: who,
      lines: items.map(({ product, qty }) => ({ id: product.id, qty, price: product.price })), ...cost, coupon: cost.discount ? coupon?.code : undefined,
      status: 'new', chat: null, awb: null, history: [{ status: 'new', at: now }], sample: false,
    };
    this.save(order);
    this.moveStock(order, -1);
    return order;
  }

  order(id: string): ShopOrder | null {
    const row = this.sql.exec('SELECT data FROM orders WHERE id = ?', id).toArray()[0];
    return row ? (JSON.parse(row.data as string) as ShopOrder) : null;
  }

  /** Returns null when the order cannot take that step. */
  move(id: string, status: OrderStatus): ShopOrder | null {
    const order = this.order(id);
    if (!order || !NEXT[order.status].includes(status)) return null;
    this.step(order, status);
    if (BACK_IN_STOCK.includes(status) && !order.sample) this.moveStock(order, 1);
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
    this.addSamples();
    const where = ['sample <= ?', 'instr(search, ?) > 0'];
    const values: SqlStorageValue[] = [this.samplesOn() ? 1 : 0, (q ?? '').trim().toLowerCase()];
    if (member) {
      where.push('id IN (SELECT order_id FROM assigned WHERE member = ?)');
      values.push(member);
    }
    if (view && Object.hasOwn(VIEWS, view)) where.push(VIEWS[view]);
    const counts = Object.fromEntries(this.sql.exec(`SELECT status, COUNT(*) AS n FROM orders WHERE ${where.join(' AND ')} GROUP BY status`, ...values)
      .toArray().map((row) => [row.status as string, row.n as number]));
    if (status) {
      where.push('status = ?');
      values.push(status);
    }
    const rows = this.sql.exec(
      `SELECT data FROM orders WHERE ${where.join(' AND ')} ORDER BY ${sort === 'total' ? `json_extract(data, '$.total')` : 'at'} ${up ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`, ...values, all ? 5000 : PAGE_SIZE, (page - 1) * PAGE_SIZE,
    ).toArray().map((row) => JSON.parse(row.data as string) as ShopOrder);
    const total = status ? counts[status] ?? 0 : Object.values(counts).reduce((sum, n) => sum + n, 0);
    return { rows, counts, total, pageSize: PAGE_SIZE };
  }

  /** How many orders each view has. */
  viewCounts(): Record<string, number> {
    return Object.fromEntries(Object.entries(VIEWS).map(([view, where]) => [view, this.sql.exec(`SELECT COUNT(*) AS n FROM orders WHERE sample <= ? AND ${where}`, this.samplesOn() ? 1 : 0).one().n as number]));
  }

  // Reports

  /** Everything on the overview page. Each figure is compared with the same number of days before. */
  overview(days: number) {
    this.addSamples();
    const now = Date.now();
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
    for (const row of this.sql.exec(`SELECT data FROM orders WHERE at >= ? AND sample <= ? AND status NOT IN ('returned', 'cancelled')`, Date.now() - 30 * DAY, this.samplesOn() ? 1 : 0)) {
      for (const { id, qty } of (JSON.parse(row.data as string) as ShopOrder).lines) units[id] = (units[id] ?? 0) + qty;
    }
    return units;
  }

  showSamples(on: boolean): void {
    this.set('samples', on ? 'on' : 'off');
  }

  /** Counts public requests, so one visitor cannot use up the shop's limits. */
  allow(what: keyof typeof LIMITS): boolean {
    const hour = String(Math.floor(Date.now() / 3_600_000));
    const [savedHour, count] = (this.get(`used_${what}`) ?? '').split(':');
    const used = savedHour === hour ? Number(count) : 0;
    if (used >= LIMITS[what]) return false;
    this.set(`used_${what}`, `${hour}:${used + 1}`);
    return true;
  }

  // Storage helpers

  /** Every order since then, with the samples unless they are switched off. */
  protected ordersSince(at: number): ShopOrder[] {
    this.addSamples();
    return this.sql.exec('SELECT data FROM orders WHERE at >= ? AND sample <= ? ORDER BY at', at, this.samplesOn() ? 1 : 0).toArray().map((row) => JSON.parse(row.data as string) as ShopOrder);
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
      const old = this.sql.exec(`SELECT data FROM orders WHERE sample = 1 AND at < ? AND status IN ('new', 'packed', 'shipped')`, now - 4 * DAY).toArray();
      for (const row of old) this.step(JSON.parse(row.data as string) as ShopOrder, 'delivered');
      this.set('sampled_until', String(now));
    });
  }

  protected step(order: ShopOrder, status: OrderStatus): void {
    order.status = status;
    order.history.push({ status, at: Date.now() });
    this.save(order);
    this.moved(order);
  }

  /** Called after each step of an order. */
  protected moved(_order: ShopOrder): void {}

  protected save(order: ShopOrder): void {
    const search = [order.id, order.name, order.city, order.awb, ...order.lines.map(({ id }) => productById(id)?.name)].join(' ').toLowerCase();
    this.sql.exec('INSERT OR REPLACE INTO orders (id, at, status, sample, search, data) VALUES (?, ?, ?, ?, ?, ?)',
      order.id, order.at, order.status, order.sample ? 1 : 0, search, JSON.stringify(order));
  }

  protected moveStock(order: ShopOrder, sign: 1 | -1): void {
    for (const { id, qty } of order.lines) this.sql.exec('UPDATE products SET stock = MAX(0, stock + ?) WHERE id = ?', sign * qty, id);
  }

  protected get(key: string): string | null {
    return (this.sql.exec('SELECT value FROM settings WHERE key = ?', key).toArray()[0]?.value as string | undefined) ?? null;
  }

  protected set(key: string, value: string): void {
    this.sql.exec('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
  }
}

/** Order numbers cannot be guessed, because they open the order's page. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => LETTERS[byte % 32]).join('');
