/** The shop's rules: what each one looks for, what it does, and its limits. Nothing here stores or changes anything, so every rule can be tested and tried. */

import type { AlertKind, Tone } from './alerts.ts';
import { daysStart, istDate } from './dates.ts';
import { LEAST_MARGIN, RETURN_COST } from './growth.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** After a No or an Undo, a rule leaves the same thing alone for this many days. */
const LEFT_ALONE = 30;
/** Fewer orders than this say nothing about a week. */
const LEAST_ORDERS = 5;
const LEAST_PIECES = 5;

export type RuleId = 'order-waits' | 'share-orders' | 'big-order' | 'rescue' | 'city-returns' | 'few-left' | 'order-more' | 'sold-out' | 'slow' | 'left-checkout' | 'ask-review' | 'bad-review' | 'sales-fell' | 'goal';
export type RuleGroup = 'Orders' | 'Deliveries' | 'Stock' | 'Offers' | 'Reviews' | 'Money';
export type Mode = 'off' | 'ask' | 'alone';
export type Settings = Record<string, number>;
export interface Setting { label: string; least: number; most: number; start: number }

/** What a rule does, as plain data. So it can wait for a yes, and be taken back later. */
export type Act =
  | { do: 'task'; title: string; detail: string; urgent: boolean; days: number }
  | { do: 'assign'; order: string; member: string }
  | { do: 'rescue'; awb: string }
  | { do: 'sale'; product: string; on: boolean }
  | { do: 'price'; product: string; from: number; to: number }
  | { do: 'offer'; percent: number }
  | { do: 'review'; order: string; product: string };
/** A message that was sent cannot be taken back. */
export const canUndo = (act: Act | null) => !!act && act.do !== 'rescue' && act.do !== 'review';

export interface Found {
  /** The pause counts for this one thing. */
  thing: string;
  /** Things with the same key share one alert. */
  key?: string;
  /** Starts with a verb. A rule that only tells something gives the title of the alert. */
  what: string;
  why: string;
  link: string;
  act?: Act;
  /** It is about a made-up order, so the rule itself would leave it alone. */
  sample?: boolean;
}

/** Everything a rule may look at. */
export interface Facts {
  now: number;
  /** The last 95 days, oldest first. */
  orders: ShopOrder[];
  products: { id: string; name: string; price: number; cost: number; stock: number; hidden: boolean; /** When the merchant added it. */ since?: number }[];
  /** When the stock changed, for trying a rule on the last 30 days. */
  moves: { at: number; product: string; change: number }[];
  /** Orders that someone does. */
  assigned: string[];
  /** Who can get an order. */
  team: { id: string; name: string; open: number }[];
  /** Failed deliveries to which nobody has written. */
  failed: { awb: string; at: number }[];
  /** When shoppers went away at the last step. */
  left: number[];
  /** The biggest discount for them that still leaves enough, or 0 when they cannot get an offer now. */
  leftMost: number;
  /** Orders whose customer can get a message and has not reviewed the product yet. */
  reach: { order: string; product: string; by: string }[];
  reviews: { id: number; product: string; stars: number; at: number }[];
  /** Products that the rule itself took off sale. */
  off: string[];
}

export interface Rule {
  group: RuleGroup;
  name: string;
  /** Together one sentence. A word in {braces} is a setting, and the card shows its number there. */
  when: string;
  then: string;
  why: string;
  /** What it checks before it does anything. */
  check: string;
  settings: Record<string, Setting>;
  modes: Mode[];
  /** Set for rules that create an alert. These are on from the start. An alert that `passes` goes away when its reason is gone. */
  tells?: { kind: AlertKind; tone: Tone; passes?: true };
  daily: number;
  /** Days until it may act on the same thing again. */
  pause: number;
  /** What must be there before it can do anything, and the page for it. */
  needs?: [string, string];
  /** Why the last 30 days cannot be tried. */
  noPast?: string;
  find: (facts: Facts, set: Settings) => Found[];
}

const ON_OFF: Mode[] = ['off', 'alone'];
const ALL: Mode[] = ['off', 'ask', 'alone'];

