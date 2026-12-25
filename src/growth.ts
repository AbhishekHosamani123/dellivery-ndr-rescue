/** The rules behind campaigns, coupons and shop ideas. Nothing here stores or sends anything, so every rule can be tested. */

import type { CartLine, Product } from './catalogue.ts';
import type { ShopOrder } from './orders.ts';

export const DAY = 86_400_000;
/** What must be left of a price after the product's cost, whatever discount is chosen. From ₹1,000 on, also at least ₹150 a piece. */
export const LEAST_MARGIN = 0.15;
const LEAST_LEFT = 150;
const LEAST_LEFT_FROM = 1000;
/** What a returned parcel costs. The client's brief says ₹150 to ₹200. */
export const RETURN_COST = 175;
/** Someone who did nothing for this long has left the shop. */
export const LEFT_AFTER = 10 * 60_000;
export const CART_OLD_AFTER = 7 * DAY;

export type Group = 'checkout' | 'cart' | 'interested' | 'best' | 'sleeping' | 'repeat' | 'once';
/** `offer` is the usual discount, before it is fitted to the person and the product. People who only looked get the least. Every code starts with `code`. */
export const GROUPS: Record<Group, { name: string; about: string; offer: number; code: string; message: string }> = {
  checkout: { name: 'Left at checkout', about: 'Reached the last step, but did not order.', offer: 10, code: 'FINISH', message: 'Hi {name}, your {product} is still waiting. Finish your order with {offer} off. Use code {code}, until {until}.' },
  cart: { name: 'Added, did not buy', about: 'Put a product in the cart, then went away.', offer: 8, code: 'CART', message: 'Hi {name}, we saved your cart. Take {offer} off your {product} with code {code}, until {until}.' },
  interested: { name: 'Looked, did not add', about: 'Opened the same product twice or more, but never put it in the cart.', offer: 5, code: 'YOURS', message: 'Hi {name}, still thinking about the {product}? Here is {offer} off with code {code}, until {until}.' },
  best: { name: 'Best customers', about: 'Ordered 3 times or more and spent the most.', offer: 10, code: 'THANKS', message: 'Hi {name}, thank you for shopping with us so often. Here is {offer} off the {product} with code {code}, until {until}.' },
  sleeping: { name: 'Gone quiet', about: 'No order for more than 60 days.', offer: 12, code: 'MISSYOU', message: 'Hi {name}, it has been a while. Come back for {offer} off the {product} with code {code}, until {until}.' },
  repeat: { name: 'Coming back', about: 'Ordered more than once.', offer: 5, code: 'AGAIN', message: 'Hi {name}, we think you will like the {product}. Take {offer} off with code {code}, until {until}.' },
  once: { name: 'Bought once', about: 'Ordered one time so far.', offer: 8, code: 'WELCOME', message: 'Hi {name}, thank you for your first order. Take {offer} off the {product} with code {code}, until {until}.' },
};

export interface Cart { lines: CartLine[]; at: number; checkout: boolean }
export interface Person {
  id: string;
  name: string;
  city: string;
  sample: boolean;
  orders: number;
  spent: number;
  last: number;
  bought: string[];
  cart: Cart | null;
  /** The product they looked at twice or more, most recently. */
  looked: { product: string; times: number; at: number } | null;
  group: Group | null;
}

/** Turns orders, open carts and product views into customers. `views` holds only products seen twice or more, and `here` who is in the shop now. */
export function people(orders: ShopOrder[], carts: ({ who: string; name: string; city: string; sample: boolean } & Cart)[], views: { who: string; name: string; city: string; sample: boolean; product: string; times: number; at: number }[], now: number, here = new Set<string>()): Person[] {
  const all = new Map<string, Person>();
  const get = (id: string, name: string, city: string, sample: boolean) => {
    const known = all.get(id) ?? { id, name, city, sample, orders: 0, spent: 0, last: 0, bought: [], cart: null, looked: null, group: null };
    all.set(id, known);
    return known;
  };
  for (const order of orders) {
    const person = get(order.customer ?? order.id, order.name, order.city, order.sample);
    person.last = Math.max(person.last, order.at);
    if (order.status === 'cancelled' || order.status === 'returned') continue;
    person.orders++;
    person.spent += order.total;
    for (const { id } of order.lines) if (!person.bought.includes(id)) person.bought.push(id);
  }
  for (const { who, name, city, sample, lines, at, checkout } of carts) {
    const person = get(who, name, city, sample);
    if (lines.length && at > person.last && now - at < CART_OLD_AFTER) person.cart = { lines, at, checkout };
  }
  for (const { who, name, city, sample, product, times, at } of views) {
    const person = get(who, name, city, sample);
    if (!person.bought.includes(product)) person.looked ??= { product, times, at };
  }
  const spent = [...all.values()].filter(({ orders: count }) => count >= 3).map((person) => person.spent).sort((a, b) => b - a);
  const mostSpent = spent[Math.floor(spent.length / 5)] ?? 0;
  for (const person of all.values()) person.group = here.has(person.id) ? null : groupOf(person, mostSpent, now);
  return [...all.values()];
}

