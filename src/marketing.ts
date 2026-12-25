/**
 * `Customers` plus everything about offers: coupons, campaigns that a person approves, and the messages that carry them.
 *
 * Who gets what: a sample customer never gets anything, a shopper sees an offer in the shop,
 * WhatsApp is only for people who wrote to the shop first, and email only for people who agreed and confirmed their address.
 */

import { chooseProducts } from './advice.ts';
import { productById, searchProducts, type CartLine } from './catalogue.ts';
import type { Details } from './contacts.ts';
import { Customers, randomLetters, type Visit } from './customers.ts';
import type { Env } from './desk.ts';
import { couponOff, fill, GROUPS, messageProblem, productFor, safePercent, type Group, type Person } from './growth.ts';
import { emailWords, languageOf, lastDay, whatsappText } from './messages.ts';
import { afterQuiet, boughtFrom, cameBack, controlGroup, fitPercent, ideaRests, intent, LEFT_OUT, leftOut, mayWrite, nextStep, readRules, reason, RULES, stepsOf, verdict, type LeftOut, type PersonOffer, type Rules, type Step, type Why } from './offers.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';
import { statement, type Costs } from './profit.ts';
import { DAY, type Checkout, type Discount, type Row } from './shop.ts';
import { GatewayError, send, TIMED_OUT, type Incoming } from './whatsapp.ts';

