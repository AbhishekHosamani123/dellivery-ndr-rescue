/** Alerts for the merchant, and the watchlist that creates some of them. */

import { ALERTS, type Alert, type AlertKind, type Tone } from './alerts.ts';
import type { Watched, Watchlist } from './automation-views.ts';
import { daysStart, istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { GROUPS } from './growth.ts';
import { mainDesk } from './http.ts';
import type { ShopOrder } from './orders.ts';
import type { Actor } from './roles.ts';
import type { CampaignInput, Decision } from './marketing.ts';
import { Team } from './team.ts';
import { FIRST_WISHES, readWishes, salesOf, trueNow, type Wishes, type WatchKind } from './watch.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, key TEXT, kind TEXT, since INTEGER, at INTEGER, title TEXT, detail TEXT, link TEXT, tone TEXT, solved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS alerts_read (alert INTEGER, member TEXT, PRIMARY KEY (alert, member)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS watched (kind TEXT, id TEXT COLLATE NOCASE, at INTEGER, wishes TEXT, told TEXT NOT NULL DEFAULT '', PRIMARY KEY (kind, id)) WITHOUT ROWID;
`;
const KEEP_ALERTS = 100;
const EMAILS_A_DAY = 20;
const MOST_WATCHED = 30;

interface AlertSetting { on: boolean; email: boolean }

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export class Alerting extends Team {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  // Alerts

  /** Tells the merchant something. While nobody has read it, an alert with the same key is changed and not repeated. Never put a name, phone number or address in it. */
  protected alert(kind: AlertKind, { key, title, detail, link, tone }: { key: string; title: string; detail: string; link: string; tone: Tone }): void {
    const { on, email } = this.alertSetting(kind);
    const open = this.openAlert(key);
    if (!on || (open?.title === title && open.detail === detail)) return;
    const now = Date.now();
    if (open) this.sql.exec('UPDATE alerts SET at = ?, title = ?, detail = ?, link = ?, tone = ? WHERE id = ?', now, title, detail, link, tone, open.id);
    else this.sql.exec('INSERT INTO alerts (key, kind, since, at, title, detail, link, tone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', key, kind, now, now, title, detail, link, tone);
    this.sql.exec('DELETE FROM alerts WHERE id <= (SELECT MAX(id) FROM alerts) - ?', KEEP_ALERTS);
    // The shop itself already tells open dashboards about new orders and rescue chats.
    if (!open && kind !== 'order' && kind !== 'delivery') this.tell({ title, detail, link, tone: tone === 'calm' ? undefined : tone }, !!ALERTS[kind].team);
    if (email) this.mailAlert(title, detail, link);
  }

  private openAlert = (key: string) => this.rows('SELECT * FROM alerts WHERE key = ? AND solved = 0 AND id NOT IN (SELECT alert FROM alerts_read)', key)[0] as { id: number; since: number; title: string; detail: string } | undefined;

  /** The reason for the alert is gone. */
  protected settle(key: string): void {
    this.sql.exec('UPDATE alerts SET solved = 1 WHERE key = ? AND solved = 0', key);
  }

  /** Goes only to the merchant's own address. */
  private mailAlert(title: string, detail: string, link: string): void {
    const to = this.alertAddress();
    const today = istDate(Date.now());
    const [day, count] = (this.get('alert_emails') ?? '').split(' ');
    const sent = day === today ? Number(count) : 0;
    if (!to || sent >= EMAILS_A_DAY) return;
    this.set('alert_emails', `${today} ${sent + 1}`);
    this.queueMail({ to, who: null, kind: 'report', subject: title, text: detail, button: { label: 'Open it', url: `${this.site()}/console#/${link}` } });
  }
  /** `mailAddress` belongs to the email part, which may not be there yet. */
  protected alertAddress = (): string | null => (this as { mailAddress?: () => string | null }).mailAddress?.() ?? null;

  protected alertSetting(kind: AlertKind): AlertSetting {
    return (JSON.parse(this.get('alert_settings') ?? '{}') as Partial<Record<AlertKind, AlertSetting>>)[kind] ?? { on: true, email: false };
  }
  protected saveAlertSetting(kind: AlertKind, setting: AlertSetting): void {
    this.set('alert_settings', JSON.stringify({ ...JSON.parse(this.get('alert_settings') ?? '{}'), [kind]: setting }));
  }

  /** The order team sees only what is about orders and deliveries. */
  alerts({ id, role }: Pick<Actor, 'id' | 'role'>): { unread: number; items: Alert[] } {
    const items = this.rows('SELECT a.*, r.member IS NOT NULL AS read FROM alerts a LEFT JOIN alerts_read r ON r.alert = a.id AND r.member = ? ORDER BY a.at DESC, a.id DESC', id)
      .filter(({ kind }) => role !== 'orders' || ALERTS[kind as AlertKind].team)
      .map((row) => ({ id: row.id as number, at: row.at as number, title: row.title as string, detail: row.detail as string, link: row.link as string, tone: row.tone as Tone, kind: row.kind as AlertKind, read: !!row.read, solved: !!row.solved }));
    return { unread: items.filter(({ read, solved }) => !read && !solved).length, items: items.slice(0, 50) };
  }

  /** Everyone has their own marks. Without ids, all alerts are read. */
  readAlerts(member: string, ids?: number[]): void {
    this.sql.exec('DELETE FROM alerts_read WHERE alert NOT IN (SELECT id FROM alerts)');
    if (!ids) this.sql.exec('INSERT OR IGNORE INTO alerts_read SELECT id, ? FROM alerts', member);
    else for (const id of ids) this.sql.exec('INSERT OR IGNORE INTO alerts_read SELECT id, ? FROM alerts WHERE id = ?', member, id);
  }

  // What happens in the shop

  protected realOrders = (since: number) => this.ordersSince(since).filter(({ sample }) => !sample);

  protected override placed(order: ShopOrder): void {
    super.placed(order);
    const orders = this.realOrders(Math.min(order.at, this.openAlert('orders')?.since ?? order.at)).filter(({ status }) => status === 'new');
    const total = rupees(orders.reduce((sum, one) => sum + one.total, 0));
    this.alert('order', orders.length > 1
      ? { key: 'orders', title: `${orders.length} new orders`, detail: `${total} together. Pack them soon.`, link: 'orders/new', tone: 'good' }
      : { key: 'orders', title: `New order for ${total}`, detail: order.lines.map(({ name, qty }) => `${qty} × ${name}`).join(', '), link: `orders/${order.id}`, tone: 'good' });
  }

  protected override moved(order: ShopOrder): void {
    super.moved(order);
    if (order.sample || this.realOrders(0).some(({ status }) => status === 'new')) return;
    this.settle('orders');
    this.settle('order-waits late');
  }

  override endFailure(id: string, made: { id: string; awb: string } | null): ShopOrder {
    const order = super.endFailure(id, made);
    if (made && !order.sample) this.alert('delivery', { key: `failed ${id}`, title: `The delivery of order ${id} failed`, detail: 'The AI agent asks the customer for a new day.', link: `deliveries/${made.awb}`, tone: 'warn' });
    return order;
  }

  override async propose(input: CampaignInput, by: string, app: string | null): Promise<{ id: number } | string> {
    const made = await super.propose(input, by, app);
    if (typeof made !== 'string') this.alert('campaign', { key: `proposal ${input.group}`, title: `Approve ${input.percent ?? `up to ${this.proposals().find(({ id }) => id === made.id)!.percent}`}% off for “${GROUPS[input.group].name}”`, detail: `Prepared by ${by}. Nobody gets it before you say yes.`, link: 'campaigns/approve', tone: 'calm' });
    return made;
  }
  override async decide(id: number, decision: Decision, name: string): Promise<{ id: number } | string> {
    const made = await super.decide(id, decision, name);
    const group = this.proposals().find((one) => one.id === id)?.group;
    if (typeof made !== 'string') this.settle(`proposal ${group}`);
    return made;
  }

  override setShopPhone(phone: string): void {
    if (this.shopPhone() && !phone) this.alert('connection', { key: 'whatsapp', title: 'WhatsApp is not connected any more', detail: 'No messages go out until you connect it again.', link: 'whatsapp', tone: 'bad' });
    if (phone) this.settle('whatsapp');
    super.setShopPhone(phone);
  }

  /** What nobody calls us for: chats that need a person, campaigns that ended, and a lost email connection. */
  protected async lookAround(now: number): Promise<void> {
    const before = Number(this.get('looked') ?? now);
    this.set('looked', String(now));
    for (const { id, group, percent, ends, status, orders, sales } of this.campaigns()) {
      if (status === 'ended' && ends >= before) this.alert('campaign', { key: `campaign ${id}`, title: `Your ${percent}% offer for “${GROUPS[group].name}” has ended`, detail: orders ? `It brought ${orders === 1 ? '1 order' : `${orders} orders`} for ${rupees(sales)}.` : 'Nobody used the code.', link: 'campaigns/results', tone: orders ? 'good' : 'calm' });
    }
    const connected = this.mailReady();
    if (connected) this.settle('email');
    else if (this.get('mail_worked') === 'yes') this.alert('connection', { key: 'email', title: 'Email is not connected any more', detail: 'No emails go out until you connect it again.', link: 'email', tone: 'bad' });
    this.set('mail_worked', connected ? 'yes' : 'no');

    if (!this.alertSetting('delivery').on) return;
    const { needsOps } = await (await mainDesk(this.env)).metrics();
    if (!needsOps) this.settle('chats');
    // Only a new one is news, not the same ones every 15 minutes.
    else if (needsOps > Number(this.get('chats_told') ?? 0)) this.alert('delivery', { key: 'chats', title: needsOps === 1 ? '1 customer needs a person' : `${needsOps} customers need a person`, detail: 'The AI agent could not finish these chats alone.', link: 'deliveries', tone: 'bad' });
    this.set('chats_told', String(needsOps));
  }

  // Watchlist

  watchlist(): Watchlist {
    const now = Date.now();
    const start = daysStart(60, now);
    const all = this.ordersSince(start);
    const real = all.filter(({ sample }) => !sample);
    const cities = new Map<string, number>();
    for (const { city } of all) cities.set(city, (cities.get(city) ?? 0) + 1);
    const products = this.products();
    return {
      cities: [...cities].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([name, orders]) => ({ name, orders })),
      items: this.rows('SELECT * FROM watched ORDER BY at DESC').flatMap((row): Watched[] => {
        const { kind, id } = row as { kind: WatchKind; id: string };
        const product = kind === 'product' ? products.find((one) => one.id === id) : undefined;
        if (kind === 'product' && !product) return [];
        const wishes = JSON.parse(row.wishes as string) as Wishes;
        const sales = salesOf(kind, id, all, now);
        const shown = { kind, id, name: product?.name ?? id, wishes, days: sales.days, before: sales.before, sample: sales.sample, now: trueNow('', wishes, salesOf(kind, id, real, now), product?.stock ?? null).map(({ wish }) => wish) };
        if (!product) return [{ ...shown, last: sales.last === null ? null : { at: sales.last, text: 'Last order' } }];
        const move = this.rows('SELECT at, change, stock, why FROM stock_moves WHERE product = ? ORDER BY id DESC LIMIT 1', id)[0] as { at: number; change: number; stock: number; why: string } | undefined;
        return [{
          ...shown, price: product.price, stock: product.stock, left: sales.pieces ? Math.floor((product.stock * 30) / sales.pieces) : null,
          last: move ? { at: move.at, text: move.why === 'order' ? `${-move.change} sold` : move.why === 'back' ? `${move.change} came back` : `Stock set to ${move.stock}` } : sales.last === null ? null : { at: sales.last, text: 'Last order' },
        }];
      }),
    };
  }

  /** Pins it, or changes what you want to hear about it. Returns the problem as text, or null. */
  watch(kind: WatchKind, id: string, given: Record<string, unknown>): string | null {
    const old = this.rows('SELECT wishes FROM watched WHERE kind = ? AND id = ?', kind, id)[0];
    if (kind === 'product' && !this.products().some((product) => product.id === id)) return 'This product is not in your shop.';
    if (kind === 'city' && !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,39}$/u.test(id)) return 'Please type the name of a city.';
    if (!old && (this.rows('SELECT COUNT(*) AS n FROM watched')[0].n as number) >= MOST_WATCHED) return `You can watch ${MOST_WATCHED} things at most. Remove one first.`;
    const wishes = readWishes(kind, given, old ? JSON.parse(old.wishes as string) as Wishes : FIRST_WISHES[kind]);
    if (typeof wishes === 'string') return wishes;
    this.sql.exec(`INSERT INTO watched (kind, id, at, wishes) VALUES (?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET wishes = excluded.wishes, told = ''`, kind, id, Date.now(), JSON.stringify(wishes));
    return null;
  }

  unwatch(kind: WatchKind, id: string): void {
    this.sql.exec('DELETE FROM watched WHERE kind = ? AND id = ?', kind, id);
  }

  /** Tells about each wish when it becomes true, and again only after it was false for a while. */
  protected checkWatched(now: number): void {
    const watched = this.rows('SELECT * FROM watched') as { kind: WatchKind; id: string; wishes: string; told: string }[];
    if (!watched.length) return;
    const orders = this.realOrders(daysStart(60, now));
    const products = this.products();
    for (const { kind, id, wishes, told } of watched) {
      const product = products.find((one) => one.id === id);
      const happened = trueNow(product?.name ?? id, JSON.parse(wishes) as Wishes, salesOf(kind, id, orders, now), kind === 'product' ? product?.stock ?? null : null);
      for (const { wish, title, detail } of happened) if (!told.split(' ').includes(wish)) this.alert('watch', { key: `watch ${kind} ${id} ${wish}`, title, detail, link: 'watchlist', tone: wish === 'out' ? 'bad' : 'warn' });
      this.sql.exec('UPDATE watched SET told = ? WHERE kind = ? AND id = ?', happened.map(({ wish }) => wish).join(' '), kind, id);
    }
  }
}