const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const long = (ms: number) => (ms < 2 * HOUR ? count(Math.floor(ms / MINUTE), 'minute') : ms < 2 * DAY ? count(Math.floor(ms / HOUR), 'hour') : count(Math.floor(ms / DAY), 'day'));
const isSale = (status: OrderStatus) => status !== 'returned' && status !== 'cancelled';
const paid = (orders: ShopOrder[]) => orders.reduce((sum, { subtotal, discount = 0 }) => sum + subtotal - discount, 0);

/** Pieces sold in the last 30 days, by product. */
function sold({ orders, now }: Facts): Record<string, number> {
  const pieces: Record<string, number> = {};
  for (const { at, status, lines } of orders) if (at >= now - 30 * DAY && isSale(status)) for (const { id, qty } of lines) pieces[id] = (pieces[id] ?? 0) + qty;
  return pieces;
}
const lasts = (stock: number, pieces = 0) => (pieces ? Math.floor((stock * 30) / pieces) : Infinity);
const nameIn = (products: Facts['products'], id: string) => products.find((product) => product.id === id)?.name ?? 'a product';

export const RULES: Record<RuleId, Rule> = {
  'order-waits': {
    group: 'Orders', name: 'An order waits too long',
    when: 'When an order waits more than {hours} hours to be packed,', then: 'tell me.',
    why: 'The sooner a parcel leaves, the sooner you get your money.',
    check: 'Only orders that are not packed yet.',
    settings: { hours: { label: 'Hours', least: 2, most: 72, start: 24 } },
    modes: ON_OFF, tells: { kind: 'waits', tone: 'warn', passes: true }, daily: 5, pause: 1,
    find({ orders, now }, { hours }) {
      const late = orders.filter(({ status, at }) => status === 'new' && now - at >= hours * HOUR);
      if (!late.length) return [];
      // The newest of them names the alert, so one more late order is news again.
      return [{ thing: late.at(-1)!.id, key: 'late', what: `${count(late.length, 'order waits', 'orders wait')} to be packed`, why: `The oldest has waited ${long(now - late[0].at)}.`, link: 'orders/new', sample: late.every(({ sample }) => sample) }];
    },
  },
  'share-orders': {
    group: 'Orders', name: 'Give orders to the team',
    when: 'When nobody has taken a new order for {minutes} minutes,', then: 'give it to the person with the fewest orders, up to {most} each.',
    why: 'Every order has someone who looks after it.',
    check: 'Only the order team, or the managers when there is no order team.',
    settings: { minutes: { label: 'Minutes', least: 5, most: 240, start: 30 }, most: { label: 'Most orders for one person', least: 1, most: 100, start: 20 } },
    modes: ALL, daily: 50, pause: 30, needs: ['Add someone to your team first.', 'team'],
    find({ orders, assigned, team, now }, { minutes, most }) {
      const people = team.map((one) => ({ ...one }));
      return orders.filter(({ id, status, at }) => status === 'new' && !assigned.includes(id) && now - at >= minutes * MINUTE).flatMap(({ id, at, sample }) => {
        const person = people.filter(({ open }) => open < most).sort((a, b) => a.open - b.open)[0];
        if (!person) return [];
        return [{ thing: id, what: `Give order ${id} to ${person.name}`, why: `Nobody took it for ${long(now - at)}. ${person.name} has ${count(person.open++, 'open order')}.`, link: `orders/${id}`, act: { do: 'assign' as const, order: id, member: person.id }, sample }];
      });
    },
  },
  'big-order': {
    group: 'Orders', name: 'Call before a big order',
    when: 'When an order is worth ₹{amount} or more,', then: 'add a task to call the customer before you pack it.',
    why: 'A short call can save an expensive return.',
    check: 'Only orders that are not packed yet.',
    settings: { amount: { label: 'Amount in rupees', least: 500, most: 50_000, start: 3000 } },
    modes: ALL, daily: 20, pause: 30,
    find: ({ orders }, { amount }) => orders.filter(({ status, total }) => status === 'new' && total >= amount).map(({ id, total, sample }) => ({
      thing: id, what: `Add a task: call before you pack order ${id}`, why: `It is worth ${rupees(total)}, paid on delivery.`, link: `orders/${id}`,
      act: { do: 'task', title: `Call before you pack order ${id}`, detail: `${rupees(total)} to collect in cash. Ask if the address and the day are right.`, urgent: true, days: 1 }, sample,
    })),
  },
  rescue: {
    group: 'Deliveries', name: 'Write after a failed delivery',
    when: 'When a delivery failed and nobody has written for {minutes} minutes,', then: 'let the AI agent start the rescue chat.',
    why: 'The sooner someone writes, the sooner a new day is agreed.',
    check: 'Customers who asked for no messages get none.',
    settings: { minutes: { label: 'Minutes', least: 5, most: 1440, start: 30 } },
    modes: ALL, daily: 20, pause: 30, noPast: 'The shop keeps no list of when each first message went out, so the last 30 days cannot be tried.',
    find: ({ failed, now }, { minutes }) => failed.filter(({ at }) => now - at >= minutes * MINUTE).map(({ awb, at }) => ({
      thing: awb, what: `Start the rescue chat for delivery ${awb}`, why: `It failed ${long(now - at)} ago, and nobody has written yet.`, link: `deliveries/${awb}`, act: { do: 'rescue', awb },
    })),
  },
  'city-returns': {
    group: 'Deliveries', name: 'Many returns from one city',
    when: 'When {percent}% or more of the parcels to one city come back, and at least {parcels} are finished,', then: 'tell me.',
    why: `Each parcel that comes back costs you about ₹${RETURN_COST}.`,
    check: 'Counts the parcels of the last 30 days that arrived or came back.',
    settings: { percent: { label: 'Per cent', least: 5, most: 100, start: 25 }, parcels: { label: 'Finished parcels', least: 3, most: 100, start: 5 } },
    modes: ON_OFF, tells: { kind: 'returns', tone: 'warn' }, daily: 3, pause: 14,
    find({ orders, now }, { percent, parcels }) {
      const cities = new Map<string, { city: string; back: number; ended: number; sample: boolean }>();
      for (const { city, status, at, sample } of orders) {
        if (at < now - 30 * DAY || (status !== 'delivered' && status !== 'returned')) continue;
        const one = cities.get(city.toLowerCase()) ?? { city, back: 0, ended: 0, sample: true };
        cities.set(city.toLowerCase(), { city, back: one.back + Number(status === 'returned'), ended: one.ended + 1, sample: one.sample && sample });
      }
      return [...cities.values()].filter(({ back, ended }) => ended >= parcels && (back / ended) * 100 >= percent)
        .map(({ city, back, ended, sample }) => ({ thing: city.toLowerCase(), what: `Many parcels come back from ${city}`, why: `${back} of ${ended} in 30 days.`, link: 'returns', sample }));
    },
  },
  'few-left': {
    group: 'Stock', name: 'Only a few left',
    when: 'When a product has {pieces} pieces or fewer,', then: 'tell me.',
    why: 'You can order more before shoppers find it sold out.',
    check: 'Only products that are on sale.',
    settings: { pieces: { label: 'Pieces', least: 1, most: 100, start: 5 } },
    modes: ON_OFF, tells: { kind: 'stock', tone: 'warn', passes: true }, daily: 20, pause: 7,
    find: ({ products }, { pieces }) => products.filter(({ hidden, stock }) => !hidden && stock <= pieces)
      .map(({ id, name, stock }) => ({ thing: stock ? id : `${id} out`, key: id, what: stock ? `${name}: only ${stock} left` : `${name} is sold out`, why: stock ? 'Order more, or it will soon be sold out.' : 'Shoppers cannot buy it now.', link: 'stock/plan' })),
  },
  'order-more': {
    group: 'Stock', name: 'Order more in time',
    when: 'When the stock of a product lasts less than {days} days,', then: 'add a task to order more.',
    why: 'The task is there before the shelf is empty.',
    check: 'Counts with the sales of the last 30 days.',
    settings: { days: { label: 'Days', least: 2, most: 60, start: 10 } },
    modes: ALL, daily: 10, pause: 14,
    find(facts, { days }) {
      const pieces = sold(facts);
      return facts.products.flatMap(({ id, name, stock, hidden }) => {
        const left = lasts(stock, pieces[id]);
        if (hidden || left >= days) return [];
        const why = `${stock} left and ${pieces[id]} sold in 30 days. That lasts ${count(left, 'day')}.`;
        return [{ thing: id, what: `Add a task: order more of ${name}`, why, link: 'stock/plan', act: { do: 'task' as const, title: `Order more of ${name}`, detail: `${why} For the next 45 days you need about ${Math.ceil(pieces[id] * 1.5)}.`, urgent: left <= 3, days: Math.max(1, left) } }];
      });
    },
  },
  'sold-out': {
    group: 'Stock', name: 'Off sale when sold out',
    when: 'When the stock of a product falls to {pieces},', then: 'take it off sale, and put it back when new stock arrives.',
    why: 'Shoppers only see what they can buy.',
    check: 'Puts back only what this rule took off sale itself.',
    settings: { pieces: { label: 'Pieces', least: 0, most: 10, start: 0 } },
    modes: ALL, daily: 20, pause: 1,
    find: ({ products, off }, { pieces }) => products.flatMap(({ id, name, stock, hidden }) => {
      const act = (on: boolean) => ({ link: 'products', act: { do: 'sale' as const, product: id, on } });
      if (!hidden && stock <= pieces) return [{ thing: `${id} off`, what: `Take ${name} off sale`, why: stock ? `Only ${stock} left.` : 'It is sold out.', ...act(false) }];
      if (hidden && stock > pieces && off.includes(id)) return [{ thing: `${id} on`, what: `Put ${name} back on sale`, why: `New stock arrived: ${count(stock, 'piece')}.`, ...act(true) }];
      return [];
    }),
  },
  slow: {
    group: 'Stock', name: 'Lower the price of slow products',
    when: 'When the stock of a product would last more than {days} days,', then: 'make it {percent}% cheaper, once a week.',
    why: 'Stock that does not move holds your money.',
    check: `Never below the safe price, so ${LEAST_MARGIN * 100}% is always left after your cost. Only products with ${LEAST_PIECES} pieces or more that you have sold for 30 days.`,
    settings: { days: { label: 'Days', least: 45, most: 365, start: 120 }, percent: { label: 'Per cent', least: 1, most: 15, start: 5 } },
    modes: ALL, daily: 5, pause: 7, needs: ['It starts when your shop has 30 days of real orders. Before that, every product would look slow.', 'orders'],
    find(facts, { days, percent }) {
      const month = facts.now - 30 * DAY;
      if (!(facts.orders[0]?.at <= month)) return [];
      const pieces = sold(facts);
      return facts.products.flatMap(({ id, name, stock, hidden, price, cost, since = 0 }) => {
        const to = Math.max(Math.round(price * (1 - percent / 100)), safePrice(cost));
        if (hidden || since > month || stock < LEAST_PIECES || lasts(stock, pieces[id]) <= days || to >= price) return [];
        const why = `${pieces[id] ?? 'None'} sold in 30 days, and ${stock} in stock. ${pieces[id] ? `That lasts ${lasts(stock, pieces[id])} days.` : ''}`.trim();
        return [{ thing: id, what: `Lower the price of ${name} from ${rupees(price)} to ${rupees(to)}`, why, link: 'products', act: { do: 'price' as const, product: id, from: price, to } }];
      });
    },
  },
  'left-checkout': {
    group: 'Offers', name: 'Win back shoppers at checkout',
    when: 'When {people} shoppers left at checkout {hours} hours ago or more,', then: 'prepare an offer of {percent}% that you approve.',
    why: 'They wanted to buy. A small offer can bring them back.',
    check: 'Nobody gets the offer before you approve it. Not while one for them waits already, and never more than your products can afford.',
    settings: { people: { label: 'Shoppers', least: 1, most: 50, start: 3 }, hours: { label: 'Hours', least: 1, most: 72, start: 4 }, percent: { label: 'Per cent', least: 1, most: 30, start: 5 } },
    modes: ON_OFF, daily: 1, pause: 3, noPast: 'Carts are kept for 7 days only, so the last 30 days cannot be tried.',
    find({ left, leftMost, now }, { people, hours, percent }) {
      const gone = left.filter((at) => now - at >= hours * HOUR).length;
      if (gone < people || !leftMost) return [];
      const off = Math.min(percent, leftMost);
      return [{ thing: 'checkout', what: `Prepare ${off}% off for shoppers who left at checkout`, why: `${count(gone, 'shopper')} went away at the last step.${off < percent ? ` More than ${off}% would leave you too little.` : ''}`, link: 'campaigns/approve', act: { do: 'offer', percent: off } }];
    },
  },
  'ask-review': {
    group: 'Reviews', name: 'Ask for a review',
    when: 'When an order arrived {days} days ago,', then: 'ask the customer for a review, by WhatsApp or email.',
    why: 'Reviews help the next shopper to decide.',
    check: 'Only customers who wrote to your WhatsApp or gave you their email, and only once for each order.',
    settings: { days: { label: 'Days', least: 1, most: 14, start: 3 } },
    modes: ALL, daily: 30, pause: 60, needs: ['Connect WhatsApp or email first.', 'whatsapp'],
    find: ({ orders, products, reach, now }, { days }) => reach.flatMap(({ order: id, product, by }) => {
      const order = orders.find((one) => one.id === id);
      const arrived = order?.status === 'delivered' ? order.history.at(-1)!.at : 0;
      // A week later the question comes too late.
      if (now - arrived < days * DAY || now - arrived >= (days + 7) * DAY) return [];
      return [{ thing: id, what: `Ask for a review of ${nameIn(products, product)}`, why: `Order ${id} arrived ${long(now - arrived)} ago. The question goes out by ${by}.`, link: `orders/${id}`, act: { do: 'review' as const, order: id, product }, sample: order!.sample }];
    }),
  },
  'bad-review': {
    group: 'Reviews', name: 'A bad review',
    when: 'When a review has {stars} stars or fewer,', then: 'tell me, and add a task to look at it.',
    why: 'You see early when something is wrong with a product.',
    check: 'Looks at the reviews of the last 7 days.',
    settings: { stars: { label: 'Stars', least: 1, most: 4, start: 2 } },
    modes: ON_OFF, tells: { kind: 'review', tone: 'bad' }, daily: 10, pause: 30,
    find: ({ reviews, products, now }, { stars: most }) => reviews.filter(({ stars, at }) => stars <= most && now - at < 7 * DAY).map(({ id, stars, product }) => ({
      thing: `${id} ${stars}`, what: `${count(stars, 'star')} for ${nameIn(products, product)}`, why: 'Read what the shopper wrote.', link: 'reviews',
      act: { do: 'task', title: `Look at the bad review of ${nameIn(products, product)}`, detail: `It has ${count(stars, 'star')}. Check the product, and make its text clearer if shoppers expect something else.`, urgent: false, days: 2 },
    })),
  },
  'sales-fell': {
    group: 'Money', name: 'Sales fell',
    when: 'When the sales of a week are {percent}% lower than the week before,', then: 'tell me.',
    why: 'You can look for the reason while it is fresh.',
    check: `Compares the last 7 full days with the 7 days before. Those need ${LEAST_ORDERS} orders or more.`,
    settings: { percent: { label: 'Per cent', least: 10, most: 90, start: 30 } },
    modes: ON_OFF, tells: { kind: 'sales', tone: 'bad' }, daily: 1, pause: 7,
    find({ orders, now }, { percent }) {
      const today = daysStart(1, now);
      const week = (ago: number) => orders.filter(({ at, status }) => at >= today - (ago + 1) * 7 * DAY && at < today - ago * 7 * DAY && isSale(status));
      const [last, before] = [week(0), week(1)];
      const fall = Math.round((1 - paid(last) / paid(before)) * 100);
      if (before.length < LEAST_ORDERS || fall < percent) return [];
      return [{ thing: 'week', what: `Sales fell by ${fall}% in a week`, why: `${rupees(paid(last))} in the last 7 days, and ${rupees(paid(before))} in the 7 days before.`, link: 'dip', sample: before.every(({ sample }) => sample) }];
    },
  },
  goal: {
    group: 'Money', name: 'Monthly goal reached',
    when: 'When the sales of this month pass ₹{amount},', then: 'tell me.',
    why: 'Good news should reach you too.',
    check: 'Counts from the first day of the month, without returned and cancelled orders.',
    settings: { amount: { label: 'Amount in rupees', least: 1000, most: 10_000_000, start: 100_000 } },
    modes: ON_OFF, tells: { kind: 'goal', tone: 'good' }, daily: 1, pause: 31,
    find({ orders, now }, { amount }) {
      const month = istDate(now).slice(0, 7);
      const sales = orders.filter(({ at, status }) => isSale(status) && istDate(at).startsWith(month));
      return paid(sales) < amount ? [] : [{ thing: month, what: `This month’s sales passed ${rupees(amount)}`, why: `${rupees(paid(sales))} so far, from ${count(sales.length, 'order')}.`, link: 'money', sample: sales.every(({ sample }) => sample) }];
    },
  },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];
