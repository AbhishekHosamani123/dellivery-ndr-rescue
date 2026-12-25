/** The briefing, the shop's score, the owner report, and what the shop's AI should remember. This is the class that runs. */

import { Automations } from './automations.ts';
import { doFirst, greeting, planned, worth, writeNote, yesterday, type Briefing } from './briefing.ts';
import { productById } from './catalogue.ts';
import { daysStart, istDate, type Span } from './dates.ts';
import type { Env } from './desk.ts';
import { DAY, dayWord } from './figures.ts';
import { mainDesk } from './http.ts';
import { asText, nextReport, ownerReport, type OwnerReport } from './insight-report.ts';
import { askModel } from './llm.ts';
import { asPreferences, counts, MOST_ENTRIES, type Memory, type MemoryKind } from './memory.ts';
import type { ShopOrder } from './orders.ts';
import type { Actor } from './roles.ts';
import { explain, goalText, measure, monthStart, partsOf, pointsOf, progress, suggestGoals, totalOf, type Goals, type Points, type ScoreReport } from './score.ts';
import { COST_SHARE } from './shop.ts';
import type { Language } from './understand.ts';
import { linkStatus } from './whatsapp.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS memory (id INTEGER PRIMARY KEY, kind TEXT, text TEXT, at INTEGER, by TEXT, app TEXT, ends TEXT, active INTEGER, accepted INTEGER);
CREATE TABLE IF NOT EXISTS scores (day TEXT, samples INTEGER, points TEXT, later INTEGER, PRIMARY KEY (day, samples));
CREATE TABLE IF NOT EXISTS visits (who TEXT PRIMARY KEY, at INTEGER, before INTEGER);
`;

const SCORE_DAYS = 30;
/** After a longer break, the next look at the briefing is a new visit. */
const NEW_VISIT = 30 * 60_000;
const TRY_NOTE_AGAIN = 30 * 60_000;
const MOST_AI_ROWS = 8;

export class Shop extends Automations {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    this.jobs.push({ next: () => this.reportPlan().next, run: (now) => this.sendPlanned(now) });
  }

  /** The news that WhatsApp is not linked any more can get lost, so the shop also asks. A Worker that does not answer, or connects again, says nothing about the link. */
  protected override async lookAround(now: number): Promise<void> {
    const { state, phone } = this.shopPhone() ? await linkStatus(this.env) : { state: 'off' };
    if (state !== 'off' && state !== 'reconnecting') this.setShopPhone(phone ?? '');
    await super.lookAround(now);
  }

  // Owner report

  /** `now` can be in the past, so that a report by email covers full days. */
  async ownerReport({ days, now }: Span): Promise<OwnerReport> {
    const products = this.products();
    const rescue = await (await mainDesk(this.env)).work(daysStart(days, now));
    return ownerReport({
      now, days, products, costs: this.costs(), orders: this.ordersSince(0).filter(({ at }) => at <= now), people: this.everyone(), campaigns: this.campaigns(),
      codes: new Map(this.rows('SELECT code, campaign FROM coupons WHERE campaign IS NOT NULL').map(({ code, campaign }) => [code as string, campaign as number])),
      assumed: products.filter(({ id, cost }) => cost === Math.round(productById(id)!.price * COST_SHARE)).length,
      reviews: this.allReviews(), cash: this.cash(), rescue: rescue.filter(({ chats }) => chats),
    });
  }

  /** Sends the report to the merchant's own address, never to another one. Returns a problem as text, or null. */
  async mailReport({ days, now }: Span): Promise<string | null> {
    const to = this.mailAddress();
    if (!to) return 'Connect your email first. Then the shop can send you the report.';
    const report = await this.ownerReport({ days, now });
    this.queueMail({ to, who: null, kind: 'report', subject: `Your shop report, ${dayWord(report.from)} to ${dayWord(report.to)}`, text: asText(report), button: { label: 'Open the full report', url: `${this.site()}/console#/reports/owner` } });
    return null;
  }

  /** When the next report goes out. The address is shown with its first letter only. */
  reportPlan(): { every: 'week' | 'month' | null; next: number | null; email: string | null } {
    const every = (this.get('report_every') || null) as 'week' | 'month' | null;
    return { every, next: every && Number(this.get('report_next')), email: this.mailAddress()?.replace(/^(.)[^@]*/, '$1•••') ?? null };
  }

  async planReport(every: 'week' | 'month' | null) {
    this.set('report_every', every ?? '');
    if (every) this.set('report_next', String(nextReport(every, Date.now())));
    await this.wake();
    return this.reportPlan();
  }

  /** Covers the full days until yesterday. A report that is more than a day late is left out. */
  private async sendPlanned(now: number): Promise<void> {
    const { every, next } = this.reportPlan();
    if (now - next! < DAY && !(await this.mailReport({ days: every === 'week' ? 7 : 30, now: daysStart(1, now) - 1 }))) this.tell({ title: `Your report for the ${every} is on its way to your email`, link: 'reports/owner', tone: 'good' });
    this.set('report_next', String(nextReport(every!, now)));
  }

  // Score and goals

  private async today(orders: ShopOrder[], now: number) {
    const { needsOps } = await (await mainDesk(this.env)).metrics();
    const measures = measure({ orders, products: this.products(), costs: this.costs(), reviews: this.allReviews(), waiting: needsOps, now });
    const parts = partsOf(measures);
    return { measures, parts, points: pointsOf(parts) };
  }

  /** A short form of the score for the Overview page. Each part goes from 0 to 100. */
  async health(): Promise<{ score: number; parts: { name: string; score: number; note: string }[] }> {
    const { parts, points } = await this.today(this.ordersSince(0), Date.now());
    return { score: totalOf(points) ?? 0, parts: parts.flatMap(({ name, points: got, most, now }) => (got === null ? [] : [{ name, score: Math.round((got / most) * 100), note: now }])) };
  }

  async score(): Promise<ScoreReport> {
    const now = Date.now();
    const orders = this.ordersSince(0);
    const { measures, parts, points } = await this.today(orders, now);
    const history = this.scoreHistory(orders, points, now);
    const weekAgo = history.at(-8);
    const goals = this.goals();
    return {
      score: totalOf(points), parts, samples: orders.some(({ sample }) => sample),
      change: weekAgo ? { by: (totalOf(points) ?? 0) - weekAgo.score, why: explain(points, weekAgo.points, ' in a week') } : null,
      history: history.map(({ points: _, ...day }) => day),
      goals, progress: progress(goals, orders.filter(({ at }) => at >= monthStart(now)), this.products(), this.costs(), now), suggested: suggestGoals(measures),
    };
  }

  /** One value for each day. A day on which nobody looked is worked out afterwards from the orders and the stock of that day. */
  private scoreHistory(orders: ShopOrder[], today: Points, now: number) {
    const samples = this.samplesOn() ? 1 : 0;
    const saved = new Map(this.rows('SELECT day, points FROM scores WHERE samples = ?', samples).map(({ day, points }) => [day as string, points as string]));
    const save = (day: string, points: Points, later: boolean) => {
      if (saved.get(day) !== JSON.stringify(points)) this.sql.exec('INSERT OR REPLACE INTO scores VALUES (?, ?, ?, ?)', day, samples, JSON.stringify(points), later ? 1 : 0);
    };
    save(istDate(now), today, false);
    const reviews = this.allReviews();
    for (let ago = 1; ago < SCORE_DAYS; ago++) {
      const end = daysStart(ago, now) - 1;
      if (saved.has(istDate(now, -ago)) || !orders.length || orders[0].at > end) continue;
      save(istDate(now, -ago), pointsOf(partsOf(measure({ orders, products: this.productsAt(end), costs: this.costs(), reviews, waiting: 0, now: end }))), true);
    }
    const days = this.rows('SELECT day, points, later FROM scores WHERE samples = ? AND day > ? ORDER BY day', samples, istDate(now, -SCORE_DAYS)).flatMap((row) => {
      const points = JSON.parse(row.points as string) as Points;
      const score = totalOf(points);
      return score === null ? [] : [{ day: row.day as string, score, points, later: !!row.later }];
    });
    return days.map((one, index) => ({ ...one, why: index ? explain(one.points, days[index - 1].points) : null }));
  }

  /** The products with the stock they had then. */
  private productsAt(at: number) {
    const moved = new Map(this.rows('SELECT product, SUM(change) AS change FROM stock_moves WHERE at > ? GROUP BY product', at).map((row) => [row.product as string, row.change as number]));
    return this.products().map((product) => ({ ...product, stock: product.stock - (moved.get(product.id) ?? 0) }));
  }

  goals(): Goals {
    return { sales: null, margin: null, returns: null, arrived: null, ...(JSON.parse(this.get('goals') ?? '{}') as Partial<Goals>) };
  }

  setGoals(goals: Goals): void {
    this.set('goals', JSON.stringify(goals));
  }

  // Memory

  private memories = () => this.rows('SELECT * FROM memory ORDER BY id').map((row): Memory => ({
    id: row.id as number, kind: row.kind as MemoryKind, text: row.text as string, at: row.at as number, by: row.by as string, app: row.app as string | null, ends: row.ends as string | null, active: !!row.active, accepted: !!row.accepted,
  }));

  /** The accepted entries as one short block for a prompt, or an empty text. */
  memoryText(kinds?: MemoryKind[]): string {
    return asPreferences(this.memories(), istDate(Date.now()), kinds, goalText(this.goals()));
  }

  memory() {
    const entries = this.memories();
    const text = this.memoryText();
    const inUse = entries.filter((entry) => counts(entry, istDate(Date.now()))).length + (goalText(this.goals()) ? 1 : 0);
    return { entries, text, /** How many did not fit into the text. */ left: Math.max(0, inUse - text.split('\n').length + 1) };
  }

  /** What an AI app writes waits until a person accepts it. Returns a problem as text. */
  remember({ kind, text, ends }: Pick<Memory, 'kind' | 'text' | 'ends'>, { name, app }: Actor): { id: number; accepted: boolean } | string {
    const entries = this.memories();
    if (entries.length >= MOST_ENTRIES) return `The memory is full, with ${MOST_ENTRIES} entries. Delete one first.`;
    if (entries.some((entry) => entry.text.toLowerCase() === text.toLowerCase())) return 'This is in the memory already.';
    const [{ id }] = this.rows('INSERT INTO memory (kind, text, at, by, app, ends, active, accepted) VALUES (?, ?, ?, ?, ?, ?, 1, ?) RETURNING id', kind, text, Date.now(), name, app ?? null, ends, app ? 0 : 1);
    if (app) this.tell({ title: `${app} wants to remember something`, detail: 'It counts after you accept it.', link: 'memory' });
    return { id: id as number, accepted: !app };
  }

  changeMemory(id: number, change: Partial<Pick<Memory, 'kind' | 'text' | 'ends' | 'active' | 'accepted'>>): boolean {
    const old = this.memories().find((entry) => entry.id === id);
    if (!old) return false;
    const { kind, text, ends, active, accepted } = { ...old, ...change };
    this.sql.exec('UPDATE memory SET kind = ?, text = ?, ends = ?, active = ?, accepted = ? WHERE id = ?', kind, text, ends, active ? 1 : 0, accepted ? 1 : 0, id);
    return true;
  }

  forget(id: number): boolean {
    return this.sql.exec('DELETE FROM memory WHERE id = ? RETURNING id', id).toArray().length > 0;
  }

  // Briefing

  async briefing(actor: Actor, language: Language): Promise<Briefing> {
    const now = Date.now();
    const orders = this.ordersSince(0);
    const products = this.products();
    const since = this.lastVisit(actor, now);
    const failed = orders.filter(({ status, chat }) => status === 'failed' && chat);
    const desk = await mainDesk(this.env);
    const [{ needsOps }, outcomes, work] = await Promise.all([desk.metrics(), desk.outcomes(failed.map(({ chat }) => chat!)), desk.work(since)]);
    const again = failed.filter(({ chat }) => outcomes[chat!]?.rescued).map(({ id }) => id);

    const { open } = this.tasks({ chats: needsOps, again, business: true });
    const about = { orders, products, sold: this.sold(), again, carts: Object.fromEntries(this.suggestions().map(({ group, waiting }) => [group, waiting])) };
    const { facts, ...day } = yesterday(orders, products, this.costs(), now);
    const apps = this.rows('SELECT at, name, app, text, link FROM activity WHERE app IS NOT NULL AND at >= ? ORDER BY id DESC', since);
    const add = (key: 'chats' | 'saved' | 'waiting') => work.reduce((all, one) => all + one[key], 0);
    return {
      ...day, hello: `${greeting(now)}${actor.name === 'Owner' ? '' : `, ${actor.name}`}`, now: istDate(now), samples: orders.some(({ sample }) => sample),
      first: doFirst(open.map((task) => ({ ...task, worth: worth(task.key, about) }))), open: open.length,
      ai: { since, total: apps.length, rows: apps.slice(0, MOST_AI_ROWS).map((row) => ({ at: row.at as number, name: row.name as string, app: row.app as string, text: row.text as string, link: row.link as string })), chats: add('chats'), rescued: add('saved'), waiting: needsOps },
      today: planned({ campaigns: this.campaigns(), coupons: this.coupons(), tasks: open, orders, report: this.reportPlan().next, now }),
      note: { language, facts, ...(actor.app ? { text: null, writing: false } : this.morningNote(language, facts.join('\n'), now)) },
    };
  }

  /** When this person looked at the briefing before. An AI app that reads it is not a visit. */
  private lastVisit({ id, app }: Actor, now: number): number {
    const [row] = this.rows('SELECT at, before FROM visits WHERE who = ?', id);
    const [at, before] = [Number(row?.at ?? now - DAY), Number(row?.before ?? now - DAY)];
    const since = now - at > NEW_VISIT ? at : before;
    if (!app && now - at > 60_000) this.sql.exec('INSERT OR REPLACE INTO visits VALUES (?, ?, ?)', id, now, since);
    return since;
  }

  private writing = new Set<string>();

  /** The model's words for these facts. They are written once, while the page already shows the plain facts, and again only when the facts change. Then the open pages load again. */
  private morningNote(language: Language, facts: string, now: number): { text: string | null; writing: boolean } {
    const key = `note_${language}`;
    const saved = JSON.parse(this.get(key) ?? '{}') as { facts?: string; text?: string | null; at?: number };
    if (saved.facts === facts && (saved.text || now - saved.at! < TRY_NOTE_AGAIN)) return { text: saved.text ?? null, writing: false };
    if (!this.writing.has(key)) {
      this.writing.add(key);
      this.ctx.waitUntil(writeNote((system, user) => askModel(this.env, system, user), facts, language).catch((error: Error) => { console.error('No morning note:', error.message); return null; })
        .then((text) => { this.set(key, JSON.stringify({ facts, text, at: Date.now() })); this.writing.delete(key); this.tell(); }));
    }
    return { text: null, writing: true };
  }

  /** Which first steps the merchant has done. The home page shows them as a list. */
  setup() {
    const has = (table: 'members' | 'campaigns') => this.rows(`SELECT 1 FROM ${table} LIMIT 1`).length > 0;
    return { email: this.mailReady(), costs: this.get('costs') !== null && this.get('costs') !== undefined, campaign: has('campaigns'), team: has('members') };
  }
}
