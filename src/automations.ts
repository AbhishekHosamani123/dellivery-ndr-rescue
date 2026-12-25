/** Runs the rules of rules.ts: it collects their facts, looks every 15 minutes, asks first when it should, and writes everything down with a way back. */

import { maskContacts } from './address.ts';
import { ALERTS, type AlertKind } from './alerts.ts';
import type { AlertSettings, AutomationsView, LogEntry, Preview, RuleDetails, RuleView, Shown } from './automation-views.ts';
import { productById } from './catalogue.ts';
import type { Env } from './desk.ts';
import { FestivalPlans } from './festival-plans.ts';
import { GROUPS } from './growth.ts';
import { mainDesk } from './http.ts';
import { askModel } from './llm.ts';
import type { ShopOrder } from './orders.ts';
import { OWNER } from './roles.ts';
import { guessDraft, readDraft, rulePrompt, type Draft } from './rule-words.ts';
import { canUndo, did, fresh, readSettings, replay, RULE_IDS, RULES, startMode, startSettings, type Act, type Before, type Facts, type Found, type LogState, type Mode, type RuleId, type Settings } from './rules.ts';
import { DAY, type Row } from './shop.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS automations (id TEXT PRIMARY KEY, mode TEXT, settings TEXT);
CREATE TABLE IF NOT EXISTS automation_log (id INTEGER PRIMARY KEY, at INTEGER, rule TEXT, thing TEXT, what TEXT, why TEXT, link TEXT, act TEXT, made TEXT, state TEXT, by TEXT);
CREATE INDEX IF NOT EXISTS automation_log_rule ON automation_log (rule, at);
CREATE TABLE IF NOT EXISTS rule_off (product TEXT PRIMARY KEY);
`;
const EVERY = 15 * 60_000;
/** After a change, the next look comes sooner. */
const SOON = 60_000;
const KEEP_LOG = 90 * DAY;
const HISTORY = 95 * DAY;
const PAGE = 30;

type State = Record<RuleId, { mode: Mode; settings: Settings }>;

export class Automations extends FestivalPlans {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    this.jobs.push({ next: this.nextLook, run: (now) => this.look(now) });
    // Without this, nothing would start the timer before the first change.
    ctx.blockConcurrencyWhile(async () => {
      const next = this.nextLook();
      const alarm = await ctx.storage.getAlarm();
      if (next !== null && (alarm === null || alarm > Math.max(next, Date.now()))) await this.wake();
    });
  }

  // The timer

  /** With nothing to look after there is no timer, because each look uses some of the free quota. */
  private nextLook = (): number | null => {
    const rules = this.stopped() ? [] : Object.values(this.rules());
    const busy = rules.some(({ mode }) => mode !== 'off') || this.rows('SELECT 1 FROM watched LIMIT 1').length || (['delivery', 'campaign', 'connection'] as const).some((kind) => this.alertSetting(kind).on);
    return busy ? Number(this.get('rules_next') ?? 0) : null;
  };

  private async look(now: number): Promise<void> {
    this.set('rules_next', String(now + EVERY));
    this.checkWatched(now);
    const rules = this.rules();
    const on = this.stopped() ? [] : RULE_IDS.filter((id) => rules[id].mode !== 'off');
    if (on.length) {
      const facts = await this.ruleFacts(now, on, false);
      for (const id of on) await this.runRule(id, rules[id], facts);
      this.set('rules_checked', String(now));
    }
    this.sql.exec('DELETE FROM automation_log WHERE at < ?', now - KEEP_LOG);
    await this.lookAround(now);
  }

  private async lookSoon(): Promise<void> {
    this.set('rules_next', String(Math.min(Number(this.get('rules_next') ?? Infinity), Date.now() + SOON)));
    await this.wake();
  }

  // The rules and their switches

  private stopped = () => this.get('rules_stopped') === 'yes';

  private rules(): State {
    const saved = new Map(this.rows('SELECT * FROM automations').map((row) => [row.id as string, row]));
    return Object.fromEntries(RULE_IDS.map((id) => {
      const row = saved.get(id);
      return [id, { mode: (row?.mode as Mode | undefined) ?? startMode(id), settings: { ...startSettings(id), ...JSON.parse((row?.settings as string | undefined) ?? '{}') } }];
    })) as State;
  }

  automations(): AutomationsView {
    return {
      stopped: this.stopped(), checked: Number(this.get('rules_checked')) || null,
      week: this.rows(`SELECT COUNT(*) AS n FROM automation_log WHERE state = 'done' AND at > ?`, Date.now() - 7 * DAY)[0].n as number,
      rules: this.ruleViews(), questions: this.rows(`SELECT * FROM automation_log WHERE state = 'waiting' ORDER BY id DESC`).map(readEntry),
    };
  }

  private ruleViews(): RuleView[] {
    const month = Date.now() - 30 * DAY;
    const counts = new Map(this.rows(`SELECT rule, MAX(at) AS last, SUM(at > ?) AS month FROM automation_log WHERE state = 'done' GROUP BY rule`, month).map((row) => [row.rule as string, row]));
    const first = this.realOrders(0)[0]?.at ?? null;
    const ready: Partial<Record<RuleId, boolean>> = { 'share-orders': this.packers().length > 0, slow: first !== null && first < month, 'ask-review': this.mailReady() || this.shopPhone() !== null };
    const rules = this.rules();
    return RULE_IDS.map((id) => ({ id, ...rules[id], last: (counts.get(id)?.last as number | undefined) ?? null, month: Number(counts.get(id)?.month ?? 0), ready: ready[id] ?? true }));
  }

  async ruleDetails(id: RuleId): Promise<RuleDetails> {
    const entries = this.rows('SELECT * FROM automation_log WHERE rule = ? AND at > ? ORDER BY at DESC, id DESC', id, Date.now() - 30 * DAY);
    return { ...this.ruleViews().find((one) => one.id === id)!, result: await this.resultOf(id, entries.filter(({ state }) => state === 'done')), log: entries.slice(0, 5).map(readEntry) };
  }

  /** Returns the problem as text, or null. */
  async changeRule(id: RuleId, mode: Mode | undefined, given: Record<string, unknown>): Promise<string | null> {
    const old = this.rules()[id];
    const settings = readSettings(id, given, old.settings);
    if (typeof settings === 'string') return settings;
    if (mode && !RULES[id].modes.includes(mode)) return 'This rule can only be on or off.';
    this.sql.exec('INSERT OR REPLACE INTO automations VALUES (?, ?, ?)', id, mode ?? old.mode, JSON.stringify(settings));
    // Nobody has to answer its questions any more.
    if (mode && mode !== 'ask') this.sql.exec(`DELETE FROM automation_log WHERE rule = ? AND state = 'waiting'`, id);
    this.settleQuestions();
    await this.lookSoon();
    return null;
  }

  private settleQuestions(): void {
    if (!this.rows(`SELECT 1 FROM automation_log WHERE state = 'waiting' LIMIT 1`).length) this.settle('rule');
  }

  async stopRules(stop: boolean): Promise<void> {
    this.set('rules_stopped', stop ? 'yes' : 'no');
    await this.lookSoon();
  }

  // What the rules may look at

  /** The order team, or the managers when there is none. */
  private packers() {
    const team = this.team();
    const packers = team.filter(({ role }) => role === 'orders');
    return packers.length ? packers : team.filter(({ role }) => role === 'manager');
  }

  /** Made-up sample orders are only there to try a rule. */
  private async ruleFacts(now: number, ids: RuleId[], samples: boolean): Promise<Facts> {
    const orders = samples ? this.ordersSince(now - HISTORY) : this.realOrders(now - HISTORY);
    const added = new Map(this.rows('SELECT id, at FROM own_products').map((row) => [row.id as string, row.at as number]));
    const gone = ids.includes('left-checkout') ? this.everyone().filter(({ group, sample }) => group === 'checkout' && (samples || !sample)) : [];
    const offer = gone.length ? this.suggestions().find(({ group }) => group === 'checkout')! : null;
    const waits = this.proposals().some(({ group, state }) => group === 'checkout' && state === 'waiting');
    return {
      now, orders,
      products: this.products().map(({ id, name, price, cost, stock, hidden, own }) => ({ id, name, price, cost, stock, hidden, since: own ? added.get(id) : undefined })),
      moves: this.rows('SELECT at, product, change FROM stock_moves WHERE at > ?', now - 31 * DAY) as unknown as Facts['moves'],
      assigned: this.rows('SELECT order_id AS id FROM assigned').map(({ id }) => id as string),
      team: this.packers().map(({ id, name, open }) => ({ id, name, open })),
      failed: ids.includes('rescue') ? (await (await mainDesk(this.env)).list({ status: 'waiting' })).rows.map((row) => ({ awb: row.awb as string, at: Date.parse(row.attempted_at as string) })) : [],
      left: gone.map(({ cart }) => cart!.at),
      leftMost: offer && !waits && (samples ? offer.ready : offer.real) ? offer.most : 0,
      reach: ids.includes('ask-review') ? this.reach(orders.filter(({ status, history }) => status === 'delivered' && history.at(-1)!.at > now - 60 * DAY)) : [],
      reviews: this.rows('SELECT id, product, stars, at FROM reviews WHERE at > ?', now - 38 * DAY) as unknown as Facts['reviews'],
      off: this.rows('SELECT product FROM rule_off').map(({ product }) => product as string),
    };
  }

  /** Customers who can be asked for a review, each with the first product that they have not reviewed. */
  private reach(delivered: ShopOrder[]): Facts['reach'] {
    const written = new Set(this.rows('SELECT who, product FROM reviews').map(({ who, product }) => `${who} ${product}`));
    const phones = this.shopPhone() ? this.subscribers() : new Map<string, string>();
    return delivered.flatMap(({ id: order, customer, lines, sample }) => {
      const product = lines.find(({ id }) => !written.has(`${customer} ${id}`))?.id;
      if (!customer || !product) return [];
      const by = sample || phones.has(customer) ? 'WhatsApp' : this.reviewMail(customer) ? 'email' : null;
      return by ? [{ order, product, by }] : [];
    });
  }

  /** Asking for a review is not news about an order, so it needs the same agreement as an offer. */
  private reviewMail = (customer: string) => (this.mailReady() && !this.saidStop().has(customer) ? this.mailFor(customer) : null);

  // Running a rule

  private before = (id: RuleId) => this.rows('SELECT thing, at, state FROM automation_log WHERE rule = ?', id) as unknown as Before[];

  /** Returns how many things it did or asked. */
  private async runRule(id: RuleId, { mode, settings }: State[RuleId], facts: Facts): Promise<number> {
    const { name, find, tells } = RULES[id];
    const found = find(facts, settings);
    const alertKey = ({ key, thing }: Found) => `${id} ${key ?? thing}`;
    // Questions and alerts whose reason is gone.
    for (const { id: entry, thing } of this.rows(`SELECT id, thing FROM automation_log WHERE rule = ? AND state = 'waiting'`, id)) if (!found.some((one) => one.thing === thing)) this.sql.exec('DELETE FROM automation_log WHERE id = ?', entry);
    if (tells?.passes) for (const { key } of this.rows('SELECT key FROM alerts WHERE solved = 0 AND key LIKE ?', `${id} %`)) if (!found.some((one) => alertKey(one) === key)) this.settle(key as string);

    let count = 0;
    for (const one of fresh(id, found, this.before(id), facts.now)) {
      const made = one.act && mode === 'alone' ? await this.perform(one.act, `your rule “${name}”`) : { made: '' };
      if (typeof made === 'string') continue; // Not possible now. The next look tries again.
      this.sql.exec('INSERT INTO automation_log (at, rule, thing, what, why, link, act, made, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        facts.now, id, one.thing, one.what, one.why, one.link, one.act ? JSON.stringify(one.act) : null, made.made, mode === 'ask' ? 'waiting' : 'done');
      if (tells) this.alert(tells.kind, { key: alertKey(one), title: one.what, detail: one.why, link: one.link, tone: tells.tone });
      else if (mode === 'alone') this.log({ ...OWNER, id: 'rules', name: 'Your rules' }, did(one.what), one.link);
      count++;
    }
    const waiting = this.rows(`SELECT COUNT(*) AS n FROM automation_log WHERE state = 'waiting'`)[0].n as number;
    if (mode === 'ask' && count) this.alert('rule', { key: 'rule', title: waiting === 1 ? 'A rule needs your yes' : `${waiting} questions from your rules`, detail: `The newest comes from “${name}”.`, link: 'automation', tone: 'calm' });
    this.settleQuestions();
    return count;
  }

  /** "Run it now" on the page. Returns how many things it did or asked, or the problem as text. */
  async runNow(id: RuleId): Promise<number | string> {
    const rule = this.rules()[id];
    if (this.stopped()) return 'All rules are stopped. Start them first.';
    if (rule.mode === 'off') return 'This rule is off. Switch it on first.';
    return this.runRule(id, rule, await this.ruleFacts(Date.now(), [id], false));
  }

  /** Does it, after a last look that it still makes sense. Returns what is needed to take it back, or the problem as text. */
  private async perform(act: Act, by: string): Promise<{ made: string } | string> {
    const product = 'product' in act ? this.products().find(({ id }) => id === act.product) : undefined;
    switch (act.do) {
      case 'task': {
        const made = this.addTodo({ title: act.title, detail: act.detail, member: null, by, urgent: act.urgent, due: Date.now() + act.days * DAY });
        return typeof made === 'string' ? made : { made: String(made.id) };
      }
      case 'assign':
        if (this.order(act.order)?.status !== 'new' || this.extras([act.order])[act.order].assigned) return 'Someone has taken this order already.';
        return this.assign([act.order], act.member) ? { made: '' } : 'This person is not in the team any more.';
      case 'rescue': {
        const chat = await (await mainDesk(this.env)).start(act.awb);
        return chat ? { made: chat.id } : 'This delivery is not known any more.';
      }
      case 'sale':
        if (product?.hidden !== act.on) return `It is ${act.on ? 'on' : 'off'} sale already.`;
        this.changeProduct(act.product, { hidden: !act.on });
        if (!act.on) this.sql.exec('INSERT INTO rule_off VALUES (?)', act.product);
        return { made: '' };
      case 'price':
        if (product?.price !== act.from) return 'The price was changed since then.';
        this.changeProduct(act.product, { price: act.to });
        return { made: '' };
      case 'offer': {
        const { whatsapp, email } = this.suggestions().find(({ group }) => group === 'checkout')!;
        const made = await this.propose({ group: 'checkout', percent: act.percent, message: GROUPS.checkout.message, whatsapp: whatsapp > 0, email: email > 0, days: 3 }, by, null);
        return typeof made === 'string' ? made : { made: String(made.id) };
      }
      case 'review': return this.askForReview(act.order, act.product);
    }
  }

  private async askForReview(id: string, product: string): Promise<{ made: string } | string> {
    const { customer, name } = this.order(id)!;
    const [what, url] = [productById(product)!.name, `${this.site()}/#/p/${product}`];
    const text = `Hi ${name.startsWith('Demo ') ? 'there' : name.split(' ')[0]}, how do you like your ${what}? A short review helps the next shopper to choose. Thank you.`;
    const phone = this.shopPhone() ? this.phoneFor(id) : null;
    const email = customer && this.reviewMail(customer);
    if (phone) await this.say(phone, `${text}\n\n${url}`);
    else if (email) this.queueMail({ to: email, who: customer!, kind: 'news', subject: `How do you like your ${what}?`, text, product, button: { label: 'Write a review', url } });
    else return 'This customer cannot get messages any more.';
    return { made: customer! };
  }

  /** A product that somebody put on or off sale by hand is no longer the rule's business. */
  override changeProduct(...[id, change, source]: Parameters<FestivalPlans['changeProduct']>): boolean {
    if (change.hidden !== undefined) this.sql.exec('DELETE FROM rule_off WHERE product = ?', id);
    return super.changeProduct(id, change, source);
  }

  // Questions, the log and the way back

  /** Your yes or no to a question. Returns the problem as text, or null. */
  async answer(id: number, yes: boolean, name: string): Promise<string | null> {
    const row = this.rows(`SELECT * FROM automation_log WHERE id = ? AND state = 'waiting'`, id)[0];
    if (!row) return 'This question is answered already, or it is not needed any more.';
    const made = yes ? await this.perform(JSON.parse(row.act as string) as Act, `your rule “${RULES[row.rule as RuleId].name}”`) : { made: '' };
    if (typeof made === 'string') this.sql.exec('DELETE FROM automation_log WHERE id = ?', id);
    else this.sql.exec('UPDATE automation_log SET at = ?, state = ?, made = ?, by = ? WHERE id = ?', Date.now(), yes ? 'done' : 'refused', made.made, name, id);
    this.settleQuestions();
    return typeof made === 'string' ? `Nothing was done. ${made}` : null;
  }

  /** Takes back what a rule did. Returns the problem as text, or null. */
  async undoRule(id: number, name: string): Promise<string | null> {
    const row = this.rows(`SELECT * FROM automation_log WHERE id = ? AND state = 'done'`, id)[0];
    const act = JSON.parse((row?.act as string | undefined) ?? 'null') as Act | null;
    if (!act || !canUndo(act)) return 'This cannot be taken back.';
    const problem = await this.takeBack(act, Number(row.made), name);
    if (!problem) this.sql.exec(`UPDATE automation_log SET at = ?, state = 'undone', by = ? WHERE id = ?`, Date.now(), name, id);
    return problem;
  }

  private async takeBack(act: Act, made: number, name: string): Promise<string | null> {
    const product = 'product' in act ? this.products().find(({ id }) => id === act.product) : undefined;
    switch (act.do) {
      case 'task': return this.sql.exec('DELETE FROM todos WHERE id = ? AND done_at IS NULL RETURNING id', made).toArray().length ? null : 'This task is done already.';
      case 'assign':
        if (this.extras([act.order])[act.order].assigned?.id !== act.member) return 'Someone else has this order now.';
        this.assign([act.order], '');
        return null;
      case 'sale':
        if (product?.hidden === act.on) return 'You have changed it since then.';
        this.changeProduct(act.product, { hidden: act.on });
        return null;
      case 'price':
        if (product?.price !== act.to) return 'The price was changed since then. You can set it on the page Products.';
        this.changeProduct(act.product, { price: act.from });
        return null;
      case 'offer': {
        const decided = await this.decide(made, { yes: false, why: 'other', note: '' }, name);
        return typeof decided === 'string' ? decided : null;
      }
      default: return 'A message that was sent cannot be taken back.';
    }
  }

  ruleLog({ rule = '', state = '', page }: { rule?: string; state?: string; page: number }): { rows: LogEntry[]; total: number; pageSize: number } {
    const where = `WHERE state != 'waiting' AND (? = '' OR rule = ?) AND (? = '' OR state = ?)`;
    const values = [rule, rule, state, state];
    return {
      rows: this.rows(`SELECT * FROM automation_log ${where} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`, ...values, PAGE, (page - 1) * PAGE).map(readEntry),
      total: this.rows(`SELECT COUNT(*) AS n FROM automation_log ${where}`, ...values)[0].n as number, pageSize: PAGE,
    };
  }

  /** What came of it, in one sentence. */
  private async resultOf(id: RuleId, done: Row[]): Promise<string | null> {
    if (!done.length) return null;
    const acts = done.map(({ act }) => JSON.parse((act as string | null) ?? 'null') as Act | null);
    const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const has = (query: string, ...values: SqlStorageValue[]) => this.rows(query, ...values).length > 0;
    const good = (test: (act: Act, row: Row) => boolean) => acts.filter((act, index) => act && test(act, done[index])).length;
    if (RULES[id].tells) {
      const read = this.rows('SELECT COUNT(*) AS n FROM alerts WHERE key LIKE ? AND id IN (SELECT alert FROM alerts_read)', `${id} %`)[0].n as number;
      return `It told you something ${count(done.length, 'time')}. ${count(read, 'of its alerts was', 'of its alerts were')} read.`;
    }
    switch (acts[0]!.do) {
      case 'task': return `It made ${count(done.length, 'task')}. ${count(good((_, { made }) => has('SELECT 1 FROM todos WHERE id = ? AND done_at IS NOT NULL', Number(made))), 'is', 'are')} done.`;
      case 'assign': return `It gave out ${count(done.length, 'order')}. ${count(good((act) => act.do === 'assign' && !['new', 'cancelled'].includes(this.order(act.order)?.status ?? 'cancelled')), 'is', 'are')} packed or on the way.`;
      case 'rescue': {
        const chats = Object.values(await (await mainDesk(this.env)).outcomes(done.map(({ made }) => made as string)));
        return `It started ${count(done.length, 'chat')}. ${count(chats.filter(({ rescued }) => rescued).length, 'delivery is', 'deliveries are')} rescued so far.`;
      }
      case 'sale': return `It took products off sale ${count(good((act) => act.do === 'sale' && !act.on), 'time')}, and put them back ${count(good((act) => act.do === 'sale' && act.on), 'time')}.`;
      case 'price': {
        const orders = this.realOrders(Date.now() - 60 * DAY).filter(({ status }) => status !== 'returned' && status !== 'cancelled');
        let [after, before] = [0, 0];
        for (const [index, act] of acts.entries()) {
          const at = done[index].at as number;
          for (const order of orders) for (const { id: product, qty } of order.lines) {
            if (act?.do !== 'price' || act.product !== product) continue;
            if (order.at >= at) after += qty;
            else if (order.at >= at - (Date.now() - at)) before += qty;
          }
        }
        return `It lowered prices ${count(done.length, 'time')}. These products sold ${count(after, 'piece')} since then, and ${before} in the same time before. Other things may have changed too.`;
      }
      case 'offer': return `It prepared ${count(done.length, 'offer')}. You approved ${good((_, { made }) => has(`SELECT 1 FROM proposals WHERE id = ? AND state = 'approved'`, Number(made)))}.`;
      case 'review': return `It asked ${count(done.length, 'customer')}. ${good((act, { made, at }) => act.do === 'review' && has('SELECT 1 FROM reviews WHERE who = ? AND product = ? AND at >= ?', made, act.product, at))} of them wrote a review.`;
    }
  }

  // Trying a rule, and writing one

  /** What the rule would do now, and what it would have done in the last 30 days. It changes nothing. */
  async tryRule(id: RuleId, given: Record<string, unknown>): Promise<Preview | string> {
    const settings = readSettings(id, given, this.rules()[id].settings);
    if (typeof settings === 'string') return settings;
    const now = Date.now();
    const look = async (samples: boolean) => {
      const facts = await this.ruleFacts(now, [id], samples);
      return { now: fresh(id, RULES[id].find(facts, settings), this.before(id), now), past: RULES[id].noPast ? null : replay(id, settings, facts).reverse() };
    };
    const real = await look(false);
    const all = this.samplesOn() ? await look(true) : real;
    const shown = ({ what, why, link, sample = false, at }: Found & { at?: number }): Shown => ({ at, what, why, link, sample });
    return { now: all.now.map(shown), past: all.past && all.past.slice(0, 50).map(shown), pastCount: all.past?.length ?? 0, real: { now: real.now.length, past: real.past?.length ?? 0 } };
  }

  /** Reads a rule in the merchant's own words. The draft switches nothing on. `by` says who read it: the AI, or a simple search for known words. */
  async draftRule(text: string): Promise<(Draft & { by: 'ai' | 'words' }) | string> {
    if (!this.allow('advice')) return 'Too many questions in this hour. Please try later, or choose a rule below.';
    const products = this.products();
    const draft = await askModel(this.env, rulePrompt(products), maskContacts(text), 200).then((answer) => readDraft(answer.text, products)).catch(() => null);
    return draft ? { ...draft, by: 'ai' } : { ...guessDraft(text, products), by: 'words' };
  }

  // The settings of the alerts. Some alerts come from a rule, so they share its switch and its numbers.

  alertSettings(): AlertSettings {
    const rules = this.rules();
    return {
      address: this.mailAddress(), stopped: this.stopped(),
      kinds: (Object.keys(ALERTS) as AlertKind[]).map((kind) => {
        const { on, email } = this.alertSetting(kind);
        const rule = ALERTS[kind].rule;
        return { kind, email, on: rule ? rules[rule].mode !== 'off' : on, settings: rule && rules[rule].settings };
      }),
    };
  }

  /** Returns the problem as text, or null. */
  async setAlert(kind: AlertKind, { on, email, settings = {} }: { on?: boolean; email?: boolean; settings?: Record<string, unknown> }): Promise<string | null> {
    const old = this.alertSetting(kind);
    const rule = ALERTS[kind].rule;
    const problem = rule ? await this.changeRule(rule, on === undefined ? undefined : on ? 'alone' : 'off', settings) : null;
    if (problem) return problem;
    this.saveAlertSetting(kind, { on: rule ? true : on ?? old.on, email: email ?? old.email });
    await this.lookSoon();
    return null;
  }
}

function readEntry(row: Row): LogEntry {
  const act = JSON.parse((row.act as string | null) ?? 'null') as Act | null;
  const [rule, state, what] = [row.rule as RuleId, row.state as LogState, row.what as string];
  const past = RULES[rule].tells ? `Told you: ${what}` : did(what);
  return { id: row.id as number, at: row.at as number, rule, text: state === 'waiting' || state === 'refused' ? what : past, why: row.why as string, link: row.link as string, state, by: row.by as string | null, undo: state === 'done' && canUndo(act) };
}
