/** Made-up orders for the dashboard. The same day always gives the same orders. */

import { priceCart, PRODUCTS, type CartLine } from './catalogue.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Ananya', 'Vihaan', 'Meera', 'Rohan', 'Sara', 'Ishaan', 'Tara', 'Dev', 'Nisha', 'Arjun', 'Zoya', 'Kiran', 'Leela', 'Aditya', 'Pooja', 'Farhan', 'Riya', 'Manish', 'Kavya', 'Imran', 'Sneha', 'Varun', 'Asha', 'Nikhil', 'Priya', 'Rahul', 'Gauri'];
const LAST = ['Mehta', 'Nair', 'Shah', 'Rao', 'Gupta', 'Iyer', 'Das', 'Khan', 'Verma', 'Joseph', 'Patel', 'Reddy', 'Pillai', 'Ali', 'Kulkarni', 'Menon'];
const PEOPLE = FIRST.length * LAST.length;
const CITIES = ['Mumbai', 'Bengaluru', 'Delhi', 'Chennai', 'Pune', 'Hyderabad', 'Kolkata', 'Jaipur'];
const HOUR = 3_600_000;

/** Everyone in the samples has their own name, so a customer keeps it from order to order. */
const person = (index: number) => ({
  id: `sample-${index}`, name: `${FIRST[index % FIRST.length]} ${LAST[(Math.floor(index / FIRST.length) + index) % LAST.length]}`, city: CITIES[index % CITIES.length],
});

/** A small random generator that starts from a number, so results repeat. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** `ago` is how many days have passed. Orders from the last three days are still on their way. */
export function sampleDay(date: string, ago: number, now: number): ShopOrder[] {
  const midnight = Date.parse(`${date}T00:00:00+05:30`);
  const next = random(midnight / HOUR);
  const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
  const count = 3 + Math.floor(next() * 4) + (weekend ? 3 : 0) + (ago < 60 ? 1 : 0);
  return Array.from({ length: count }, (_, index) => {
    // Squaring makes the first products of the shuffled list sell more than the last ones.
    const line = () => ({ id: PRODUCTS[(Math.floor(next() ** 2 * PRODUCTS.length) * 11 + 20) % PRODUCTS.length].id, qty: next() < 0.88 ? 1 : 2 });
    const first = line();
    const second = line();
    const { items, ...cost } = priceCart(next() < 0.3 && second.id !== first.id ? [first, second] : [first]);
    const at = midnight + (9 + next() * 13) * HOUR;
    const luck = next();
    const { id: customer, name, city } = person(Math.floor(next() ** 1.6 * PEOPLE));
    const path: OrderStatus[] = ago <= 3
      ? (['new', 'packed', 'shipped'] as const).slice(0, Math.max(1, Math.min(3, ago + (luck < 0.5 ? 0 : 1))))
      : luck < 0.04 ? ['new', 'cancelled']
        : luck < 0.11 ? ['new', 'packed', 'shipped', 'returned']
          : ['new', 'packed', 'shipped', 'delivered'];
    return {
      id: `SAMPLE-${date.replaceAll('-', '').slice(2)}-${index + 1}`, at, name, city, customer,
      lines: items.map(({ product, qty }) => ({ id: product.id, qty, price: product.price })), ...cost,
      status: path.at(-1)!, chat: null, awb: null,
      history: path.map((status, step) => ({ status, at: Math.min(at + step * 7 * HOUR, Math.max(at, now)) })), sample: true,
    };
  });
}

/** Carts and product views that made-up shoppers left in the last days, for the campaign pages. */
export function sampleVisits(date: string, now: number) {
  const next = random(Date.parse(`${date}T00:00:00Z`) / HOUR + 1);
  const product = () => PRODUCTS[Math.floor(next() * PRODUCTS.length)].id;
  return Array.from({ length: 38 }, (_, index) => {
    const { id: who, name, city } = person(PEOPLE - 1 - Math.floor(next() * 12) - index * 12);
    const kind = index < 14 ? 'cart' : index < 22 ? 'checkout' : 'view';
    const lines: CartLine[] = [{ id: product(), qty: 1 }];
    return { who, name, city, kind, lines, at: Math.round(now - (1 + next() * 100) * HOUR) } as const;
  });
}
