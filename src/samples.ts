/** Made-up orders and shoppers for the dashboard. The same day always gives the same ones. */

import { priceCart, PRODUCTS, searchProducts, type CartLine } from './catalogue.ts';
import { istDate, weekday } from './dates.ts';
import type { EventKind, ShopEvent } from './insights.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Ananya', 'Vihaan', 'Meera', 'Rohan', 'Sara', 'Ishaan', 'Tara', 'Dev', 'Nisha', 'Arjun', 'Zoya', 'Kiran', 'Leela', 'Aditya', 'Pooja', 'Farhan', 'Riya', 'Manish', 'Kavya', 'Imran', 'Sneha', 'Varun', 'Asha', 'Nikhil', 'Priya', 'Rahul', 'Gauri',
  'Aman', 'Bhavna', 'Chetan', 'Deepa', 'Esha', 'Faisal', 'Geeta', 'Harsh', 'Indu', 'Jatin', 'Komal', 'Lalit', 'Madhuri', 'Naveen', 'Ojas', 'Pallavi', 'Qasim', 'Rekha', 'Suresh', 'Tanvi', 'Uma', 'Vikram', 'Yash', 'Zainab', 'Ajay', 'Bina', 'Charu', 'Dinesh', 'Ekta', 'Girish',
  'Hema', 'Irfan', 'Jaya', 'Kunal', 'Lata', 'Mohit', 'Neha', 'Omkar', 'Payal', 'Rakesh', 'Shreya', 'Tarun', 'Urvi', 'Vinay', 'Yamini', 'Akash', 'Bela', 'Gopal', 'Isha', 'Kartik', 'Mira', 'Nitin', 'Prerna', 'Rajat', 'Simran', 'Tushar', 'Vidya', 'Aisha', 'Dhruv', 'Lakshmi'];
const LAST = ['Mehta', 'Nair', 'Shah', 'Rao', 'Gupta', 'Iyer', 'Das', 'Khan', 'Verma', 'Joseph', 'Patel', 'Reddy', 'Pillai', 'Ali', 'Kulkarni', 'Menon', 'Sharma', 'Singh', 'Bose', 'Chopra', 'Desai', 'Fernandes', 'Ghosh', 'Hegde', 'Jain', 'Kapoor', 'Lobo', 'Malhotra', 'Naidu', 'Oberoi', 'Pandey', 'Qureshi', 'Rathore', 'Sethi', 'Thomas', 'Usmani', 'Vyas', 'Wadhwa', 'Yadav', 'Zaveri', 'Bhatt', 'Chauhan', 'Dutta', 'Gowda', 'Joshi', 'Kaur', 'Mishra', 'Prasad', 'Roy', 'Saxena'];
const PEOPLE = FIRST.length * LAST.length;
/** Out of so many people come the orders of one day. A few leave this circle every day, and as many new ones join it. */
const REGULARS = 1500;
const NEW_PER_DAY = 2.6;
const CITIES = ['Mumbai', 'Bengaluru', 'Delhi', 'Chennai', 'Pune', 'Hyderabad', 'Kolkata', 'Jaipur'];
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How busy each hour is, from midnight on. Most people shop in the evening. */
const BUSY = [2, 1, 0.5, 0.3, 0.3, 0.5, 1, 2, 3, 4, 5, 6, 6.5, 6.5, 5.5, 5, 5, 5.5, 6.5, 8.5, 11, 12, 9, 5];
const WHOLE_DAY = BUSY.reduce((sum, weight) => sum + weight, 0);
/** What people type, the most common first, and what the shop finds for it. Some things it does not have. */
const SEARCHES = ['black dress', 'saree', 'white shirt', 'jeans', 'sneakers', 'kurta', 't shirt', 'watch', 'handbag', 'red bag', 'denim jacket', 'belt', 'shirts under 1000', 'party dress', 'tshirt', 'sarees', 'running shoes', 'hoodie', 'formal shoes', 'dresses', 'backpack', 'leather jacket', 'kids shoes', 'watches', 'belts', 'boots', 'sunglasses', 'shorts', 'hand bag', 'bags under 1500', 'skirt', 'jacket', 'white shirts', 'kurtas', 'wallet', 'black shoes', 'bag']
  .map((text) => ({ text, found: searchProducts(text).map(({ id }) => id) }));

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