/** Everyone is in one group at most, so nobody gets two offers. */
function groupOf({ cart, looked, orders, spent, last }: Person, mostSpent: number, now: number): Group | null {
  if (Math.max(cart?.at ?? 0, looked?.at ?? 0) > now - LEFT_AFTER) return null; // Still shopping.
  if (cart) return cart.checkout ? 'checkout' : 'cart';
  if (looked) return 'interested';
  if (!orders) return null;
  if (now - last > 60 * DAY) return 'sleeping';
  if (orders >= 3 && spent >= mostSpent) return 'best';
  return orders > 1 ? 'repeat' : 'once';
}

export type Costed = Product & { cost: number };

/** The biggest whole-number discount that still leaves enough. */
export function safePercent({ price, cost }: Pick<Costed, 'price' | 'cost'>): number {
  const lowest = Math.max(cost / (1 - LEAST_MARGIN), price >= LEAST_LEFT_FROM ? cost + LEAST_LEFT : 0);
  return Math.max(0, Math.floor((1 - lowest / price) * 100));
}

/** What a coupon takes off. Products on which it would lose money are left out, and named to the shopper. */
export function couponOff(percent: number, items: { product: Costed; qty: number }[]) {
  let discount = 0;
  const without: string[] = [];
  for (const { product, qty } of items) {
    if (percent <= safePercent(product)) discount += Math.round((product.price * percent) / 100) * qty;
    else without.push(product.name);
  }
  return { discount, without };
}

const onSale = ({ hidden, stock }: Costed) => !hidden && !!stock;
/** The product to put in someone's offer: what they left or looked at, even when it is sold out by now, or a good seller of the same kind. */
export function productFor({ cart, looked, ...person }: Person, products: Costed[], sold: Record<string, number>): Costed | null {
  const left = cart?.lines.map(({ id }) => id) ?? (looked && [looked.product]);
  if (left) return products.filter(({ id }) => left.includes(id)).sort((a, b) => Number(onSale(b)) - Number(onSale(a)) || b.price - a.price)[0] ?? null;
  const kinds = new Set(products.filter(({ id }) => person.bought.includes(id)).map(({ kind }) => kind));
  const best = products.filter((product) => onSale(product) && !person.bought.includes(product.id)).sort((a, b) => (sold[b.id] ?? 0) - (sold[a.id] ?? 0));
  return best.find(({ kind }) => kinds.has(kind)) ?? best[0] ?? null;
}

const HOLES = ['{product}', '{offer}', '{code}'];
/** Returns the problem with a campaign message, or null. */
export function messageProblem(message: string): string | null {
  const missing = HOLES.filter((hole) => !message.includes(hole));
  if (missing.length) return `The message must contain ${missing.join(' and ')}.`;
  if (message.length > 500) return 'The message can have 500 letters at most.';
  const unknown = message.match(/\{[^}]*\}/g)?.find((hole) => ![...HOLES, '{name}', '{until}'].includes(hole));
  return unknown ? `${unknown} is not known. Use {name}, {product}, {offer}, {code} and {until}.` : null;
}
/** Someone who never told us their name has a made-up one, and is greeted without it. */
export function fill(message: string, { name, ...values }: { name: string; product: string; offer: string; code: string; until: string }): string {
  const first = /^(Demo|Shopper) /.test(name) ? (/^hi /i.test(message) ? ' there' : '') : ` ${name.split(' ')[0]}`;
  return message.replace(/ ?\{name\}/g, () => first).replace(/\{(product|offer|code|until)\}/g, (_, key: keyof typeof values) => values[key]);
}

export interface Idea { kind: 'stock' | 'price'; product: string; name: string; now: number; then: number; why: string }

