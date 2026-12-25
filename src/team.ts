/** The people who work in the shop: logins, tasks, notes, campaign proposals and the activity log. */

import { Cash } from './cash.ts';
import { productById } from './catalogue.ts';
import { daysStart, istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { GROUPS, messageProblem, type Group } from './growth.ts';
import { sha256 } from './hash.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';
import { profitPerDay } from './profit.ts';
import { report, type Grouping } from './reports.ts';
import { GUEST, OWNER, type Actor, type Role } from './roles.ts';
import { DAY } from './shop.ts';
import type { OrderExtras, Task, TaskList } from './tasks.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT, role TEXT, code TEXT UNIQUE, at INTEGER, seen INTEGER);
CREATE TABLE IF NOT EXISTS assigned (order_id TEXT PRIMARY KEY, member TEXT);
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, order_id TEXT, name TEXT, text TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS todos (id INTEGER PRIMARY KEY, title TEXT, detail TEXT, member TEXT, by TEXT, urgent INTEGER, due INTEGER, at INTEGER, done_at INTEGER, done_by TEXT);
CREATE TABLE IF NOT EXISTS skips (key TEXT PRIMARY KEY, until INTEGER, name TEXT);
CREATE TABLE IF NOT EXISTS proposals (id INTEGER PRIMARY KEY, grp TEXT, input TEXT, by TEXT, app TEXT, at INTEGER, state TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, at INTEGER, member TEXT, name TEXT, app TEXT, text TEXT, link TEXT);
`;

const KEEP_ACTIVITY = 2000;
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newId = (length: number) => [...crypto.getRandomValues(new Uint8Array(length))].map((byte) => LETTERS[byte % 32]).join('');

export interface CampaignInput { group: Group; percent: number; message: string; whatsapp: boolean; days: number; starts?: number }

export class Team extends Cash {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  // Team

  /** Returns the login code once. Only its hash is kept. */
  async addMember(name: string, role: Role): Promise<{ id: string; code: string } | string> {
    const list = this.team();
    if (list.length >= 50) return 'A team has 50 people at most.';
    if (list.some((one) => one.name.toLowerCase() === name.toLowerCase())) return 'Someone in the team has this name already.';
    const id = newId(10);
    const code = [newId(4), newId(4), newId(4), newId(4)].join('-');
    this.sql.exec('INSERT INTO members VALUES (?, ?, ?, ?, ?, NULL)', id, name, role, await sha256(code), Date.now());
    return { id, code };
  }

  changeMember(id: string, role: Role): boolean {
    return this.sql.exec('UPDATE members SET role = ? WHERE id = ? RETURNING id', role, id).toArray().length > 0;
  }

  /** The login stops at once, also in AI apps. Their orders and tasks are free again. */
  removeMember(id: string): boolean {
    this.sql.exec('DELETE FROM assigned WHERE member = ?', id);
    this.sql.exec('UPDATE todos SET member = NULL WHERE member = ? AND done_at IS NULL', id);
    return this.sql.exec('DELETE FROM members WHERE id = ? RETURNING id', id).toArray().length > 0;
  }

  team(): (Actor & { seen: number | null; open: number })[] {
    const owner = { ...OWNER, seen: Number(this.get('owner_seen')) || null };
    return [owner, ...this.rows('SELECT * FROM members ORDER BY name').map((row) => ({ id: row.id as string, name: row.name as string, role: row.role as Role, seen: row.seen as number | null }))]
      .map((one) => ({ ...one, open: this.rows(`SELECT COUNT(*) AS n FROM assigned a JOIN orders o ON o.id = a.order_id WHERE a.member = ? AND o.status IN ('new', 'packed', 'shipped', 'failed')`, one.id)[0].n as number }));
  }

  async memberByCode(code: string): Promise<Actor | null> {
    const row = this.rows('SELECT * FROM members WHERE code = ?', await sha256(code.trim().toUpperCase()))[0];
    return row ? this.member(row.id as string) : null;
  }

  /** Whether anybody may look around without a login. It is off until the owner allows it. */
  guests(): boolean {
    return this.get('guests') === 'on';
  }
  letGuestsIn(on: boolean): void {
    this.set('guests', on ? 'on' : 'off');
  }

  /** Reads the role again each time, so a removed or changed login never works on. */
  member(id: string): Actor | null {
    const now = Date.now();
    if (id === OWNER.id) {
      if (now - Number(this.get('owner_seen') ?? 0) > 60_000) this.set('owner_seen', String(now));
      return OWNER;
    }
    if (id === GUEST.id) return this.guests() ? GUEST : null;
    const row = this.rows('SELECT * FROM members WHERE id = ?', id)[0];
    if (!row) return null;
    if (now - Number(row.seen ?? 0) > 60_000) this.sql.exec('UPDATE members SET seen = ? WHERE id = ?', now, id);
    return { id, name: row.name as string, role: row.role as Role };
  }

  private nameOf = (id: string | null) => (id === OWNER.id ? OWNER.name : id ? (this.rows('SELECT name FROM members WHERE id = ?', id)[0]?.name as string | undefined) ?? null : null);

  // Orders: who does them, and notes

  extras(ids: string[]): Record<string, OrderExtras> {
    return Object.fromEntries(ids.map((id) => {
      const member = this.rows('SELECT member FROM assigned WHERE order_id = ?', id)[0]?.member as string | undefined;
      const name = this.nameOf(member ?? null);
      return [id, { assigned: name ? { id: member!, name } : null, notes: this.rows('SELECT name, text, at FROM notes WHERE order_id = ? ORDER BY id', id).map((row) => ({ name: row.name as string, text: row.text as string, at: row.at as number })) }];
    }));
  }

  /** An empty member frees the orders. */
  assign(ids: string[], member: string): boolean {
    if (member && !this.nameOf(member)) return false;
    for (const id of ids) {
      if (!member) this.sql.exec('DELETE FROM assigned WHERE order_id = ?', id);
      else if (this.order(id)) this.sql.exec('INSERT OR REPLACE INTO assigned VALUES (?, ?)', id, member);
    }
    return true;
  }

  addNote(id: string, name: string, text: string): boolean {
    if (!this.order(id)) return false;
    this.sql.exec('INSERT INTO notes (order_id, name, text, at) VALUES (?, ?, ?, ?)', id, name, text, Date.now());
    return true;
  }

  /** Moves many orders one step. Orders that cannot take the step stay where they are. */
  moveMany(ids: string[], status: OrderStatus): { moved: string[]; refused: string[] } {
    const moved = ids.filter((id) => this.move(id, status));
    return { moved, refused: ids.filter((id) => !moved.includes(id)) };
  }

  // Tasks

  addTodo(todo: { title: string; detail: string; member: string | null; by: string; urgent: boolean; due: number | null }): { id: number } | string {
    if (todo.member && !this.nameOf(todo.member)) return 'This person is not in the team.';
    return { id: this.rows('INSERT INTO todos (title, detail, member, by, urgent, due, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', todo.title, todo.detail, todo.member, todo.by, todo.urgent ? 1 : 0, todo.due, Date.now())[0].id as number };
  }

  finishTodo(id: number, name: string): boolean {
    return this.sql.exec('UPDATE todos SET done_at = ?, done_by = ? WHERE id = ? AND done_at IS NULL RETURNING id', Date.now(), name, id).toArray().length > 0;
  }

  /** Hides a suggested task for a week. */
  skipTask(key: string, name: string): void {
    this.sql.exec('INSERT OR REPLACE INTO skips VALUES (?, ?, ?)', key, Date.now() + 7 * DAY, name);
  }
  unskipTask(key: string): void {
    this.sql.exec('DELETE FROM skips WHERE key = ?', key);
  }

  /** Everything that waits for a person. `business` adds what the order team does not see. */
  tasks({ chats, again, business }: { chats: number; again: string[]; business: boolean }): TaskList {
    const now = Date.now();
    const tasks: Task[] = [];
    const add = (task: Task) => tasks.push(task);
    const waiting = (status: OrderStatus) => this.ordersSince(0).filter((order) => order.status === status);
    const age = (orders: ShopOrder[]) => {
      const hours = Math.round((now - Math.min(...orders.map(({ at }) => at))) / 3_600_000);
      return `Oldest has waited ${hours < 1 ? 'less than an hour' : hours < 48 ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : `${Math.round(hours / 24)} days`}`;
    };
    const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

    if (chats) add({ key: 'chats', kind: 'chats', title: `Answer ${plural(chats, 'customer')}`, detail: 'The AI agent could not finish these chats alone.', evidence: 'A failed delivery waits for each answer', urgent: true, link: 'deliveries' });
    if (again.length) add({ key: 'again', kind: 'orders', title: `Send ${plural(again.length, 'rescued order')} out again`, detail: 'The customer agreed a new day with the AI agent.', evidence: again.slice(0, 3).join(', '), urgent: true, link: 'orders/failed', act: { label: 'Send out', path: 'orders/bulk', body: { ids: again, status: 'shipped' } } });
    for (const [status, verb, detail] of [['new', 'Pack', 'Then hand them to the courier.'], ['packed', 'Hand over', 'They are packed and wait for the courier.']] as const) {
      const orders = waiting(status);
      if (orders.length) add({ key: status, kind: 'orders', title: `${verb} ${plural(orders.length, 'order')}`, detail, evidence: age(orders), urgent: orders.some(({ at }) => now - at > DAY), link: `orders/${status}` });
    }
    for (const row of this.rows('SELECT * FROM todos WHERE done_at IS NULL ORDER BY due IS NULL, due, id')) {
      const due = row.due as number | null;
      add({ key: `todo-${row.id}`, kind: 'team', title: row.title as string, detail: row.detail as string, evidence: `From ${row.by}`, urgent: !!row.urgent || (due !== null && due < now), link: '', due: due ?? undefined, member: this.nameOf(row.member as string | null), by: row.by as string });
    }
    if (business) {
      for (const one of this.proposals().filter(({ state }) => state === 'waiting')) {
        add({ key: `proposal-${one.id}`, kind: 'campaigns', title: `Approve ${one.percent}% off for “${GROUPS[one.group].name}”`, detail: one.message, evidence: `Proposed by ${one.by}${one.app ? ` with ${one.app}` : ''}`, urgent: true, link: 'campaigns/approve' });
      }
      const groups = this.suggestions().filter(({ ready, percent }) => ready && percent > 0).sort((a, b) => b.waiting - a.waiting || b.ready - a.ready).slice(0, 3);
      for (const one of groups) add({ key: `group-${one.group}`, kind: 'campaigns', title: `Offer ${one.percent}% to “${one.name}”`, detail: one.about, evidence: `${plural(one.ready, 'customer')} can get it${one.waiting ? `, ₹${one.waiting.toLocaleString('en-IN')} in their carts` : ''}${one.real ? '' : ' (all made-up samples)'}`, urgent: false, link: `campaigns/${one.group}` });
      for (const idea of this.ideas().ideas) {
        const stock = idea.kind === 'stock';
        const [from, to] = [idea.now, idea.then].map((one) => (stock ? `${one}` : `₹${one.toLocaleString('en-IN')}`));
        add({ key: `${idea.kind}-${idea.product}`, kind: stock ? 'stock' : 'prices', title: `${stock ? 'Restock' : 'Lower the price of'} ${idea.name}`, detail: idea.why, evidence: `${from} → ${to}${stock ? ' in stock' : ''}`, urgent: stock && idea.now <= 1, link: 'ideas', act: { label: stock ? `Add ${idea.then - idea.now}` : `Set ${to}`, path: 'ideas', body: { kind: idea.kind, product: idea.product } } });
      }
    }
    const skipped = new Map(this.rows('SELECT * FROM skips WHERE until > ?', now).map((row) => [row.key as string, row.name as string]));
    const order = (list: Task[]) => list.sort((a, b) => Number(b.urgent) - Number(a.urgent));
    return {
      open: order(tasks.filter(({ key }) => !skipped.has(key))),
      skipped: tasks.filter(({ key }) => skipped.has(key)),
      done: this.rows('SELECT * FROM todos WHERE done_at IS NOT NULL ORDER BY done_at DESC LIMIT 30').map((row) => ({ id: row.id as number, title: row.title as string, at: row.done_at as number, by: row.done_by as string })),
    };
  }

  // Campaigns that wait for approval

  /** Saves a campaign without starting it. Returns the problem as text. */
  propose(input: CampaignInput, by: string, app: string | null): { id: number } | string {
    const wrong = messageProblem(input.message);
    if (wrong) return wrong;
    const group = this.suggestions().find((one) => one.group === input.group)!;
    if (!group.ready) return 'Nobody in this group can get an offer now. Everyone gets one offer a week at most.';
    if (input.percent > group.most) return `${input.percent}% is too much. More than ${group.most}% would leave you too little on one of the products.`;
    this.sql.exec(`UPDATE proposals SET state = 'replaced' WHERE state = 'waiting' AND grp = ?`, input.group);
    return { id: this.rows(`INSERT INTO proposals (grp, input, by, app, at, state) VALUES (?, ?, ?, ?, ?, 'waiting') RETURNING id`, input.group, JSON.stringify(input), by, app, Date.now())[0].id as number };
  }

  proposals() {
    return this.rows('SELECT * FROM proposals ORDER BY id DESC LIMIT 30').map((row) => ({ id: row.id as number, ...(JSON.parse(row.input as string) as CampaignInput), by: row.by as string, app: row.app as string | null, at: row.at as number, state: row.state as string, decidedBy: row.decided_by as string | null }));
  }

  /** Starting it checks the customers and the discount again. */
  async decide(id: number, yes: boolean, name: string): Promise<{ id: number } | string> {
    const waiting = this.proposals().find((one) => one.id === id && one.state === 'waiting');
    if (!waiting) return 'This proposal was decided already.';
    const { group, percent, message, whatsapp, days, starts } = waiting;
    const made = yes ? await this.startCampaign({ group, percent, message, whatsapp, days, starts }) : { id };
    if (typeof made !== 'string') this.sql.exec('UPDATE proposals SET state = ?, decided_by = ? WHERE id = ?', yes ? 'approved' : 'rejected', name, id);
    return made;
  }

  // Activity and reports

  log({ id, name, app }: Actor, text: string, link: string): void {
    this.sql.exec('INSERT INTO activity (at, member, name, app, text, link) VALUES (?, ?, ?, ?, ?, ?)', Date.now(), id, name, app ?? null, text, link);
    this.sql.exec('DELETE FROM activity WHERE id <= (SELECT MAX(id) FROM activity) - ?', KEEP_ACTIVITY);
  }

  activity({ who, page = 1 }: { who?: string; page?: number }) {
    const where = who === 'ai' ? 'app IS NOT NULL' : who === 'people' ? 'app IS NULL' : who ? 'member = ?' : '1 = 1';
    const values = who && who !== 'ai' && who !== 'people' ? [who] : [];
    const size = 40;
    return {
      total: this.rows(`SELECT COUNT(*) AS n FROM activity WHERE ${where}`, ...values)[0].n as number, pageSize: size,
      rows: this.rows(`SELECT * FROM activity WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...values, size, (page - 1) * size)
        .map((row) => ({ id: row.id as number, at: row.at as number, name: row.name as string, app: row.app as string | null, text: row.text as string, link: row.link as string })),
    };
  }

  /** The orders of the last `days` days, or of those up to the day `to`, like 2026-12-25. */
  report({ by, days, to, city, status, product }: { by: Grouping; days: number; to?: string; city?: string; status?: string; product?: string }) {
    const orders = this.ordersSince(daysStart(days)).filter((order) => (!to || istDate(order.at) <= to) && (!city || order.city.toLowerCase() === city.toLowerCase()) && (!status || order.status === status) && (!product || order.lines.some(({ id }) => id === product)));
    return { by, days, product: product && productById(product)?.name, samples: orders.some(({ sample }) => sample), rows: report(orders, this.products(), by, this.ordersSince(0)) };
  }

  /** Profit and returns for each day, for the small charts. */
  daily(days: number): { profit: number; delivered: number; ended: number }[] {
    const start = daysStart(days);
    const buckets: ShopOrder[][] = Array.from({ length: days }, () => []);
    for (const order of this.ordersSince(start)) buckets[Math.min(days - 1, Math.floor((order.at - start) / DAY))].push(order);
    const profit = profitPerDay(buckets, this.products(), this.costs());
    return buckets.map((orders, index) => ({ profit: profit[index], delivered: orders.filter(({ status }) => status === 'delivered').length, ended: orders.filter(({ status }) => ['delivered', 'returned', 'failed'].includes(status)).length }));
  }
}