export const isRule = (id: unknown): id is RuleId => typeof id === 'string' && Object.hasOwn(RULES, id);
/** Alerts are on from the start. Whatever changes something or writes to people is off. */
export const startMode = (id: RuleId): Mode => (RULES[id].tells ? 'alone' : 'off');
export const startSettings = (id: RuleId): Settings => Object.fromEntries(Object.entries(RULES[id].settings).map(([key, { start }]) => [key, start]));

/** The lowest price that still leaves the least margin after the cost. */
export const safePrice = (cost: number) => Math.ceil(cost / (1 - LEAST_MARGIN));

const PAST: Record<string, string> = { Add: 'Added', Ask: 'Asked', Give: 'Gave', Lower: 'Lowered', Prepare: 'Prepared', Start: 'Started', Take: 'Took' };
/** "Give order SH-1 to Ravi" becomes "Gave order SH-1 to Ravi". */
export const did = (what: string) => what.replace(/^\w+/, (verb) => PAST[verb] ?? verb);

/** Puts new numbers over the old ones. Returns the problem as text. */
export function readSettings(id: RuleId, given: Record<string, unknown>, old: Settings): Settings | string {
  const next = { ...old };
  for (const [key, { label, least, most }] of Object.entries(RULES[id].settings)) {
    const value = given[key];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || (value as number) < least || (value as number) > most) return `${label}: please type a whole number from ${least.toLocaleString('en-IN')} to ${most.toLocaleString('en-IN')}.`;
    next[key] = value as number;
  }
  return next;
}

