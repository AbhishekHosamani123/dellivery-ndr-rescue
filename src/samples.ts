/** Made-up orders for the dashboard. The same day always gives the same orders. */

import { priceCart, PRODUCTS } from './catalogue.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';

const NAMES = ['Aarav Mehta', 'Diya Nair', 'Kabir Shah', 'Ananya Rao', 'Vihaan Gupta', 'Meera Iyer', 'Rohan Das', 'Sara Khan', 'Ishaan Verma', 'Tara Joseph', 'Dev Patel', 'Nisha Reddy', 'Arjun Pillai', 'Zoya Ali', 'Kiran Kulkarni', 'Leela Menon'];
const CITIES = ['Mumbai', 'Bengaluru', 'Delhi', 'Chennai', 'Pune', 'Hyderabad', 'Kolkata', 'Jaipur'];
const HOUR = 3_600_000;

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
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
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
    const path: OrderStatus[] = ago <= 3
      ? (['new', 'packed', 'shipped'] as const).slice(0, Math.max(1, Math.min(3, ago + (luck < 0.5 ? 0 : 1))))
      : luck < 0.04 ? ['new', 'cancelled']
        : luck < 0.11 ? ['new', 'packed', 'shipped', 'returned']
          : ['new', 'packed', 'shipped', 'delivered'];
    return {
      id: `SAMPLE-${date.replaceAll('-', '').slice(2)}-${index + 1}`, at, name: pick(NAMES), city: pick(CITIES),
      lines: items.map(({ product, qty }) => ({ id: product.id, qty, price: product.price })), ...cost,
      status: path.at(-1)!, chat: null, awb: null,
      history: path.map((status, step) => ({ status, at: Math.min(at + step * 7 * HOUR, Math.max(at, now)) })), sample: true,
    };
  });
}