/** Suggestions to add stock before it runs out, and to lower the price of what does not sell. */
export function ideas(products: Costed[], sold: Record<string, number>): Idea[] {
  const list: (Idea & { weight: number })[] = [];
  for (const product of products) {
    if (product.hidden) continue;
    const { id, name, price, cost, stock = 0 } = product;
    const units = sold[id] ?? 0;
    const daysLeft = units ? Math.floor((stock * 30) / units) : Infinity;
    if (daysLeft < 14) {
      const then = Math.ceil((units * 45) / 30);
      list.push({ kind: 'stock', product: id, name, now: stock, then: Math.max(then, stock + 1), weight: units * price, why: stock ? `Sells ${units} a month. The stock lasts about ${daysLeft} more ${daysLeft === 1 ? 'day' : 'days'}. This is enough for 45 days.` : `Sold out. It sold ${units} in the last 30 days.` });
    } else if (units <= 1 && stock >= 15 && safePercent(product) >= 10) {
      list.push({ kind: 'price', product: id, name, now: price, then: Math.round(price * 0.9), weight: (stock * cost) / 10, why: `Only ${units} sold in 30 days, and ${stock} are in stock. After this change you still earn on each sale.` });
    }
  }
  return list.sort((a, b) => b.weight - a.weight).slice(0, 8).map(({ weight, ...idea }) => idea);
}

/** Sales, costs and returns, in total and for each product. */
export function money(orders: ShopOrder[], products: Costed[]) {
  const total = { sales: 0, cost: 0, discounts: 0, returns: 0, cancelled: 0, lost: 0, orders: orders.length, profit: 0 };
  const rows = new Map(products.map(({ id, name }) => [id, { id, name, units: 0, sales: 0, profit: 0, returned: 0 }]));
  const cities = new Map<string, { city: string; orders: number; returned: number }>();
  for (const { status, lines, subtotal, discount = 0, city } of orders) {
    const place = cities.get(city) ?? { city, orders: 0, returned: 0 };
    cities.set(city, place);
    place.orders++;
    if (status === 'cancelled') { total.cancelled++; continue; }
    if (status === 'returned') {
      total.returns++;
      total.lost += RETURN_COST;
      place.returned++;
      for (const { id, qty } of lines) rows.get(id)!.returned += qty;
      continue;
    }
    total.discounts += discount;
    for (const { id, qty, price } of lines) {
      const row = rows.get(id)!;
      const paid = price * qty * (1 - (subtotal ? discount / subtotal : 0));
      const cost = products.find((product) => product.id === id)!.cost * qty;
      row.units += qty;
      row.sales += paid;
      row.profit += paid - cost;
      total.sales += paid;
      total.cost += cost;
    }
  }
  total.profit = total.sales - total.cost - total.lost;
  return { total, products: [...rows.values()].filter(({ units, returned }) => units || returned).sort((a, b) => b.profit - a.profit), cities: [...cities.values()].sort((a, b) => b.returned / b.orders - a.returned / a.orders) };
}

const score = (value: number) => Math.round(Math.min(100, Math.max(0, value)));

/** Five simple scores out of 100. The shop's health is their average. */
export function health(input: { sales: number; salesBefore: number; delivered: number; ended: number; profit: number; products: number; low: number; customers: number; returning: number }) {
  const change = input.salesBefore ? ((input.sales - input.salesBefore) / input.salesBefore) * 100 : 0;
  const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
  const margin = share(input.profit, input.sales);
  const parts = [
    { name: 'Sales', score: score(70 + change), note: `${change >= 0 ? 'Up' : 'Down'} ${Math.abs(Math.round(change))}% on the period before` },
    { name: 'Deliveries', score: score(input.ended ? share(input.delivered, input.ended) : 100), note: input.ended ? `${Math.round(share(input.delivered, input.ended))}% arrived` : 'None finished yet' },
    { name: 'Profit', score: score(margin * 2.5), note: `${Math.round(margin)}% of sales is left. 40% or more scores 100` },
    { name: 'Stock', score: score(100 - share(input.low, input.products)), note: input.low ? `${input.low} of ${input.products} products are running out` : 'Nothing is running out' },
    { name: 'Loyalty', score: score(share(input.returning, input.customers) * 2), note: `${Math.round(share(input.returning, input.customers))}% of customers ordered again` },
  ];
  return { score: Math.round(parts.reduce((sum, part) => sum + part.score, 0) / parts.length), parts };
}