export type LogState = 'waiting' | 'done' | 'refused' | 'undone';
export interface Before { thing: string; at: number; state: LogState }

/** Leaves out what the rule did already within its pause, and what is over its limit for today. */
export function fresh(id: RuleId, found: Found[], before: Before[], now: number): Found[] {
  const { daily, pause } = RULES[id];
  const rests = ({ at, state }: Before) => state === 'waiting' || now - at < (state === 'done' ? pause : Math.max(pause, LEFT_ALONE)) * DAY;
  const today = before.filter(({ at }) => at >= daysStart(1, now)).length;
  return found.filter(({ thing }) => !before.some((one) => one.thing === thing && rests(one))).slice(0, Math.max(0, daily - today));
}

const CHECK_EVERY = 3 * HOUR;

/** What the rule would have done in the last 30 days, with the same limits. It looks at every third hour, and uses today's prices and team. */
export function replay(id: RuleId, set: Settings, facts: Facts): (Found & { at: number })[] {
  const done: (Found & Before)[] = [];
  const given = new Map<string, string>();
  const off = new Set<string>();
  const prices = new Map<string, number>();
  for (let now = facts.now - 30 * DAY; now <= facts.now; now += CHECK_EVERY) {
    const orders = facts.orders.filter(({ at }) => at <= now).map((order) => {
      if (order.history.at(-1)!.at <= now) return order;
      const history = order.history.filter(({ at }) => at <= now);
      return { ...order, history, status: history.at(-1)?.status ?? order.history[0].status };
    });
    const open = orders.filter(({ id: order, status }) => given.has(order) && isSale(status) && status !== 'delivered');
    const then: Facts = {
      ...facts, now, orders, off: [...off], assigned: [...given.keys()],
      team: facts.team.map((one) => ({ ...one, open: open.filter((order) => given.get(order.id) === one.id).length })),
      reviews: facts.reviews.filter(({ at }) => at <= now),
      products: facts.products.map((product) => ({
        ...product, price: prices.get(product.id) ?? product.price, hidden: off.has(product.id) || (product.hidden && !facts.off.includes(product.id)),
        stock: facts.moves.reduce((stock, { at, product: moved, change }) => (moved === product.id && at > now ? stock - change : stock), product.stock),
      })),
    };
    for (const one of fresh(id, RULES[id].find(then, set), done, now)) {
      done.push({ ...one, at: now, state: 'done' });
      if (one.act?.do === 'assign') given.set(one.act.order, one.act.member);
      if (one.act?.do === 'price') prices.set(one.act.product, one.act.to);
      if (one.act?.do === 'sale') { if (one.act.on) off.delete(one.act.product); else off.add(one.act.product); }
    }
  }
  return done.map(({ state, ...one }) => one);
}
