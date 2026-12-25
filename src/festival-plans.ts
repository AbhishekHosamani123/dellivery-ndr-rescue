/** Turns a festival into tasks with due dates, and into a campaign that waits for the merchant's yes. */

import { Alerting } from './alerting.ts';
import type { FestivalPlan, FestivalsView } from './automation-views.ts';
import { istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { coming, daysBetween, festivalMessage, needFor, planKey, plusDays, productsFor, stateOf, stepDates, type StepKey } from './festivals.ts';
import { DAY } from './shop.ts';
import type { Language } from './understand.ts';

/** A campaign is prepared this many days before it starts, so it goes to the customers the shop has then. */
const PREPARED = 3;
const inIndia = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);

export class FestivalPlans extends Alerting {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec('CREATE TABLE IF NOT EXISTS festival_plans (key TEXT PRIMARY KEY, at INTEGER, by TEXT, language TEXT, tasks TEXT, prepare INTEGER, proposal INTEGER)');
    this.jobs.push({ next: () => this.rows('SELECT MIN(prepare) AS at FROM festival_plans')[0].at as number | null, run: async (now) => this.prepareOffers(now) });
  }

  /** The dates and texts are in festivals.ts, which the dashboard reads itself. This adds what only the shop knows. */
  festivals(): FestivalsView {
    const now = Date.now();
    const orders = this.ordersSince(now - 90 * DAY);
    const states = orders.map(({ city }) => stateOf(city)).filter((state) => state !== null);
    const [products, sold] = [this.products(), this.sold()];
    return {
      orders: states.length, sample: orders.some(({ sample }) => sample),
      festivals: coming(now).map((one) => ({
        key: planKey(one), orders: one.festival.states.length ? states.filter((state) => one.festival.states.includes(state)).length : null,
        products: productsFor(one.festival, products, sold).slice(0, 5).map(({ id, name, stock }) => ({ id, name, stock, need: needFor(sold[id] ?? 0) })),
        plan: this.planOf(planKey(one)),
      })),
    };
  }

  private planOf(key: string): FestivalPlan | null {
    const row = this.rows('SELECT * FROM festival_plans WHERE key = ?', key)[0];
    if (!row) return null;
    const offer = this.proposals().find(({ id }) => id === row.proposal);
    return {
      at: row.at as number, by: row.by as string, language: row.language as Language,
      tasks: (Object.entries(JSON.parse(row.tasks as string)) as [StepKey, number][]).map(([step, id]) => ({ step, id, done: this.rows('SELECT 1 FROM todos WHERE id = ? AND done_at IS NOT NULL', id).length > 0 })),
      offer: { state: row.prepare !== null ? 'later' : (offer?.state as FestivalPlan['offer']['state'] | undefined) ?? 'none', on: row.prepare as number | null, group: offer?.group ?? null, percent: offer?.percent ?? null },
    };
  }

  /** Works once for each festival. Returns what it made, or the problem as text. */
  async planFestival(key: string, language: Language, by: string): Promise<FestivalPlan | string> {
    const now = Date.now();
    const today = istDate(now);
    const one = coming(now).find((festival) => planKey(festival) === key);
    if (!one) return 'This festival is not in the next 12 months.';
    if (this.planOf(key)) return 'You have planned this festival already.';
    const { festival: { name }, date } = one;
    const steps = stepDates(date);
    if (steps.ship < today) return `It is too late to plan ${name}. The last day to ship was ${readable(steps.ship)}.`;

    const [products, sold] = [this.products(), this.sold()];
    const needs = productsFor(one.festival, products, sold).slice(0, 5).map(({ id, name: product, stock }) => ({ product, stock, need: needFor(sold[id] ?? 0) })).filter(({ need }) => need);
    const list = needs.map(({ product, stock, need }) => `${product}: ${need} (you have ${stock})`).join(', ');
    const texts: Record<Exclude<StepKey, 'offer'>, [string, string]> = {
      order: [`Order stock for ${name}`, list ? `Have this in your shop by ${readable(steps.ready)}. ${list}. This is an estimate from your sales.` : `Choose what you want to sell, and have it in your shop by ${readable(steps.ready)}.`],
      ready: [`Count the stock for ${name}`, 'Everything for the offer must be on the shelf and on sale in the shop.'],
      ship: [`Last day to ship for ${name}`, `Hand over every parcel today. Later ones may arrive after ${readable(date)}.`],
    };
    const tasks: Partial<Record<StepKey, number>> = {};
    for (const step of ['order', 'ready', 'ship'] as const) {
      if (steps[step] < today) continue;
      const made = this.addTodo({ title: texts[step][0], detail: texts[step][1], member: null, by, urgent: false, due: inIndia(steps[step], '18:00') });
      if (typeof made !== 'string') tasks[step] = made.id;
    }
    this.sql.exec('INSERT INTO festival_plans VALUES (?, ?, ?, ?, ?, ?, NULL)', key, now, by, language, JSON.stringify(tasks), Math.max(now, inIndia(plusDays(steps.offer, -PREPARED), '09:00')));
    await this.prepareOffers(now);
    await this.wake();
    return this.planOf(key)!;
  }

  /** Prepares the campaigns whose time has come. The merchant still has to approve each one. */
  private async prepareOffers(now: number): Promise<void> {
    const festivals = new Map(coming(now).map((one) => [planKey(one), one]));
    for (const { key, by, language } of this.rows('SELECT * FROM festival_plans WHERE prepare <= ?', now) as { key: string; by: string; language: Language }[]) {
      this.sql.exec('UPDATE festival_plans SET prepare = NULL WHERE key = ?', key);
      const one = festivals.get(key);
      const { offer, ship } = stepDates(one?.date ?? '1970-01-01');
      if (!one || ship < istDate(now)) continue;
      const { festival } = one;
      const starts = Math.max(now, inIndia(offer, '09:00'));
      const busy = new Set(this.proposals().filter(({ state }) => state === 'waiting').map(({ group }) => group));
      const group = this.suggestions().filter((one) => one.ready && one.most && !busy.has(one.group)).sort((a, b) => b.real - a.real || b.ready - a.ready)[0];
      const made = group && await this.propose({
        group: group.group, percent: Math.min(festival.offer, group.most), message: festivalMessage(festival, language), whatsapp: group.whatsapp > 0, email: group.email > 0,
        days: Math.max(1, daysBetween(istDate(starts), ship)), starts: starts > now ? starts : undefined,
      }, `your plan for ${festival.name}`, null);
      if (made && typeof made !== 'string') this.sql.exec('UPDATE festival_plans SET proposal = ? WHERE key = ?', made.id, key);
      else this.addTodo({ title: `Start an offer for ${festival.name}`, detail: 'It could not be prepared, because nobody can get an offer now. Everyone gets one offer a week at most.', member: null, by, urgent: false, due: starts });
    }
  }
}

const readable = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