const midnight = (date: string) => Date.parse(`${date}T00:00:00+05:30`);
/** A moment in the 24 hours after `start`. `part` is random, and busy hours get more of it. */
function moment(start: number, part: number): number {
  let left = part * WHOLE_DAY;
  const hour = BUSY.findIndex((weight) => (left -= weight) < 0);
  return Math.round(start + (hour + 1 + left / BUSY[hour]) * HOUR);
}

/** How the shop does in each month, from January on. October and November have the big festivals. */
const SEASON = [1.05, 0.85, 0.9, 0.95, 0.95, 0.8, 0.8, 0.95, 1.05, 1.45, 1.35, 1.1];
/** The shop grew by about a third a year, and every month has its own season. */
const busyness = (date: string) => SEASON[Number(date.slice(5, 7)) - 1] * Math.min(1.4, Math.max(0.4, 1 + (0.33 * (dayNumber(date) - Date.parse('2026-12-01') / DAY)) / 365));

/** `ago` is how many days have passed. Orders from the last three days are still on their way. */
export function sampleDay(date: string, ago: number, now: number): ShopOrder[] {
  const start = midnight(date);
  const next = random(start / HOUR);
  const weekend = [0, 6].includes(weekday(date));
  const count = Math.max(1, Math.round((6 + Math.floor(next() * 6) + (weekend ? 5 : 0)) * busyness(date)));
  return Array.from({ length: count }, (_, index) => {
    // Squaring makes the first products of the shuffled list sell more than the last ones.
    const line = () => ({ id: PRODUCTS[(Math.floor(next() ** 2 * PRODUCTS.length) * 11 + 20) % PRODUCTS.length].id, qty: next() < 0.88 ? 1 : 2 });
    const first = line();
    const second = line();
    const { items, ...cost } = priceCart(next() < 0.3 && second.id !== first.id ? [first, second] : [first]);
    const at = moment(start, next());
    const luck = next();
    const { id: customer, name, city } = person((Math.floor(next() ** 1.6 * REGULARS) + Math.floor(dayNumber(date) * NEW_PER_DAY)) % PEOPLE);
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

// Shoppers. They do more than ordering, so the insight pages have something to show.

/** Counts the days, so that weeks and seasons can repeat. */
const dayNumber = (date: string) => Date.parse(date) / DAY;

/** How many people do something on that day: more at the weekend, and up to a quarter more or fewer in the course of 90 days. `phase` keeps the steps from changing together. */
const crowd = (date: string, average: number, phase: 0 | 1 | 2, part: number) =>
  Math.round(average * (weekday(date) % 6 ? 1 : 1.4) * (1 + 0.25 * Math.sin((dayNumber(date) / 90 + phase / 3) * 2 * Math.PI)) * (0.7 + part * 0.6));

/** People look at other products than they buy, so some are looked at a lot and hardly sell. */
const looked = (part: number) => PRODUCTS[(Math.floor(part ** 1.5 * PRODUCTS.length) * 7 + 13) % PRODUCTS.length].id;

/** One visit, worked out backwards from its last step. `products` starts with the one they saw last. */
function visit(next: () => number, who: string, last: EventKind, at: number, products: string[]): ShopEvent[] {
  const steps: ShopEvent[] = [];
  const step = (kind: EventKind, more: Partial<ShopEvent> = {}) => { steps.push({ at: Math.round(at), who, kind, product: null, text: null, found: null, sample: true, ...more }); };
  const earlier = () => { at -= (0.3 + next() * 3) * 60_000; };
  if (last === 'order') { for (const product of products) step('order', { product }); earlier(); }
  if (last === 'order' || last === 'checkout') { step('checkout'); earlier(); }
  for (const product of products) {
    if (last !== 'view') { step('cart', { product }); earlier(); }
    step('view', { product });
    earlier();
  }
  if (next() < (products.length ? 0.25 : 0.04)) {
    // Some do not find what they came for: everyone who then leaves, and a few who look at something else.
    const lost = !products.length || next() < 0.05;
    const fits = SEARCHES.filter(({ found }) => (lost ? !found.length : found.includes(products.at(-1)!)));
    const search = fits[Math.floor(next() ** 2 * fits.length)];
    if (search) { step('search', { text: search.text, found: search.found.length }); earlier(); }
  }
  const from = next();
  step('visit', { source: from < (last === 'order' ? 0.2 : 0.07) ? 'offer' : from < 0.42 ? 'search' : 'direct' });
  return steps;
}

/** People who left something behind on one day. Nobody does it twice in a week. */
function leftOn(date: string) {
  const day = dayNumber(date);
  const next = random(day * 24 + 1);
  const carts = crowd(date, 7, 2, next());
  const checkouts = crowd(date, 4, 0, next());
  return Array.from({ length: carts + checkouts + 3 }, (_, index) => {
    const { id: who, name, city } = person(PEOPLE - 1 - ((day % 7) * 30 + index) * 7 - Math.floor(next() * 7));
    const kind = index < carts ? 'cart' : index < carts + checkouts ? 'checkout' : 'view';
    const lines: CartLine[] = [{ id: looked(next()), qty: 1 }];
    return { who, name, city, kind, lines, at: moment(midnight(date), next()) } as const;
  });
}

/** People who left something behind in the 7 days up to `date`, for the campaign pages. Those who only looked did it three times. */
export const sampleVisits = (date: string, now: number) =>
  Array.from({ length: 7 }, (_, ago) => istDate(midnight(date), -ago)).flatMap(leftOn).filter(({ at }) => at < now);

/** What everyone did on that day who did not order. */
function visitorsOn(date: string): ShopEvent[] {
  const day = dayNumber(date);
  const start = midnight(date);
  const next = random(day * 24 + 2);
  const looking = crowd(date, 87, 1, next());
  const leaving = crowd(date, 105, 0, next());
  const left = leftOn(date).flatMap(({ who, kind, lines: [{ id }], at }) =>
    (kind === 'view' ? [...visit(next, who, kind, at - DAY, [id]), ...visit(next, who, kind, at, [id, looked(next()), id])] : visit(next, who, kind, at, [id])));
  const others = Array.from({ length: looking + leaving }, (_, index) => {
    const who = `sample-visitor-${Math.floor(day / 10)}-${Math.floor(next() * 3000)}`; // Some of them come back within ten days.
    const products = Array.from({ length: index < looking ? 1 + Math.floor(next() ** 2 * 3) : 0 }, () => looked(next()));
    return visit(next, who, products.length ? 'view' : 'visit', moment(start, next()), products);
  });
  return [...left, ...others.flat()];
}

/** What someone did before their order. Half of them had looked at it before, up to two weeks earlier. */
function stepsBefore({ at, customer, lines }: ShopOrder): ShopEvent[] {
  const next = random(at / 1000);
  const products = lines.map(({ id }) => id);
  const steps = visit(next, customer!, 'order', at, products);
  return next() < 0.5 ? [...steps, ...visit(next, customer!, 'view', at - next() ** 3 * 14 * DAY, products)] : steps;
}

/** Every step of made-up shoppers in the last days, oldest first: before each sample order, and of those who did not order. */
export function sampleSteps(days: number, now: number): ShopEvent[] {
  const dates = Array.from({ length: days + 1 }, (_, ago) => istDate(now, -ago));
  return [...dates.flatMap((date, ago) => sampleDay(date, ago, now)).flatMap(stepsBefore), ...dates.flatMap(visitorsOn)].filter(({ at }) => at > now - days * DAY && at <= now).sort((a, b) => a.at - b.at);
}