/** Nobody gets more than one offer in this time. */
const REST_BETWEEN_OFFERS = 7 * DAY;
/** Offers go out slowly, because WhatsApp blocks numbers that send in bulk, and mail servers do not like it either. */
const GAP = { whatsapp: 8000, email: 3000 };
const TRIES = 3;
const REPLIES_AN_HOUR = 30;
const MOST_PERCENT = 50;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY, percent INTEGER, ends INTEGER, active INTEGER, campaign INTEGER);
CREATE TABLE IF NOT EXISTS coupon_uses (code TEXT, who TEXT, order_id TEXT, PRIMARY KEY (code, who));
CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY, grp TEXT, status TEXT, percent INTEGER, code TEXT, message TEXT, whatsapp INTEGER, starts INTEGER, ends INTEGER, at INTEGER);
CREATE TABLE IF NOT EXISTS offers (campaign INTEGER, who TEXT, name TEXT, product TEXT, text TEXT, sample INTEGER, at INTEGER, seen_at INTEGER, PRIMARY KEY (campaign, who));
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, campaign INTEGER, who TEXT, phone TEXT, text TEXT, image TEXT, status TEXT, tries INTEGER DEFAULT 0, due INTEGER, sent_at INTEGER, wa_id TEXT, seen TEXT);
CREATE INDEX IF NOT EXISTS outbox_status ON outbox (status, due);
CREATE INDEX IF NOT EXISTS outbox_campaign ON outbox (campaign, who);
CREATE INDEX IF NOT EXISTS outbox_wa ON outbox (wa_id);
CREATE TABLE IF NOT EXISTS received (id TEXT PRIMARY KEY, phone TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS proposals (id INTEGER PRIMARY KEY, grp TEXT, input TEXT, by TEXT, app TEXT, at INTEGER, state TEXT, decided_by TEXT);
`;
/** The live shop has these tables already, so newer columns are added one by one. */
const NEW_COLUMNS: Record<string, string[]> = {
  coupons: ['who TEXT'],
  campaigns: ['email INTEGER', 'made_by TEXT', 'app TEXT', 'approved_by TEXT'],
  offers: ['code TEXT', 'percent INTEGER', 'reason TEXT', 'held INTEGER', 'opened_at INTEGER'],
  outbox: [`channel TEXT DEFAULT 'whatsapp'`],
  proposals: ['why TEXT', 'note TEXT', 'decided_at INTEGER'],
};

/** What a subscriber hears when their order moves. */
const NEWS: Partial<Record<OrderStatus, string>> = {
  packed: 'is packed and waiting for the courier.', shipped: 'is out for delivery.', delivered: 'was delivered. Thank you for shopping with us!',
  cancelled: 'is cancelled. You have nothing to pay when it was cash on delivery.', returned: 'is going back to the shop.',
};
const STEP: Record<OrderStatus, string> = { new: 'is waiting to be packed', packed: 'is packed', shipped: 'is out for delivery', delivered: 'was delivered', failed: 'could not be delivered yet', returned: 'went back to the shop', cancelled: 'was cancelled' };

const MADE_UP_MOST = 100;

export interface CampaignInput {
  group: Group;
  /** One discount for all, never above what is safe for the person's product. Without it, everyone gets the discount that fits them. */
  percent?: number;
  message: string;
  whatsapp: boolean;
  email: boolean;
  days: number;
  starts?: number;
  /** Only these people. Without it, everyone in the group who can get an offer. */
  people?: string[];
  /** What the merchant changed for one person. */
  own?: Record<string, { percent?: number; message?: string }>;
}
/** With the browser number, which stays on the server. */
type Known = PersonOffer & { who: string };
const withoutNumber = <T extends { who: string }>({ who, ...one }: T) => one;
export type Decision = { yes: true; people?: string[] } | { yes: false; why: Why; note: string };

export class Marketing extends Customers {
  /** What a parcel costs. It is in stock.ts. */
  protected declare costs: () => Costs;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      const known = this.rows(`SELECT name FROM pragma_table_info('${table}')`).map(({ name }) => name);
      for (const column of columns) if (!known.includes(column.split(' ')[0])) this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
    }
    this.jobs.push({ next: () => this.nextMessage(), run: (now) => this.sendNext(now) });
  }

  protected site = () => this.get('site') ?? '';

  /** Links in messages need the shop's address. */
  setSite(site: string): void {
    if (this.get('site') !== site) this.set('site', site);
  }

  // Offers and coupons in the shop

  /** The offer this browser should see in the shop, or null. */
  offer(who: string): { text: string; product: string; code: string; percent: number } | null {
    if (this.offerRules().stopped) return null;
    const row = this.rows(`SELECT o.*, COALESCE(o.code, c.code) AS code, COALESCE(o.percent, c.percent) AS percent, o.code IS NULL AS shared FROM offers o JOIN campaigns c ON c.id = o.campaign
      WHERE o.who = ? AND o.held IS NOT 1 AND c.status = 'running' AND c.ends > ? ORDER BY o.at DESC LIMIT 1`, who, Date.now())[0];
    if (!row || this.used(row.code as string, row.shared ? { who } : undefined) || this.boughtSince(row.at as number, who)) return null;
    if (!row.seen_at) this.sql.exec('UPDATE offers SET seen_at = ? WHERE campaign = ? AND who = ?', Date.now(), row.campaign, who);
    return { text: row.text as string, product: row.product as string, code: row.code as string, percent: row.percent as number };
  }

  private boughtSince = (at: number, who: string) => this.ordersSince(at).some(({ customer, status }) => customer === who && status !== 'cancelled');

  /** Looking at the product of an offer counts as opening it. */
  override visit(who: string, visit: Visit, visitor?: string): boolean {
    if (!super.visit(who, visit, visitor)) return false;
    if (visit.product) this.sql.exec(`UPDATE offers SET opened_at = ? WHERE who = ? AND product = ? AND seen_at IS NOT NULL AND opened_at IS NULL`, Date.now(), who, visit.product);
    return true;
  }

  /** The page behind the link in a message. `person` is false for programs that only look at links. */
  openOffer(code: string, person: boolean): string {
    const row = this.rows('SELECT product FROM offers WHERE code = ?', code)[0];
    if (row && person) this.opened(code);
    return row ? `/#/offer/${code}/${row.product}` : '/';
  }
  private opened(code: string): void {
    this.sql.exec('UPDATE offers SET opened_at = ? WHERE code = ? AND opened_at IS NULL', Date.now(), code);
  }

  /** Checks a code for this cart. Returns the problem as text. */
  tryCoupon(code: string, lines: CartLine[], who: string, visitor?: string): (Discount & { discount: number; without: string[] }) | string {
    if (!this.allow('coupon', visitor)) return 'Too many tries this hour. Please try later.';
    const found = this.coupon(code, who);
    if (typeof found === 'string') return found;
    this.opened(found.code);
    const products = this.products();
    const items = lines.flatMap(({ id, qty }) => {
      const product = products.find((one) => one.id === id);
      return product && Number.isInteger(qty) && qty > 0 ? [{ product, qty: Math.min(qty, 5) }] : [];
    });
    const off = couponOff(found.percent, items);
    return off.discount ? { ...found, ...off } : 'This code does not work for these products.';
  }

  /**
   * Every person in a campaign gets a code of their own, because the discount fits the person. It works once, on any phone or computer,
   * since a message is often opened on another one. The shop's own codes work once for each shopper. No code sells below the safe price: `couponOff` checks every product again.
   */
  private coupon(typed: string, who: string, contact: Pick<Details, 'phone' | 'email'> | null = this.contact(who)): Discount | string {
    const row = this.rows('SELECT * FROM coupons WHERE code = ?', typed.trim().toUpperCase().slice(0, 30))[0];
    if (!row || !row.active) return 'We do not know this code.';
    if ((row.ends as number) < Date.now()) return 'This code has ended.';
    if (this.used(row.code as string, row.who ? undefined : { who, ...contact })) return 'You have used this code already.';
    return { code: row.code as string, percent: row.percent as number };
  }
  /** Without `by`, any use counts. A private window has another browser number, but the phone number or email of the order is the same. */
  private used(code: string, by?: { who: string; phone?: string | null; email?: string | null }): boolean {
    return this.rows('SELECT * FROM coupon_uses WHERE code = ?', code).some(({ who, order_id }) => {
      const to = this.order(order_id as string)?.to;
      return !by || who === by.who || (!!by.phone && to?.phone === by.phone) || (!!by.email && to?.email === by.email);
    });
  }

  /** An order with an optional coupon code. */
  checkout(lines: CartLine[], who: string, code?: string, details?: Checkout, visitor?: string): ShopOrder | string {
    const before = this.orderWithKey(details?.key);
    if (before) return before;
    const coupon = code ? this.coupon(code, who, details) : undefined;
    if (typeof coupon === 'string') return coupon;
    const order = this.placeOrder(lines, who, coupon, details, visitor);
    if (typeof order === 'string') return order;
    if (order.coupon) {
      this.opened(order.coupon);
      this.sql.exec('INSERT OR IGNORE INTO coupon_uses VALUES (?, ?, ?)', order.coupon, who, order.id);
      if (this.rows('SELECT 1 FROM coupons WHERE code = ? AND campaign IS NOT NULL', order.coupon).length) this.tell({ title: `An offer brought an order for ₹${order.total.toLocaleString('en-IN')}`, detail: 'See what your campaigns bring.', link: 'campaigns/results', tone: 'good' });
    }
    this.sql.exec('DELETE FROM carts WHERE who = ?', who);
    for (const { id } of order.lines) this.track(who, 'order', { product: id });
    return order;
  }

  /** The codes that work for everyone. Codes made for one person are part of their campaign. */
  coupons() {
    return this.rows('SELECT c.*, (SELECT COUNT(*) FROM coupon_uses u WHERE u.code = c.code) AS uses FROM coupons c WHERE c.who IS NULL ORDER BY c.ends DESC LIMIT 100')
      .map((row) => ({ code: row.code as string, percent: row.percent as number, ends: row.ends as number, active: !!row.active && (row.ends as number) > Date.now(), campaign: row.campaign as number | null, uses: row.uses as number }));
  }

  /** Returns the problem as text, or null. */
  addCoupon(code: string, percent: number, days: number): string | null {
    if (this.rows('SELECT 1 FROM coupons WHERE code = ?', code).length) return 'This code exists already.';
    const works = this.products().filter((product) => !product.hidden && safePercent(product) >= percent).length;
    if (!works) return `${percent}% is too much. It would lose money on every product.`;
    this.sql.exec('INSERT INTO coupons (code, percent, ends, active) VALUES (?, ?, ?, 1)', code, percent, Date.now() + days * DAY);
    return null;
  }

  endCoupon(code: string): void {
    this.sql.exec('UPDATE coupons SET active = 0 WHERE code = ? AND campaign IS NULL', code);
  }

  // Who can get an offer

  /** Everyone in a group with the offer that fits them, and those who left something and then ordered without one. */
  private offersNow(everyone: Person[]): { list: Known[]; bought: { id: string; name: string; group: Group }[] } {
    const now = Date.now();
    const products = this.products();
    const sold = this.sold();
    const steps = this.steps();
    const reach = this.waysTo();
    const resting = new Set(this.rows(`SELECT o.who FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE c.status IN ('planned', 'running')
      OR (o.at > ? AND (o.seen_at IS NOT NULL OR EXISTS (SELECT 1 FROM outbox m WHERE m.campaign = o.campaign AND m.who = o.who AND m.status = 'sent')))`, now - REST_BETWEEN_OFFERS).map(({ who }) => who as string));
    // A campaign writes a row for each person, so made-up people fill a group only up to a hundred. Those who came last stay.
    const crowds = new Map<Group, number>();
    const invited = [...everyone].sort((a, b) => b.last - a.last).filter(({ sample, group }) => {
      if (!sample || !group) return true;
      crowds.set(group, (crowds.get(group) ?? 0) + 1);
      return crowds.get(group)! <= MADE_UP_MOST;
    });
    const list = invited.flatMap((person): Known[] => {
      const { id, name, city, sample, group, cart, orders } = person;
      if (!group) return [];
      const mine = stepsOf(person, steps.get(id) ?? []);
      const product = productFor(person, products, sold);
      const { percent, safe, how } = product ? fitPercent(group, product, { back: cameBack(mine, product.id), bought: orders > 0 }) : { percent: 0, safe: 0, how: [] };
      const { channels, out } = reach(person, mine);
      return [{
        who: id, id: this.keyOf(id), name, city, sample, group, percent, safe: Math.min(safe, MOST_PERCENT), how, channels,
        reason: reason(person, mine, product, now), intent: intent(person, mine, now),
        product: product && { id: product.id, name: product.name, price: product.price, cost: product.cost },
        worth: cart ? cart.lines.reduce((sum, line) => sum + line.qty * (products.find((one) => one.id === line.id)?.price ?? 0), 0) : group === 'interested' ? product?.price ?? 0 : 0,
        blocked: leftOut({ resting: resting.has(id), out, channels, product, percent }),
      }];
    });
    const bought = everyone.flatMap(({ id, name, sample, group: current }) => {
      const group = sample ? null : boughtFrom(steps.get(id) ?? [], now);
      return group && group !== current ? [{ id: this.keyOf(id), name, group }] : [];
    });
    return { list, bought };
  }

  /** One suggestion for each group. It has counts only, because AI apps read it too. */
  suggestions() {
    const { list } = this.offersNow(this.everyone());
    return (Object.keys(GROUPS) as Group[]).map((group) => {
      const all = list.filter((one) => one.group === group);
      const ready = all.filter(({ blocked }) => !blocked);
      const real = ready.filter(({ sample }) => !sample);
      const percents = ready.map(({ percent }) => percent);
      const worth = all.reduce((sum, one) => sum + one.worth, 0);
      const no = this.lastNo(group);
      return {
        group, name: GROUPS[group].name, about: GROUPS[group].about, message: GROUPS[group].message,
        people: all.length, ready: ready.length, real: real.length,
        whatsapp: real.filter(({ channels }) => channels.includes('whatsapp')).length, email: real.filter(({ channels }) => channels.includes('email')).length,
        /** Rupees in carts, and the same with the products that lookers want. */
        waiting: group === 'interested' ? 0 : worth, worth,
        /** The discounts that fit, from the smallest to the biggest, and the most that is safe for anyone. */
        least: Math.min(...percents, percents[0] ?? 0), percent: Math.max(0, ...percents), most: Math.max(0, ...ready.map(({ safe }) => safe)),
        rests: ideaRests(no, Math.max(0, ...percents), Date.now()),
      };
    });
  }

  /** Everyone in a group by name: who can get an offer, best chance first, and who is left out and why. */
  async audience(group: Group) {
    const { list, bought } = this.offersNow(await this.withKeys());
    const members = list.filter((one) => one.group === group);
    const rows = members.filter(({ blocked }) => !blocked).sort((a, b) => Number(a.sample) - Number(b.sample) || b.intent.score - a.intent.score);
    const without = (Object.keys(LEFT_OUT) as LeftOut[]).map((why) => ({
      why, ...LEFT_OUT[why],
      people: (why === 'bought' ? bought.filter((one) => one.group === group) : why === 'sample' ? rows.filter(({ sample }) => sample) : members.filter(({ blocked }) => blocked === why)).map(({ id, name }) => ({ id, name })),
    }));
    return { group, name: GROUPS[group].name, about: GROUPS[group].about, rows: rows.map(withoutNumber), out: without.filter(({ people }) => people.length) };
  }

  /** The people who would get this campaign now, each with their final discount and message. Returns the problem as text. */
  private plan({ group, percent, message, people, own = {} }: CampaignInput, everyone: Person[]) {
    const wrong = [message, ...Object.values(own).flatMap((change) => change.message ?? [])].map(messageProblem).find(Boolean);
    if (wrong) return wrong;
    const ready = this.offersNow(everyone).list.filter((one) => one.group === group && !one.blocked && (!people || people.includes(one.id)));
    if (!ready.length) return 'Nobody in this group can get an offer now. Everyone gets one offer a week at most.';
    const most = Math.max(...ready.map(({ safe }) => safe));
    if (percent && percent > most) return `${percent}% is too much. More than ${most}% would leave you too little on one of the products.`;
    return ready.map((one) => ({ ...one, product: one.product!, percent: Math.min(own[one.id]?.percent ?? percent ?? one.percent, one.safe), message: own[one.id]?.message ?? message }))
      .sort((a, b) => Number(a.sample) - Number(b.sample) || b.intent.score - a.intent.score);
  }

  // Campaigns that wait for approval

  /** Saves a campaign without starting it. Returns the problem as text. */
  async propose(input: CampaignInput, by: string, app: string | null): Promise<{ id: number } | string> {
    const list = this.plan(input, await this.withKeys());
    if (typeof list === 'string') return list;
    const top = Math.max(...list.map(({ percent }) => percent));
    // A person may try the idea again, an AI app has to wait.
    const rests = app && ideaRests(this.lastNo(input.group), top, Date.now());
    if (rests) return rests;
    this.sql.exec(`UPDATE proposals SET state = 'replaced' WHERE state = 'waiting' AND grp = ?`, input.group);
    return { id: this.rows(`INSERT INTO proposals (grp, input, by, app, at, state) VALUES (?, ?, ?, ?, ?, 'waiting') RETURNING id`, input.group, JSON.stringify({ ...input, top, count: list.length }), by, app, Date.now())[0].id as number };
  }

  private proposalInput = (id: number) => JSON.parse(this.rows('SELECT input FROM proposals WHERE id = ?', id)[0].input as string) as CampaignInput;

  /** The last ideas, newest first, without names. `percent` is the biggest discount that someone gets. */
  proposals() {
    return this.rows('SELECT * FROM proposals ORDER BY id DESC LIMIT 30').map((row) => {
      const { people, own, top, count, email, ...input } = JSON.parse(row.input as string) as CampaignInput & { top?: number; count?: number };
      return {
        id: row.id as number, ...input, percent: top ?? input.percent!, fitted: !input.percent, email: !!email, people: count ?? null, chosen: !!people,
        by: row.by as string, app: row.app as string | null, at: row.at as number, state: row.state as string,
        decidedBy: row.decided_by as string | null, decidedAt: row.decided_at as number | null, why: row.why as Why | null, note: row.note as string | null,
      };
    });
  }

  /** One idea with its people as they are now. */
  async proposal(id: number) {
    const found = this.proposals().find((one) => one.id === id);
    if (!found) return null;
    const list = found.state === 'waiting' ? this.plan(this.proposalInput(id), await this.withKeys()) : [];
    return { ...found, own: this.proposalInput(id).own ?? {}, rows: typeof list === 'string' ? [] : list.map(withoutNumber), problem: typeof list === 'string' ? list : null };
  }

  /** The last time someone said no to a group. */
  private lastNo(group: Group): { at: number; why: Why; percent: number } | null {
    const row = this.rows(`SELECT * FROM proposals WHERE grp = ? AND state = 'rejected' ORDER BY id DESC LIMIT 1`, group)[0];
    if (!row) return null;
    const { top, percent } = JSON.parse(row.input as string) as CampaignInput & { top?: number };
    return { at: (row.decided_at ?? row.at) as number, why: (row.why ?? 'other') as Why, percent: top ?? percent ?? 0 };
  }

  /** Starting it checks the customers and the discounts again. */
  /** `inShop`: nothing goes out by WhatsApp or email. */
  async decide(id: number, decision: Decision, name: string, inShop = false): Promise<{ id: number } | string> {
    const everyone = await this.withKeys();
    // From here on nothing waits, so two clicks cannot start it twice.
    const waiting = this.proposals().find((one) => one.id === id && one.state === 'waiting');
    if (!waiting) return 'This proposal was decided already.';
    const input = this.proposalInput(id);
    const made = decision.yes ? this.start({ ...input, people: decision.people ?? input.people, ...(inShop && { whatsapp: false, email: false }) }, { by: waiting.by, app: waiting.app, approved: name }, everyone) : { id };
    if (typeof made === 'string') return made;
    this.sql.exec('UPDATE proposals SET state = ?, decided_by = ?, decided_at = ?, why = ?, note = ? WHERE id = ?', decision.yes ? 'approved' : 'rejected', name, Date.now(), decision.yes ? null : decision.why, decision.yes ? null : decision.note, id);
    await this.wake();
    return made;
  }

  // Campaigns

  /** A person has read and approved it. It starts now, or at the chosen time. `idea` is the waiting campaign that they changed first. */
  async startCampaign(input: CampaignInput, { idea, ...made }: { by: string; app?: string | null; idea?: number }): Promise<{ id: number } | string> {
    const started = this.start(input, made, await this.withKeys());
    if (idea && typeof started !== 'string') this.sql.exec(`UPDATE proposals SET state = 'replaced' WHERE id = ? AND state = 'waiting'`, idea);
    await this.wake();
    return started;
  }

  private start(input: CampaignInput, { by, app = null, approved = by }: { by: string; app?: string | null; approved?: string }, everyone: Person[]): { id: number } | string {
    const { group, percent, message, whatsapp, email, starts, days } = input;
    const rules = this.offerRules();
    if (rules.stopped) return 'You have stopped all offers. Allow them again first.';
    if (whatsapp && !this.shopPhone()) return 'Connect WhatsApp first, or send the offer in the shop only.';
    if (email && !this.mailReady()) return 'Connect your email first, or switch email off for this offer.';
    const list = this.plan(input, everyone);
    if (typeof list === 'string') return list;
    const now = Date.now();
    const begins = Math.max(now, starts ?? now);
    const ends = begins + days * DAY;
    const id = this.rows(`INSERT INTO campaigns (grp, status, percent, message, whatsapp, email, starts, ends, at, made_by, app, approved_by) VALUES (?, 'planned', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      group, percent ?? null, message, whatsapp ? 1 : 0, email ? 1 : 0, begins, ends, now, by, app, approved)[0].id as number;
    const held = rules.control ? controlGroup(id, list.filter(({ sample }) => !sample).map(({ who }) => who)) : new Set<string>();
    for (const one of list) {
      const code = `${GROUPS[group].code}-${randomLetters(6)}`;
      const text = fill(one.message, { name: one.name, product: one.product.name, offer: `${one.percent}%`, code, until: lastDay(ends, languageOf(one.message)) });
      this.sql.exec('INSERT INTO offers (campaign, who, name, product, text, sample, at, code, percent, reason, held) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, one.who, one.name, one.product.id, text, one.sample ? 1 : 0, begins, code, one.percent, one.reason, held.has(one.who) ? 1 : 0);
      if (!one.sample && !held.has(one.who)) this.sql.exec('INSERT INTO coupons (code, percent, ends, active, campaign, who) VALUES (?, ?, ?, 1, ?, ?)', code, one.percent, ends, id, one.who);
    }
    if (begins <= now) this.begin(id, now);
    return { id };
  }

  /** Puts the messages in the queue. Who has both gets WhatsApp first, and the email a day later if they did not open the offer. */
  private begin(id: number, now: number): void {
    const campaign = this.rows('SELECT * FROM campaigns WHERE id = ?', id)[0];
    this.sql.exec(`UPDATE campaigns SET status = 'running' WHERE id = ?`, id);
    const phones = this.subscribers();
    for (const { who, text, product, code } of this.rows('SELECT * FROM offers WHERE campaign = ? AND sample = 0 AND held IS NOT 1', id)) {
      // Campaigns from before everyone had a code of their own have one for all.
      const link = code ? `o/${code}` : `#/offer/${campaign.code}/${product}`;
      const phone = campaign.whatsapp ? phones.get(who as string) : undefined;
      if (phone) this.queue(phone, whatsappText(text as string, `${this.site()}/${link}`), { campaign: id, who: who as string, image: `${this.site()}/photos/${product}-800.webp` });
      if (campaign.email && this.mailFor(who as string)) this.sql.exec(`INSERT INTO outbox (campaign, who, text, status, due, channel) VALUES (?, ?, ?, 'queued', ?, 'email')`, id, who, text, phone ? now + DAY : now);
    }
  }

  async stopCampaign(id: number): Promise<boolean> {
    if (!this.sql.exec(`UPDATE campaigns SET status = 'stopped' WHERE id = ? AND status IN ('planned', 'running') RETURNING id`, id).toArray().length) return false;
    this.sql.exec('UPDATE coupons SET active = 0 WHERE campaign = ?', id);
    this.sql.exec(`UPDATE outbox SET status = 'skipped' WHERE campaign = ? AND status = 'queued'`, id);
    return true;
  }

  /** What happened to each person of a campaign. An order counts when they used their code, or ordered while it ran. */
  private outcome(campaign: Row, orders: ShopOrder[]) {
    const mine = orders.filter(({ sample, status, at }) => !sample && status !== 'cancelled' && at >= (campaign.starts as number) && at <= (campaign.ends as number));
    const letters = this.rows('SELECT who, channel, status, seen FROM outbox WHERE campaign = ?', campaign.id);
    return this.rows('SELECT * FROM offers WHERE campaign = ? ORDER BY sample, held, name', campaign.id).map((row) => {
      const sent = letters.filter(({ who }) => who === row.who);
      const code = (row.code ?? campaign.code) as string;
      return {
        who: row.who as string, name: row.name as string, sample: !!row.sample, held: !!row.held, product: row.product as string, percent: (row.percent ?? campaign.percent) as number, reason: row.reason as string | null, text: row.text as string,
        seen: !!row.seen_at, opened: !!row.opened_at,
        messages: sent.map(({ channel, status, seen }) => ({ channel: channel as 'whatsapp' | 'email', status: status as string, seen: seen as string | null })),
        reached: !!row.seen_at || sent.some(({ status }) => status === 'sent'),
        ordered: mine.some((order) => order.customer === row.who || (!!row.code && order.coupon === code)),
      };
    });
  }

  campaigns() {
    const now = Date.now();
    this.sql.exec(`UPDATE campaigns SET status = 'ended' WHERE status = 'running' AND ends < ?`, now);
    const [products, costs] = [this.products(), this.costs()];
    const orders = this.ordersSince(0);
    const codes = new Map(this.rows('SELECT code, campaign FROM coupons WHERE campaign IS NOT NULL').map(({ code, campaign }) => [code as string, campaign as number]));
    return this.rows('SELECT * FROM campaigns ORDER BY id DESC LIMIT 50').map((row) => {
      const people = this.outcome(row, orders);
      const given = people.filter(({ sample, held }) => !sample && !held);
      const held = people.filter((one) => one.held);
      const sent = given.flatMap(({ messages }) => messages);
      const sold = orders.filter(({ coupon }) => coupon && codes.get(coupon) === row.id);
      const { total } = statement(sold, products, costs, 0);
      const buyers = given.filter(({ ordered }) => ordered).length;
      const heldBuyers = held.filter(({ ordered }) => ordered).length;
      const percents = people.map(({ percent }) => percent);
      return {
        id: row.id as number, group: row.grp as Group, status: row.status as string, least: Math.min(...percents), percent: Math.max(...percents), message: row.message as string,
        whatsapp: !!row.whatsapp, email: !!row.email, starts: row.starts as number, ends: row.ends as number,
        by: row.made_by as string | null, app: row.app as string | null, approvedBy: row.approved_by as string | null,
        people: people.length, samples: people.filter(({ sample }) => sample).length, given: given.length, held: held.length,
        seen: given.filter(({ seen }) => seen).length,
        sent: { whatsapp: sent.filter(({ channel, status }) => channel === 'whatsapp' && status === 'sent').length, email: sent.filter(({ channel, status }) => channel === 'email' && status === 'sent').length },
        delivered: sent.filter(({ seen }) => seen === 'delivered' || seen === 'read').length, waiting: sent.filter(({ status }) => status === 'queued').length, failed: sent.filter(({ status }) => status === 'failed').length, skipped: sent.filter(({ status }) => status === 'skipped').length,
        reached: given.filter(({ reached }) => reached).length, opened: given.filter(({ opened }) => opened).length, buyers, heldBuyers,
        orders: total.orders - total.cancelled - total.returns, sales: total.sales, discounts: total.discounts, profit: total.profit,
        verdict: verdict({ people: given.length, buyers, held: held.length, heldBuyers, profit: total.profit, over: row.status === 'ended' || row.status === 'stopped' }),
      };
    });
  }

  /** The people of one campaign by name, and what each of them did. */
  async campaignPeople(id: number) {
    const campaign = this.rows('SELECT * FROM campaigns WHERE id = ?', id)[0];
    if (!campaign) return null;
    const people = this.outcome(campaign, this.ordersSince(campaign.starts as number));
    await this.makeKeys(people.map(({ who }) => who));
    return people.map((one) => ({ id: this.keyOf(one.who), ...withoutNumber(one) }));
  }

  offerRules(): Rules {
    return { ...RULES, ...(JSON.parse(this.get('offer_rules') ?? '{}') as Partial<Rules>) };
  }
  /** Returns the new rules, or the problem as text. */
  async setRules(change: Record<string, unknown>): Promise<Rules | string> {
    const rules = readRules(change, this.offerRules());
    if (typeof rules === 'string') return rules;
    this.set('offer_rules', JSON.stringify(rules));
    await this.wake();
    return rules;
  }

  // One customer

  /** Everything about one customer but their contact details. `key` can also be the browser number of an order. */
  async customer(key: string) {
    const everyone = await this.withKeys();
    const person = everyone.find(({ id }) => this.keyOf(id) === key || id === key);
    if (!person) return null;
    const { id } = person;
    const now = Date.now();
    const events = this.events(90).filter(({ who }) => who === id);
    const steps = stepsOf(person, events);
    const offer = this.offersNow(everyone).list.find(({ who }) => who === id) ?? null;
    const orders = this.ordersSince(0).filter((order) => (order.customer ?? order.id) === id).reverse();
    const reviews = this.rows('SELECT product, stars, text, at FROM reviews WHERE who = ?', id);
    const nameOf = (product: string | null) => productById(product ?? '')?.name ?? 'product';
    const stars = (count: number) => `${count} ${count === 1 ? 'star' : 'stars'}`;
    const items = [
      ...steps.flatMap((step: Step & { text?: string | null; found?: number | null }) => {
        const title = { visit: 'Opened the shop', view: `Looked at the ${nameOf(step.product)}`, search: `Searched for “${step.text}”`, cart: `Added the ${nameOf(step.product)} to the cart`, checkout: 'Reached checkout', order: '' }[step.kind];
        return title ? [{ at: step.at, kind: step.kind as string, title, detail: step.kind === 'search' && step.found === 0 ? 'Found nothing' : '' }] : [];
      }),
      ...orders.map((order) => ({ at: order.at, kind: 'order', title: `Ordered the ${nameOf(order.lines[0].id)}${order.lines.length > 1 ? ` and ${order.lines.length - 1} more` : ''} for ₹${order.total.toLocaleString('en-IN')}`, detail: `It ${STEP[order.status]}.`, link: `orders/${order.id}` })),
      ...this.rows(`SELECT o.*, c.status FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE o.who = ? AND o.held IS NOT 1 AND c.status != 'planned' ORDER BY o.at DESC LIMIT 20`, id).map((row) => ({ at: row.at as number, kind: 'offer', title: `Got an offer for the ${nameOf(row.product as string)}`, detail: row.text as string })),
      ...this.rows('SELECT * FROM outbox WHERE who = ? OR phone IN (SELECT phone FROM subscribers WHERE who = ?) ORDER BY id DESC LIMIT 30', id, id).map((row) => ({ at: (row.sent_at ?? row.due) as number, kind: 'message', title: `${row.channel === 'email' ? 'Email' : 'WhatsApp message'} ${row.status === 'sent' ? row.seen ?? 'sent' : row.status === 'queued' ? 'is waiting' : 'not sent'}`, detail: row.text as string })),
      ...reviews.map((row) => ({ at: row.at as number, kind: 'review', title: `Gave the ${nameOf(row.product as string)} ${stars(row.stars as number)}`, detail: row.text as string })),
    ].sort((a, b) => a.at - b.at).reverse();
    // The same step again on the same day is one line.
    const timeline: ((typeof items)[number] & { times: number })[] = [];
    for (const item of items) {
      const before = timeline.at(-1);
      if (before?.title === item.title && before.at - item.at < DAY) before.times++;
      else timeline.push({ ...item, times: 1 });
    }
    const likes = new Map<string, { bought: number; cart: number; views: number }>();
    const like = (product: string | null, what: 'bought' | 'cart' | 'views') => {
      if (!product || !productById(product)) return;
      const one = likes.get(product) ?? { bought: 0, cart: 0, views: 0 };
      one[what]++;
      likes.set(product, one);
    };
    for (const { kind, product } of steps) if (kind === 'view' || kind === 'cart') like(product, kind === 'view' ? 'views' : 'cart');
    for (const { lines } of orders) for (const { id: product } of lines) like(product, 'bought');
    const prices = new Map(this.products().map(({ id: product, price }) => [product, price]));
    const { channels, out } = this.waysTo()(person, steps);
    const { name, city, sample, group, orders: count, spent, last } = person;
    return {
      id: this.keyOf(id), name, city, sample, group, orders: count, spent, last, channels, out, intent: intent(person, steps, now), reason: offer?.reason ?? null,
      returned: orders.filter(({ status }) => status === 'returned').length,
      next: nextStep(offer, orders.some(({ status }) => status === 'failed')),
      cart: person.cart?.lines.map(({ id: product, qty }) => ({ id: product, name: nameOf(product), qty })) ?? [],
      likes: [...likes].map(([product, one]) => ({ id: product, name: nameOf(product), price: prices.get(product) ?? 0, ...one })).sort((a, b) => b.bought * 3 + b.cart * 2 + b.views - (a.bought * 3 + a.cart * 2 + a.views)).slice(0, 4),
      timeline: timeline.slice(0, 60),
      list: orders.slice(0, 20).map(({ id: order, at, total, status }) => ({ id: order, at, total, status })),
    };
  }

  // WhatsApp

  whatsappCounts() {
    const count = (query: string) => this.rows(query)[0].n as number;
    return {
      subscribers: count('SELECT COUNT(*) AS n FROM subscribers WHERE out = 0'),
      out: count('SELECT COUNT(*) AS n FROM subscribers WHERE out = 1'),
      messages: this.rows(`SELECT id, campaign, text, status, seen, COALESCE(sent_at, due) AS at FROM outbox WHERE channel = 'whatsapp' ORDER BY id DESC LIMIT 30`).map((row) => ({ id: row.id as number, offer: !!row.campaign, text: row.text as string, status: row.status as string, seen: row.seen as string | null, at: row.at as number })),
    };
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
    super.moved(order);
    if (order.status === 'cancelled') this.sql.exec('DELETE FROM coupon_uses WHERE order_id = ?', order.id); // The code can be used again.
    if (order.sample || !NEWS[order.status]) return;
    const phone = this.subscribers().get(order.customer ?? order.id);
    if (!phone) return;
    this.queue(phone, `Your order ${order.id} ${NEWS[order.status]}`);
    this.ctx.waitUntil(this.wake());
  }

  /**
   * Handles one message from WhatsApp. Returns the rescue chat that must answer it, or null.
   * The connected number can be someone's own, so people who never wrote to the shop get no answer.
   * They join with an order number, or with the code that the shop shows them.
   */
  async incoming(message: Extract<Incoming, { kind: 'message' }>): Promise<{ chat: string; link: boolean } | null> {
    const { id, phone, name, text } = message;
    const now = Date.now();
    this.sql.exec('DELETE FROM received WHERE at < ?', now - DAY);
    const orderId = text.match(/\bSH-[2-9A-HJ-NP-Z]{12}\b/i)?.[0].toUpperCase();
    const named = orderId ? this.order(orderId) : null;
    const joined = this.rows('SELECT who FROM joins WHERE code = ?', text.match(/\bJOIN-[2-9A-HJ-NP-Z]{6}\b/i)?.[0].toUpperCase() ?? '')[0]?.who as string | undefined;
    if (!named && !joined && !this.rows('SELECT 1 FROM subscribers WHERE phone = ?', phone).length) return null;
    if (this.rows('SELECT 1 FROM received WHERE id = ?', id).length) return null; // Sent to us twice.
    this.sql.exec('INSERT INTO received VALUES (?, ?, ?)', id, phone, now);
    if ((this.rows('SELECT COUNT(*) AS n FROM received WHERE phone = ? AND at > ?', phone, now - 3_600_000)[0].n as number) > REPLIES_AN_HOUR) return null;

    const subscribe = (who: string, order: string | null) => this.sql.exec('INSERT OR REPLACE INTO subscribers (phone, who, name, order_id, at, out) VALUES (?, ?, ?, ?, ?, 0)', phone, who, name, order, now);
    if (named) {
      subscribe(named.customer ?? named.id, named.id);
      await this.say(phone, `Thank you! We will send news about order ${named.id} here. It ${STEP[named.status]}.\n\nYou can ask me for a product, or where your order is. Reply STOP to get no more messages.`);
      return named.chat ? { chat: named.chat, link: true } : null;
    }
    if (joined) {
      subscribe(joined, null);
      await this.say(phone, 'Welcome to Shopi! You will get news about your orders here, and an offer now and then.\n\nYou can ask me for a product at any time. Reply STOP to get no more messages.');
      return null;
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

  protected queue(phone: string, text: string, { campaign = null, who = null, image = null }: { campaign?: number | null; who?: string | null; image?: string | null } = {}): void {
    if (!this.shopPhone()) return;
    this.sql.exec(`INSERT INTO outbox (campaign, who, phone, text, image, status, due, channel) VALUES (?, ?, ?, ?, ?, 'queued', ?, 'whatsapp')`, campaign, who, phone, text, image, Date.now());
  }

  // Sending. News and replies go out at once. Offers keep to the sending rules, with a pause between two of them on each channel.

  private freeAt = (channel: 'whatsapp' | 'email') => Number(this.get(`next_${channel}`) ?? 0);

  /** When the next message or planned campaign is due. */
  private nextMessage(): number | null {
    const at = (query: string) => this.rows(query)[0].at as number | null;
    const rules = this.offerRules();
    const times = [at(`SELECT MIN(due) AS at FROM outbox WHERE status = 'queued' AND campaign IS NULL`)];
    if (!rules.stopped) {
      times.push(at(`SELECT MIN(starts) AS at FROM campaigns WHERE status = 'planned'`));
      for (const channel of ['whatsapp', 'email'] as const) {
        const due = at(`SELECT MIN(due) AS at FROM outbox WHERE status = 'queued' AND campaign IS NOT NULL AND channel = '${channel}'`);
        if (due !== null) times.push(afterQuiet(Math.max(Date.now(), due, this.freeAt(channel)), rules));
      }
    }
    const known = times.filter((time) => time !== null);
    return known.length ? Math.min(...known) : null;
  }

  /** Sends one message at a time. */
  private async sendNext(now: number): Promise<void> {
    const rules = this.offerRules();
    if (!rules.stopped) for (const { id } of this.rows(`SELECT id FROM campaigns WHERE status = 'planned' AND starts <= ?`, now)) this.begin(id as number, now);
    // A message that was being sent when the server stopped may have arrived. It is not sent again.
    this.sql.exec(`UPDATE outbox SET status = 'failed' WHERE status = 'sending'`);
    const free = rules.stopped || afterQuiet(now, rules) > now ? [] : (['whatsapp', 'email'] as const).filter((channel) => this.freeAt(channel) <= now);
    const next = this.rows(`SELECT * FROM outbox WHERE status = 'queued' AND due <= ? AND (campaign IS NULL OR channel IN ('${free.join(`', '`)}')) ORDER BY campaign IS NOT NULL, id LIMIT 1`, now)[0];
    if (next) await this.deliver(next, now, rules);
  }

  private async deliver(message: Row, now: number, rules: Rules): Promise<void> {
    const finish = (status: string, more = '', ...values: SqlStorageValue[]) => void this.sql.exec(`UPDATE outbox SET status = ?${more} WHERE id = ?`, status, ...values, message.id);
    const channel = message.channel as 'whatsapp' | 'email';
    if (message.campaign !== null) {
      const sent = (where: string, ...values: SqlStorageValue[]) => this.rows(`SELECT COUNT(*) AS n FROM outbox WHERE campaign IS NOT NULL AND status = 'sent' AND ${where}`, ...values)[0].n as number;
      const may = this.stillWanted(message, now) ? mayWrite(channel, { today: sent('channel = ? AND sent_at > ?', channel, now - DAY), person: sent('who = ? AND sent_at > ?', message.who, now - 7 * DAY) }, rules) : 'no';
      if (may === 'no') return finish('skipped');
      this.set(`next_${channel}`, String(now + (may === 'later' ? 3_600_000 : GAP[channel])));
      if (may === 'later') return;
    }
    if (channel === 'email') {
      const { code, product, percent, ends } = this.rows('SELECT o.*, c.ends FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE o.campaign = ? AND o.who = ?', message.campaign, message.who)[0] as { code: string; product: string; percent: number; ends: number };
      const { subject, button } = emailWords(message.text as string, productById(product)!.name, percent);
      const letter = {
        to: this.mailFor(message.who as string)!, who: message.who as string, kind: 'offer' as const, campaign: message.campaign as number, subject, text: message.text as string, product,
        coupon: { code, percent, until: lastDay(ends, 'en') }, button: { label: button, url: `${this.site()}/o/${code}` },
      };
      this.queueMail(letter);
      return finish('sent', ', sent_at = ?', now);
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

  /** Checks again just before sending: the campaign runs, they still want offers, and they have not ordered or opened this one yet. */
  private stillWanted({ campaign, who, channel }: Row, now: number): boolean {
    const running = this.rows(`SELECT at FROM campaigns WHERE id = ? AND status = 'running' AND ends > ?`, campaign, now)[0];
    if (!running || this.rows('SELECT 1 FROM offers WHERE campaign = ? AND who = ? AND opened_at IS NOT NULL', campaign, who).length) return false;
    if (this.saidStop().has(who as string) || this.boughtSince(running.at as number, who as string)) return false;
    return channel === 'email' ? this.mailReady() && !!this.mailFor(who as string) : this.subscribers().has(who as string);
  }
}
