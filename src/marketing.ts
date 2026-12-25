/**
 * `Store` plus customers, campaigns, coupons and WhatsApp messages. `Shop` in team.ts adds the people who work here.
 *
 * Who gets what: a sample customer never gets anything, a shopper sees an offer in the shop,
 * and WhatsApp is only for people who wrote to the shop's number first.
 */

import { chooseProducts } from './advice.ts';
import { productById, searchProducts, type CartLine } from './catalogue.ts';
import { daysStart, istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { couponOff, fill, GROUPS, health, ideas, messageProblem, money, people, productFor, safePercent, type Group, type Idea, type Person } from './growth.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';
import { sampleVisits } from './samples.ts';
import { DAY, LOW_STOCK, Store, type Discount } from './shop.ts';
import { GatewayError, hasGateway, send, TIMED_OUT, type Incoming } from './whatsapp.ts';

/** Nobody gets more than one offer in this time. */
const REST_BETWEEN_OFFERS = 7 * DAY;
/** Offers go out slowly, because WhatsApp blocks numbers that send in bulk. */
const OFFER_GAP = 8000;
const OFFERS_A_DAY = 100;
const TRIES = 3;
const REPLIES_AN_HOUR = 30;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS carts (who TEXT PRIMARY KEY, lines TEXT, at INTEGER, checkout INTEGER, sample INTEGER, name TEXT, city TEXT);
CREATE TABLE IF NOT EXISTS views (who TEXT, product TEXT, times INTEGER, at INTEGER, sample INTEGER, name TEXT, city TEXT, PRIMARY KEY (who, product));
CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY, percent INTEGER, ends INTEGER, active INTEGER, campaign INTEGER);
CREATE TABLE IF NOT EXISTS coupon_uses (code TEXT, who TEXT, order_id TEXT, PRIMARY KEY (code, who));
CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY, grp TEXT, status TEXT, percent INTEGER, code TEXT, message TEXT, whatsapp INTEGER, starts INTEGER, ends INTEGER, at INTEGER);
CREATE TABLE IF NOT EXISTS offers (campaign INTEGER, who TEXT, name TEXT, product TEXT, text TEXT, sample INTEGER, at INTEGER, seen_at INTEGER, PRIMARY KEY (campaign, who));
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, campaign INTEGER, who TEXT, phone TEXT, text TEXT, image TEXT, status TEXT, tries INTEGER DEFAULT 0, due INTEGER, sent_at INTEGER, wa_id TEXT, seen TEXT);
CREATE INDEX IF NOT EXISTS outbox_status ON outbox (status, due);
CREATE TABLE IF NOT EXISTS subscribers (phone TEXT PRIMARY KEY, who TEXT, name TEXT, order_id TEXT, at INTEGER, out INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS received (id TEXT PRIMARY KEY, phone TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, product TEXT, who TEXT, stars INTEGER, text TEXT, at INTEGER, hidden INTEGER DEFAULT 0, UNIQUE (product, who));
CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY, at INTEGER, kind TEXT, product TEXT, was INTEGER, became INTEGER, undone INTEGER DEFAULT 0);
`;

type Row = Record<string, SqlStorageValue>;
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = (group: Group) => `${{ checkout: 'FINISH', cart: 'CART', interested: 'YOURS', best: 'THANKS', sleeping: 'MISSYOU', repeat: 'AGAIN', once: 'WELCOME' }[group]}-${[...crypto.getRandomValues(new Uint8Array(4))].map((byte) => LETTERS[byte % 32]).join('')}`;
const day = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

/** What a subscriber hears when their order moves. */
const NEWS: Partial<Record<OrderStatus, string>> = {
  packed: 'is packed and waiting for the courier.', shipped: 'is out for delivery.', delivered: 'was delivered. Thank you for shopping with us!',
  cancelled: 'was cancelled by the shop. You do not have to pay anything.', returned: 'is going back to the shop.',
};
const STEP: Record<OrderStatus, string> = { new: 'is waiting to be packed', packed: 'is packed', shipped: 'is out for delivery', delivered: 'was delivered', failed: 'could not be delivered yet', returned: 'went back to the shop', cancelled: 'was cancelled' };

export class Marketing extends Store {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  protected rows = (query: string, ...values: SqlStorageValue[]) => this.sql.exec(query, ...values).toArray() as Row[];
  private site = () => this.get('site') ?? '';

  /** Links in messages need the shop's address. */
  setSite(site: string): void {
    if (this.get('site') !== site) this.set('site', site);
  }

  // What shoppers do

  /** Remembers the cart or a product view of one browser. No name or contact is known here. */
  visit(who: string, visit: { lines?: CartLine[]; checkout?: boolean; product?: string }): void {
    if (!this.allow('visit')) return;
    const now = Date.now();
    if (visit.product && productById(visit.product)) {
      this.sql.exec(`INSERT INTO views VALUES (?, ?, 1, ?, 0, 'Demo Customer', 'Mumbai') ON CONFLICT DO UPDATE SET times = times + 1, at = excluded.at`, who, visit.product, now);
    }
    if (!visit.lines) return;
    const lines = visit.lines.filter((line) => line && productById(line.id) && Number.isInteger(line.qty) && line.qty > 0).slice(0, 20).map(({ id, qty }) => ({ id, qty }));
    if (lines.length) this.sql.exec(`INSERT OR REPLACE INTO carts VALUES (?, ?, ?, ?, 0, 'Demo Customer', 'Mumbai')`, who, JSON.stringify(lines), now, visit.checkout ? 1 : 0);
    else this.sql.exec('DELETE FROM carts WHERE who = ?', who);
  }

  /** The offer this browser should see in the shop, or null. */
  offer(who: string): { text: string; product: string; code: string; percent: number } | null {
    const row = this.rows(`SELECT o.*, c.code, c.percent FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE o.who = ? AND c.status = 'running' AND c.ends > ?
      AND NOT EXISTS (SELECT 1 FROM coupon_uses u WHERE u.code = c.code AND u.who = o.who) ORDER BY o.at DESC LIMIT 1`, who, Date.now())[0];
    if (!row) return null;
    if (!row.seen_at) this.sql.exec('UPDATE offers SET seen_at = ? WHERE campaign = ? AND who = ?', Date.now(), row.campaign, who);
    return { text: row.text as string, product: row.product as string, code: row.code as string, percent: row.percent as number };
  }

  /** Checks a code for this cart. Returns the problem as text. */
  tryCoupon(code: string, lines: CartLine[], who: string): (Discount & { discount: number; without: string[] }) | string {
    if (!this.allow('coupon')) return 'Too many tries this hour. Please try later.';
    const found = this.coupon(code, who);
    if (typeof found === 'string') return found;
    const products = this.products();
    const items = lines.flatMap(({ id, qty }) => {
      const product = products.find((one) => one.id === id);
      return product && Number.isInteger(qty) && qty > 0 ? [{ product, qty: Math.min(qty, 5) }] : [];
    });
    const off = couponOff(found.percent, items);
    return off.discount ? { ...found, ...off } : 'This code does not work for these products.';
  }

  private coupon(typed: string, who: string): Discount | string {
    const row = this.rows('SELECT * FROM coupons WHERE code = ?', typed.trim().toUpperCase().slice(0, 30))[0];
    if (!row || !row.active) return 'We do not know this code.';
    if ((row.ends as number) < Date.now()) return 'This code has ended.';
    if (this.rows('SELECT 1 FROM coupon_uses WHERE code = ? AND who = ?', row.code, who).length) return 'You have used this code already.';
    return { code: row.code as string, percent: row.percent as number };
  }

  /** An order with an optional coupon code. */
  checkout(lines: CartLine[], who: string, code?: string): ShopOrder | string {
    const coupon = code ? this.coupon(code, who) : undefined;
    if (typeof coupon === 'string') return coupon;
    const order = this.placeOrder(lines, who, coupon);
    if (typeof order === 'string') return order;
    if (order.coupon) this.sql.exec('INSERT OR IGNORE INTO coupon_uses VALUES (?, ?, ?)', order.coupon, who, order.id);
    this.sql.exec('DELETE FROM carts WHERE who = ?', who);
    return order;
  }

  // Reviews

  /** Only someone whose order arrived may review a product, once. Sending it again changes it, and no stars deletes it. Returns the problem as text, or null. */
  review(who: string, product: string, stars: number, text: string): string | null {
    if (!this.mayReview(who, product)) return 'You can review a product after it was delivered to you.';
    if (!this.allow('visit')) return 'Too many visitors right now. Please try later.';
    if (!stars) this.sql.exec('DELETE FROM reviews WHERE product = ? AND who = ?', product, who);
    else this.sql.exec('INSERT INTO reviews (product, who, stars, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (product, who) DO UPDATE SET stars = excluded.stars, text = excluded.text, at = excluded.at', product, who, stars, text, Date.now());
    return null;
  }

  private mayReview = (who: string, product: string) => this.rows(`SELECT data FROM orders WHERE sample = 0 AND status = 'delivered'`)
    .map((row) => JSON.parse(row.data as string) as ShopOrder).some((order) => order.customer === who && order.lines.some(({ id }) => id === product));

  reviews(product: string, who: string) {
    const list = this.rows('SELECT * FROM reviews WHERE product = ? AND hidden = 0 ORDER BY at DESC LIMIT 50', product)
      .map((row) => ({ stars: row.stars as number, text: row.text as string, at: row.at as number, mine: row.who === who }));
    return { list, average: list.length ? list.reduce((sum, { stars }) => sum + stars, 0) / list.length : 0, may: this.mayReview(who, product) };
  }

  allReviews() {
    return this.rows('SELECT * FROM reviews ORDER BY at DESC LIMIT 100').map((row) => ({ id: row.id as number, product: row.product as string, name: productById(row.product as string)?.name ?? '', stars: row.stars as number, text: row.text as string, at: row.at as number, hidden: !!row.hidden }));
  }

  hideReview(id: number, hidden: boolean): void {
    this.sql.exec('UPDATE reviews SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
  }

  // Customers

  private everyone(): Person[] {
    const orders = this.ordersSince(0);
    const samples = this.samplesOn() ? 1 : 0;
    this.addSampleVisits();
    const facts = (row: Row) => ({ who: row.who as string, name: row.name as string, city: row.city as string, sample: !!row.sample });
    return people(
      orders,
      this.rows('SELECT * FROM carts WHERE sample <= ?', samples).map((row) => ({ ...facts(row), lines: JSON.parse(row.lines as string) as CartLine[], at: row.at as number, checkout: !!row.checkout })),
      this.rows('SELECT * FROM views WHERE sample <= ? AND times >= 2 AND at > ? ORDER BY at DESC', samples, Date.now() - 14 * DAY).map((row) => ({ ...facts(row), product: row.product as string })),
      Date.now(),
    );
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

  /** People who can get WhatsApp messages. */
  private subscribers = () => new Map(this.rows('SELECT * FROM subscribers WHERE out = 0').map((row) => [row.who as string, row.phone as string]));

  customers({ group, q = '', page = 1 }: { group?: string; q?: string; page?: number }) {
    const all = this.everyone();
    const phones = this.subscribers();
    const wanted = q.trim().toLowerCase();
    const chosen = all.filter((person) => (!group || person.group === group) && `${person.name} ${person.city}`.toLowerCase().includes(wanted)).sort((a, b) => b.spent - a.spent || b.last - a.last);
    const size = 20;
    return {
      total: chosen.length,
      pageSize: size,
      everyone: all.length,
      groups: Object.fromEntries((Object.keys(GROUPS) as Group[]).map((one) => [one, all.filter((person) => person.group === one).length])),
      rows: chosen.slice((page - 1) * size, page * size).map(({ bought, ...person }) => ({ ...person, whatsapp: phones.has(person.id) })),
    };
  }

  customer(id: string) {
    const person = this.everyone().find((one) => one.id === id);
    if (!person) return null;
    const offers = this.rows('SELECT o.at, o.text, o.seen_at, c.status FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE o.who = ? ORDER BY o.at DESC LIMIT 10', id);
    return { ...person, whatsapp: this.subscribers().has(id), offers, list: this.ordersSince(0).filter((order) => (order.customer ?? order.id) === id).reverse().slice(0, 20).map(({ id: order, at, total, status }) => ({ id: order, at, total, status })) };
  }

  // Campaigns

  /** The people in a group who may get an offer now, each with their product. */
  private audience(group: Group, everyone = this.everyone()) {
    const products = this.products();
    const sold = this.sold();
    const resting = new Set(this.rows(`SELECT o.who FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE c.status IN ('planned', 'running') OR o.at > ?`, Date.now() - REST_BETWEEN_OFFERS).map(({ who }) => who as string));
    const members = everyone.filter((person) => person.group === group);
    const ready = members.flatMap((person) => {
      const product = resting.has(person.id) ? null : productFor(person, products, sold);
      return product ? [{ person, product }] : [];
    });
    return { members, ready, most: ready.length ? Math.min(...ready.map(({ product }) => safePercent(product))) : 0 };
  }

  /** One suggestion for each group: who, how much, and what to write. */
  suggestions() {
    const everyone = this.everyone();
    const phones = this.subscribers();
    return (Object.keys(GROUPS) as Group[]).map((group) => {
      const { members, ready, most } = this.audience(group, everyone);
      return {
        group, name: GROUPS[group].name, about: GROUPS[group].about, message: GROUPS[group].message,
        people: members.length, ready: ready.length,
        real: ready.filter(({ person }) => !person.sample).length,
        whatsapp: ready.filter(({ person }) => phones.has(person.id)).length,
        waiting: members.reduce((sum, { cart }) => sum + (cart?.lines.reduce((total, { id, qty }) => total + qty * (productById(id)?.price ?? 0), 0) ?? 0), 0),
        percent: Math.min(GROUPS[group].offer, most), most: Math.min(most, 50),
        example: ready[0] ? { name: ready[0].person.name, product: ready[0].product.id } : null,
      };
    });
  }

  /** The merchant has read and approved it. It starts now, or at the chosen time. */
  async startCampaign({ group, percent, message, whatsapp, starts, days }: { group: Group; percent: number; message: string; whatsapp: boolean; starts?: number; days: number }): Promise<{ id: number } | string> {
    const wrong = messageProblem(message);
    if (wrong) return wrong;
    if (whatsapp && !hasGateway(this.env)) return 'Connect WhatsApp first, or send the offer in the shop only.';
    const { ready, most } = this.audience(group);
    if (!ready.length) return 'Nobody in this group can get an offer now. Everyone gets one offer a week at most.';
    if (percent > most) return `${percent}% is too much. More than ${most}% would leave you too little on one of the products.`;
    const now = Date.now();
    const begins = Math.max(now, starts ?? now);
    const ends = begins + days * DAY;
    const code = newCode(group);
    this.sql.exec('INSERT INTO coupons VALUES (?, ?, ?, 1, NULL)', code, percent, ends);
    const id = this.rows(`INSERT INTO campaigns (grp, status, percent, code, message, whatsapp, starts, ends, at) VALUES (?, 'planned', ?, ?, ?, ?, ?, ?, ?) RETURNING id`, group, percent, code, message, whatsapp ? 1 : 0, begins, ends, now)[0].id as number;
    this.sql.exec('UPDATE coupons SET campaign = ? WHERE code = ?', id, code);
    for (const { person, product } of ready) {
      const text = fill(message, { name: person.name, product: product.name, offer: `${percent}%`, code, until: day(ends) });
      this.sql.exec('INSERT INTO offers VALUES (?, ?, ?, ?, ?, ?, ?, NULL)', id, person.id, person.name, product.id, text, person.sample ? 1 : 0, begins);
    }
    if (begins <= now) this.begin(id);
    await this.wake();
    return { id };
  }

  /** Puts the WhatsApp messages in the queue. The offers in the shop need nothing more. */
  private begin(id: number): void {
    const campaign = this.rows('SELECT * FROM campaigns WHERE id = ?', id)[0];
    this.sql.exec(`UPDATE campaigns SET status = 'running' WHERE id = ?`, id);
    if (!campaign.whatsapp) return;
    const phones = this.subscribers();
    for (const { who, text, product } of this.rows('SELECT * FROM offers WHERE campaign = ? AND sample = 0', id)) {
      const phone = phones.get(who as string);
      if (phone) this.queue(phone, `${text}\n\n${this.site()}/#/offer/${campaign.code}/${product}\n\nReply STOP to get no more offers.`, { campaign: id, who: who as string, image: `${this.site()}/photos/${product}-800.webp` });
    }
  }

  async stopCampaign(id: number): Promise<boolean> {
    const campaign = this.rows(`SELECT code FROM campaigns WHERE id = ? AND status IN ('planned', 'running')`, id)[0];
    if (!campaign) return false;
    this.sql.exec(`UPDATE campaigns SET status = 'stopped' WHERE id = ?`, id);
    this.sql.exec('UPDATE coupons SET active = 0 WHERE code = ?', campaign.code);
    this.sql.exec(`UPDATE outbox SET status = 'skipped' WHERE campaign = ? AND status = 'queued'`, id);
    return true;
  }

  campaigns() {
    const now = Date.now();
    this.sql.exec(`UPDATE campaigns SET status = 'ended' WHERE status = 'running' AND ends < ?`, now);
    const sales = new Map(this.rows('SELECT code, order_id FROM coupon_uses').map((row) => [row.order_id as string, row.code as string]));
    const orders = [...sales.keys()].flatMap((id) => this.order(id) ?? []).filter(({ status }) => status !== 'cancelled' && status !== 'returned');
    return this.rows('SELECT * FROM campaigns ORDER BY id DESC LIMIT 50').map((row) => {
      const count = (query: string) => this.rows(query, row.id)[0].n as number;
      const bought = orders.filter((order) => order.coupon === row.code);
      return {
        id: row.id as number, group: row.grp as Group, status: row.status as string, percent: row.percent as number, code: row.code as string, message: row.message as string,
        whatsapp: !!row.whatsapp, starts: row.starts as number, ends: row.ends as number,
        people: count('SELECT COUNT(*) AS n FROM offers WHERE campaign = ?'),
        samples: count('SELECT COUNT(*) AS n FROM offers WHERE campaign = ? AND sample = 1'),
        seen: count('SELECT COUNT(*) AS n FROM offers WHERE campaign = ? AND seen_at IS NOT NULL'),
        messages: Object.fromEntries(this.rows('SELECT status, COUNT(*) AS n FROM outbox WHERE campaign = ? GROUP BY status', row.id).map((one) => [one.status as string, one.n as number])) as Record<string, number>,
        read: count(`SELECT COUNT(*) AS n FROM outbox WHERE campaign = ? AND seen = 'read'`),
        orders: bought.length, sales: bought.reduce((sum, { total }) => sum + total, 0), discounts: bought.reduce((sum, { discount = 0 }) => sum + discount, 0),
      };
    });
  }

  // Coupons that the merchant makes

  coupons() {
    return this.rows('SELECT c.*, (SELECT COUNT(*) FROM coupon_uses u WHERE u.code = c.code) AS uses FROM coupons c ORDER BY c.ends DESC LIMIT 100')
      .map((row) => ({ code: row.code as string, percent: row.percent as number, ends: row.ends as number, active: !!row.active && (row.ends as number) > Date.now(), campaign: row.campaign as number | null, uses: row.uses as number }));
  }

  /** Returns the problem as text, or null. */
  addCoupon(code: string, percent: number, days: number): string | null {
    if (this.rows('SELECT 1 FROM coupons WHERE code = ?', code).length) return 'This code exists already.';
    const works = this.products().filter((product) => !product.hidden && safePercent(product) >= percent).length;
    if (!works) return `${percent}% is too much. It would lose money on every product.`;
    this.sql.exec('INSERT INTO coupons VALUES (?, ?, ?, 1, NULL)', code, percent, Date.now() + days * DAY);
    return null;
  }

  endCoupon(code: string): void {
    this.sql.exec('UPDATE coupons SET active = 0 WHERE code = ? AND campaign IS NULL', code);
  }

  // Ideas for stock and prices, with undo

  ideas() {
    return {
      ideas: ideas(this.products(), this.sold()),
      done: this.rows('SELECT * FROM changes ORDER BY id DESC LIMIT 20').map((row) => ({ id: row.id as number, at: row.at as number, kind: row.kind as Idea['kind'], name: productById(row.product as string)?.name ?? '', product: row.product as string, was: row.was as number, became: row.became as number, undone: !!row.undone })),
    };
  }

  useIdea(kind: string, product: string): boolean {
    const idea = ideas(this.products(), this.sold()).find((one) => one.kind === kind && one.product === product);
    if (!idea) return false;
    this.changeProduct(product, { [idea.kind]: idea.then });
    this.sql.exec('INSERT INTO changes (at, kind, product, was, became) VALUES (?, ?, ?, ?, ?)', Date.now(), kind, product, idea.now, idea.then);
    return true;
  }

  /** Returns the problem as text, or null. */
  undo(id: number): string | null {
    const change = this.rows('SELECT * FROM changes WHERE id = ? AND undone = 0', id)[0];
    if (!change) return 'This change was undone already.';
    const product = this.products().find((one) => one.id === change.product)!;
    if (change.kind === 'price') {
      if (product.price !== change.became) return 'The price was changed again after this. Please set it on the Products page.';
      this.changeProduct(product.id, { price: change.was as number });
    } else this.changeProduct(product.id, { stock: Math.max(0, product.stock - ((change.became as number) - (change.was as number))) }); // Pieces sold since then stay sold.
    this.sql.exec('UPDATE changes SET undone = 1 WHERE id = ?', id);
    return null;
  }

  // Money

  money(days: number) {
    const start = daysStart(days);
    const orders = this.ordersSince(daysStart(days * 2));
    const products = this.products();
    const current = money(orders.filter(({ at }) => at >= start), products);
    return { ...current, before: money(orders.filter(({ at }) => at < start), products).total };
  }

  health(days: number) {
    const { total, before } = this.money(days);
    const { totals: { now } } = this.overview(days);
    const products = this.products().filter(({ hidden }) => !hidden);
    const buyers = this.everyone().filter(({ orders }) => orders);
    return health({
      sales: total.sales, salesBefore: before.sales, delivered: now.delivered, ended: now.ended, profit: total.profit,
      products: products.length, low: products.filter(({ stock }) => stock <= LOW_STOCK).length,
      customers: buyers.length, returning: buyers.filter(({ orders }) => orders > 1).length,
    });
  }

  // WhatsApp

  whatsappCounts() {
    const count = (query: string) => this.rows(query)[0].n as number;
    return {
      subscribers: count('SELECT COUNT(*) AS n FROM subscribers WHERE out = 0'),
      out: count('SELECT COUNT(*) AS n FROM subscribers WHERE out = 1'),
      messages: this.rows('SELECT id, campaign, text, status, seen, COALESCE(sent_at, due) AS at FROM outbox ORDER BY id DESC LIMIT 30').map((row) => ({ id: row.id as number, offer: !!row.campaign, text: row.text as string, status: row.status as string, seen: row.seen as string | null, at: row.at as number })),
    };
  }

  setShopPhone(phone: string): void {
    if (this.get('shop_phone') !== phone) this.set('shop_phone', phone);
  }
  shopPhone(): string | null {
    return this.get('shop_phone') || null;
  }

  /** The WhatsApp number for an order, so the rescue chat can reach the customer there. */
  phoneFor(orderId: string): string | null {
    const order = this.order(orderId);
    return (order && this.subscribers().get(order.customer ?? order.id)) ?? null;
  }

  async say(phone: string, text: string): Promise<void> {
    this.queue(phone, text);
    await this.wake();
  }

  protected override moved(order: ShopOrder): void {
    if (order.sample || !NEWS[order.status]) return;
    const phone = this.subscribers().get(order.customer ?? order.id);
    if (!phone) return;
    this.queue(phone, `Your order ${order.id} ${NEWS[order.status]}`);
    this.ctx.waitUntil(this.wake());
  }

  /**
   * Handles one message from WhatsApp. Returns the rescue chat that must answer it, or null.
   * The connected number can be someone's own, so people who never wrote to the shop get no answer.
   */
  async incoming(message: Extract<Incoming, { kind: 'message' }>): Promise<{ chat: string; link: boolean } | null> {
    const { id, phone, name, text } = message;
    const now = Date.now();
    this.sql.exec('DELETE FROM received WHERE at < ?', now - DAY);
    const orderId = text.match(/\bSH-[2-9A-HJ-NP-Z]{12}\b/i)?.[0].toUpperCase();
    const named = orderId ? this.order(orderId) : null;
    if (!named && !this.rows('SELECT 1 FROM subscribers WHERE phone = ?', phone).length) return null;
    if (this.rows('SELECT 1 FROM received WHERE id = ?', id).length) return null; // Sent to us twice.
    this.sql.exec('INSERT INTO received VALUES (?, ?, ?)', id, phone, now);
    if ((this.rows('SELECT COUNT(*) AS n FROM received WHERE phone = ? AND at > ?', phone, now - 3_600_000)[0].n as number) > REPLIES_AN_HOUR) return null;

    if (named) {
      this.sql.exec('INSERT OR REPLACE INTO subscribers VALUES (?, ?, ?, ?, ?, 0)', phone, named.customer ?? named.id, name, named.id, now);
      await this.say(phone, `Thank you! We will send news about order ${named.id} here. It ${STEP[named.status]}.\n\nYou can ask me for a product, or where your order is. Reply STOP to get no more messages.`);
      return named.chat ? { chat: named.chat, link: true } : null;
    }
    const subscriber = this.rows('SELECT * FROM subscribers WHERE phone = ?', phone)[0];
    const mine = this.ordersSince(0).filter((order) => !order.sample && (order.customer ?? order.id) === subscriber.who).reverse();
    const failed = mine.find((order) => order.status === 'failed' && order.chat);
    const word = text.toLowerCase().replace(/[^\p{L}\p{M} ]/gu, '').trim();
    if (/^(stop|unsubscribe|band karo|बंद करो)$/u.test(word)) {
      this.sql.exec('UPDATE subscribers SET out = 1 WHERE phone = ?', phone);
      this.sql.exec(`UPDATE outbox SET status = 'skipped' WHERE phone = ? AND status = 'queued'`, phone);
      if (failed) return { chat: failed.chat!, link: false }; // The rescue agent confirms it, and stops too.
      await this.say(phone, 'You will get no more messages from us. Send START to get them again.');
      return null;
    }
    if (word === 'start') this.sql.exec('UPDATE subscribers SET out = 0 WHERE phone = ?', phone);
    else if (subscriber.out) return null;
    if (failed) return { chat: failed.chat!, link: false };
    await this.say(phone, await this.assistant(text, word, mine));
    return null;
  }

  /** The shopping assistant on WhatsApp. */
  private async assistant(text: string, word: string, mine: ShopOrder[]): Promise<string> {
    if (!text) return 'I can only read text for now. Please type your message.';
    if (word === 'start') return 'Welcome back! We will send you news about your orders here.';
    const products = this.products().filter(({ hidden, stock }) => !hidden && stock);
    const show = (ids: string[]) => ids.flatMap((id) => products.find((product) => product.id === id) ?? []).slice(0, 3).map(({ id, name, price }) => `*${name}*, ₹${price}\n${this.site()}/#/p/${id}`).join('\n\n');
    if (/\b(order|delivery|parcel|where|kahan|kab|track|status)\b/.test(word) && mine[0]) {
      return mine.slice(0, 3).map((order) => `Order ${order.id} (${order.lines.map(({ id }) => productById(id)!.name).join(', ')}) ${STEP[order.status]}.`).join('\n');
    }
    let found = show(searchProducts(text).map(({ id }) => id));
    if (!found && this.allow('search')) found = show(await chooseProducts(this.env.AI, text, products).catch(() => []));
    return found || 'I can help you find a product, for example “shirts under 800”, or tell you where your order is.';
  }

  receipt({ id, seen }: Extract<Incoming, { kind: 'receipt' }>): void {
    this.sql.exec(`UPDATE outbox SET seen = ? WHERE wa_id = ? AND COALESCE(seen, '') != 'read'`, seen, id);
  }

  private queue(phone: string, text: string, { campaign = null, who = null, image = null }: { campaign?: number | null; who?: string | null; image?: string | null } = {}): void {
    if (!hasGateway(this.env)) return;
    this.sql.exec(`INSERT INTO outbox (campaign, who, phone, text, image, status, due) VALUES (?, ?, ?, ?, ?, 'queued', ?)`, campaign, who, phone, text, image, Date.now());
  }

  /** Sets the alarm for the next message or planned campaign. */
  private async wake(): Promise<void> {
    const now = Date.now();
    const at = (query: string) => this.rows(query)[0].at as number | null;
    const news = at(`SELECT MIN(due) AS at FROM outbox WHERE status = 'queued' AND campaign IS NULL`);
    const offer = at(`SELECT MIN(due) AS at FROM outbox WHERE status = 'queued' AND campaign IS NOT NULL`);
    const plan = at(`SELECT MIN(starts) AS at FROM campaigns WHERE status = 'planned'`);
    const times = [news, plan, offer && Math.max(offer, Number(this.get('next_offer') ?? 0))].filter((time) => time !== null);
    if (times.length) await this.ctx.storage.setAlarm(Math.max(now, Math.min(...times)));
  }

  /** Sends one message at a time: news and replies first, then offers with a pause between them. */
  override async alarm(): Promise<void> {
    const now = Date.now();
    for (const { id } of this.rows(`SELECT id FROM campaigns WHERE status = 'planned' AND starts <= ?`, now)) this.begin(id as number);
    // A message that was being sent when the server stopped may have arrived. It is not sent again.
    this.sql.exec(`UPDATE outbox SET status = 'failed' WHERE status = 'sending'`);
    const next = this.rows(`SELECT * FROM outbox WHERE status = 'queued' AND due <= ? AND (campaign IS NULL OR ? >= ?) ORDER BY campaign IS NOT NULL, id LIMIT 1`, now, now, Number(this.get('next_offer') ?? 0))[0];
    if (next) await this.deliver(next, now);
    await this.wake();
  }

  private async deliver(message: Row, now: number): Promise<void> {
    const finish = (status: string, more = '', ...values: SqlStorageValue[]) => this.sql.exec(`UPDATE outbox SET status = ?${more} WHERE id = ?`, status, ...values, message.id);
    if (message.campaign !== null) {
      const sentToday = this.rows(`SELECT COUNT(*) AS n FROM outbox WHERE campaign IS NOT NULL AND status = 'sent' AND sent_at > ?`, now - DAY)[0].n as number;
      if (sentToday >= OFFERS_A_DAY) return this.set('next_offer', String(now + 3_600_000));
      if (!this.stillWanted(message, now)) return void finish('skipped');
      this.set('next_offer', String(now + OFFER_GAP));
    }
    finish('sending');
    try {
      const id = await send(this.env, message.phone as string, message.text as string, message.image as string | null);
      finish('sent', ', sent_at = ?, wa_id = ?', Date.now(), id);
    } catch (error) {
      const tries = (message.tries as number) + 1;
      console.warn('WhatsApp message not sent:', (error as Error).message);
      const again = tries < TRIES && !(error instanceof GatewayError && error.status === TIMED_OUT);
      finish(again ? 'queued' : 'failed', ', tries = ?, due = ?', tries, Date.now() + tries * 30_000);
    }
  }

  /** Checks again just before sending: the campaign runs, they have not opted out, and they have not bought since. */
  private stillWanted({ campaign, who, phone }: Row, now: number): boolean {
    const running = this.rows(`SELECT at FROM campaigns WHERE id = ? AND status = 'running' AND ends > ?`, campaign, now)[0];
    const wants = this.rows('SELECT 1 FROM subscribers WHERE phone = ? AND out = 0', phone).length > 0;
    return !!running && wants && !this.ordersSince(running.at as number).some((order) => order.customer === who);
  }
}
