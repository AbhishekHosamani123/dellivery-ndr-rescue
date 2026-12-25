import { describe, expect, it } from 'vitest';
import { asText, forecast, nextReport, ownerReport, show, type Facts } from '../src/insight-report.ts';
import type { ShopOrder } from '../src/orders.ts';
import type { PayoutDay } from '../src/payouts.ts';
import { report } from '../src/reports.ts';
import type { LiveProduct } from '../src/shop.ts';

const DAY = 86_400_000;
const now = Date.parse('2026-12-25T12:00:00+05:30'); // A Friday.
const product = (id: string, name: string, more: Partial<LiveProduct> = {}) => ({ id, name, kind: 'shirts', group: 'clothing', price: 1000, cost: 600, stock: 50, hidden: false, ...more }) as LiveProduct;
const products = [product('linen', 'Linen Shirt'), product('tote', 'Tote', { group: 'accessories', price: 500, cost: 200 })];
const costs = { courier: 0, cash: 0, packing: 0, fixed: 0 };
let number = 0;
const order = (customer: string, daysAgo: number, more: Partial<ShopOrder> = {}): ShopOrder => {
  const lines = more.lines ?? [{ id: 'linen', qty: 1, price: 1000 }];
  const subtotal = lines.reduce((sum, { qty, price }) => sum + qty * price, 0);
  return { id: `SH-${++number}`, at: now - daysAgo * DAY, name: 'Demo', city: 'Pune', customer, lines, subtotal, shipping: 0, codFee: 0, total: subtotal, status: 'delivered', chat: null, awb: null, history: [], sample: false, ...more };
};
const read = (orders: ShopOrder[], more: Partial<Facts> = {}) => {
  const made = ownerReport({ now, days: 7, products, costs, assumed: 0, people: [], campaigns: [], codes: new Map(), reviews: [], rescue: [], cash: { wait: 7, days: [], totals: { waiting: 0, late: 0, missing: 0 } }, ...more, orders: [...orders].sort((a, b) => a.at - b.at) });
  return { ...made, chapter: (id: string) => made.chapters.find((one) => one.id === id)!, text: (id: string) => made.chapters.find((one) => one.id === id)!.text.join(' ') };
};

describe('sales', () => {
  // Two orders of ₹1,000 before, then three orders worth ₹4,500.
  const made = read([order('a', 9), order('b', 10), order('a', 1), order('b', 2), order('c', 3, { lines: [{ id: 'linen', qty: 1, price: 2500 }] })]);
  it('compares with the period before', () => {
    expect(made.text('sales')).toContain('₹4,500 in sales from 3 orders. That is ₹2,500 (125%) more than in the 7 days before.');
  });
  it('splits the change into the number of orders and their size, and both add up to it', () => {
    expect(made.text('sales')).toContain('1 more order added ₹1,000. A bigger average order (₹1,500 instead of ₹1,000) added ₹1,500.');
  });
  it('names the best day', () => {
    expect(made.text('sales')).toContain('The best day was Tuesday, 22 December, with ₹2,500. On 3 days nobody ordered.');
  });
  it('shows weekdays only when there are enough of them', () => {
    expect(made.chapter('sales').charts!.map(({ title }) => title)).not.toContain('Average sales by day of the week');
    const month = read(Array.from({ length: 29 }, (_, day) => order('a', day + 1, { lines: [{ id: 'linen', qty: 1, price: day === 4 ? 9000 : 1000 }] })), { days: 30 }); // Five days ago was a Sunday.
    expect(month.text('sales')).toContain('Sunday is your strongest day, with ₹3,000 on average.');
  });
  it('says when the time before is not complete, or when nothing was sold', () => {
    expect(made.text('sales')).toContain('Your first order came on 15 December, so the 7 days before are not complete.');
    expect(read([order('a', 9)]).text('sales')).toBe('Nobody bought anything in these 7 days. In the 7 days before, sales were ₹1,000.');
  });
});

describe('profit', () => {
  it('counts costs, discounts and returned parcels', () => {
    // 1000 − 600, 900 − 600, and ₹175 for the parcel that came back: 525 of 1900.
    const made = read([order('a', 1), order('b', 1, { discount: 100, total: 900 }), order('c', 1, { status: 'returned' })], { assumed: 1 });
    expect(made.text('profit')).toContain('You kept ₹525 after all costs. That is ₹28 of every ₹100 in sales.');
    expect(made.text('profit')).toContain('Your products cost ₹1,200. Courier, cash handling and packing cost ₹0. Returned parcels cost ₹175, and discounts took ₹100.');
    expect(made.text('profit')).toContain('1 of 2 products still cost exactly 55% of their price.');
    expect(made.chapter('profit').charts![0]).toMatchObject({ kind: 'split', rows: [{ label: 'Product costs', value: 1200 }, { label: 'Discounts', value: 100 }, { label: 'Returned parcels', value: 175 }, { label: 'You keep', value: 525 }] });
  });
  it('names products that leave too little', () => {
    expect(read([order('a', 1, { lines: [{ id: 'linen', qty: 1, price: 700 }] })]).text('profit')).toContain('1 product keeps less than ₹25 of every ₹100: Linen Shirt (₹14).');
  });
  it('says openly when money was lost', () => {
    const made = read([order('a', 1, { lines: [{ id: 'linen', qty: 1, price: 500 }] })]);
    expect(made.text('profit')).toContain('You lost ₹100.');
    expect(made.top.some(({ chapter, tone }) => chapter === 'profit' && tone === 'bad')).toBe(true);
  });
});

describe('cash from the courier', () => {
  const day = (date: string, state: PayoutDay['state'], collected: number, received: number | null): PayoutDay => ({ day: date, orders: 2, collected, due: date, state, received, missing: received === null ? 0 : collected - received, sample: false });
  const soon = day('2026-12-24', 'soon', 3000, null);
  it('names what is late and what is missing, and adds them up in the next step', () => {
    const made = read([order('a', 1)], { cash: { wait: 7, days: [soon, day('2026-12-12', 'late', 2000, null), day('2026-12-10', 'short', 1500, 900), day('2026-12-09', 'paid', 800, 800)], totals: { waiting: 5000, late: 2000, missing: 600 } } });
    expect(made.text('cash')).toContain('The courier still has ₹5,000 that your customers paid at the door. ₹2,000 of it is late.');
    expect(made.text('cash')).toContain('On 1 day since 9 December you got less than the customers had paid. ₹600 is missing.');
    expect(made.chapter('cash').tables![0].rows).toEqual([['12 December', 2, 2000, null, 2000], ['10 December', 2, 1500, 900, 600]]);
    expect(made.steps.find(({ id }) => id === 'cash')).toMatchObject({ text: 'Ask the courier for ₹2,600', why: '₹2,000 is late, and ₹600 is missing.', rupees: 2600 });
  });
  it('stays calm when nothing is late', () => {
    const made = read([order('a', 1)], { cash: { wait: 7, days: [soon], totals: { waiting: 3000, late: 0, missing: 0 } } });
    expect(made.text('cash')).toContain('None of it is late.');
    expect(made.steps.some(({ id }) => id === 'cash')).toBe(false);
  });
});

describe('products', () => {
  it('finds what runs out, and what that costs', () => {
    // 10 pieces in 30 days and 2 left: 6 days. 8 more could be sold: ₹8,000, or ₹3,200 of profit.
    const made = read([order('a', 1, { lines: [{ id: 'linen', qty: 10, price: 1000 }] })], { products: [product('linen', 'Linen Shirt', { stock: 2 }), products[1]] });
    expect(made.text('products')).toContain('One product runs out within 14 days, at the speed of the last 30 days: Linen Shirt (6 days left). In the next 30 days you could miss sales of ₹8,000.');
    expect(made.steps[0]).toMatchObject({ id: 'restock', text: 'Restock Linen Shirt', rupees: 3200, link: 'stock/plan' });
  });
  it('finds what does not sell', () => {
    expect(read([order('a', 1)]).text('products')).toContain('2 products sold one piece or none in 30 days, with 15 or more in stock: Linen Shirt and Tote. ₹40,000 of your money is in them.');
  });
  it('names what rose and what fell only from three pieces on', () => {
    const made = read([order('a', 8, { lines: [{ id: 'tote', qty: 3, price: 500 }] }), order('a', 1, { lines: [{ id: 'linen', qty: 3, price: 1000 }] })]);
    expect(made.text('products')).toContain('Grew the most: Linen Shirt (₹3,000 more). Fell the most: Tote (₹1,500 less).');
    expect(read([order('a', 8), order('a', 1), order('b', 1)]).text('products')).not.toContain('Grew');
  });
});

describe('customers', () => {
  it('tells new customers from those who came back', () => {
    const made = read([order('a', 20), order('a', 1), order('b', 2)]);
    expect(made.text('customers')).toContain('2 people bought in these 7 days: 1 for the first time, and 1 who had bought before. Repeat orders brought ₹1,000, or 50% of sales.');
    expect(made.text('customers')).toContain('Of all 2 customers so far, 50% ordered more than once. A customer has spent ₹1,500 on average, in 1.5 orders.');
  });
  it('counts what waits in the carts, and names samples', () => {
    const person = { id: 'x', name: 'Demo', city: 'Pune', sample: true, orders: 0, spent: 0, last: 0, bought: [], looked: null, group: 'cart' as const, cart: { lines: [{ id: 'linen', qty: 2 }], at: now - DAY, checkout: false } };
    const made = read([order('a', 1)], { people: [person] });
    expect(made.text('customers')).toContain('1 person left something in the cart. It is worth ₹2,000. All of them are made-up samples.');
    expect(made.steps.find(({ id }) => id === 'carts')).toMatchObject({ rupees: 800, link: 'campaigns/cart' });
  });
});

describe('campaigns', () => {
  const campaign = { id: 3, group: 'cart' as const, percent: 10, status: 'ended', starts: now - 6 * DAY, ends: now - 2 * DAY, people: 5, samples: 3, held: 0, seen: 2 };
  it('counts only orders that used the code and were not sent back', () => {
    const coupon = { coupon: 'BACK10', discount: 100, total: 900 };
    const made = read([order('a', 3, coupon), order('b', 3, { ...coupon, status: 'returned' }), order('c', 3)], { campaigns: [campaign], codes: new Map([['BACK10', 3]]) });
    // One sale of ₹900 with a cost of ₹600, and one parcel back for ₹175.
    expect(made.text('campaigns')).toContain('1 campaign ran, and 2 real shoppers saw an offer. 1 order used a code and brought ₹900. The discounts took ₹100, and ₹125 was left after their costs.');
    expect(made.text('campaigns')).toContain('3 made-up customers in these groups can never see an offer, so they are not counted.');
  });
  it('says that some people got no offer on purpose', () => {
    const made = read([order('a', 3, { coupon: 'BACK10' })], { campaigns: [{ ...campaign, people: 25, held: 2 }], codes: new Map([['BACK10', 3]]) });
    expect(made.text('campaigns')).toContain('So 2 people got no offer on purpose.');
    expect(made.text('campaigns')).not.toContain('everyone in the group');
  });
  it('leaves out campaigns of another time', () => {
    expect(read([order('a', 1)], { campaigns: [{ ...campaign, starts: now - 40 * DAY, ends: now - 30 * DAY }] }).text('campaigns')).toBe('No campaign ran in these 7 days.');
  });
});

describe('deliveries', () => {
  const many = (city: string, arrived: number, back: number) => [...Array.from({ length: arrived }, () => order('a', 2, { city })), ...Array.from({ length: back }, () => order('b', 2, { city, status: 'returned' }))];
  it('names a city only when it stands out clearly', () => {
    // 6 of 12 in Delhi against 2 of 40 elsewhere. With 5% it would have been 0.6, so 5.4 × ₹175.
    const made = read([...many('Delhi', 6, 6), ...many('Pune', 38, 2)]);
    expect(made.text('deliveries')).toContain('Delhi sends the most back: 6 of 12 parcels, or 50%. In your other cities it is 5%.');
    expect(made.steps.find(({ id }) => id === 'city')).toMatchObject({ rupees: 945 });
    expect(read([...many('Delhi', 9, 1), ...many('Pune', 18, 2)]).text('deliveries')).toContain('No city sends back clearly more parcels than the others.');
  });
  it('shows what the AI agent rescued, and puts waiting customers first', () => {
    const made = read(many('Pune', 3, 0), { rescue: [{ reason: 'COD_NOT_READY', chats: 3, rescued: 2, waiting: 1 }, { reason: 'ADDRESS_ISSUE', chats: 1, rescued: 1, waiting: 0 }] });
    expect(made.text('deliveries')).toContain('The AI agent chatted with 4 customers whose delivery had failed, and rescued 3 of these parcels (75%). The most common reason was “Cash was not ready”, 3 times.');
    expect(made.steps[0]).toMatchObject({ id: 'chats', urgent: true });
  });
});

describe('reviews', () => {
  it('counts the time of the report only, and says when there are too few', () => {
    const made = read([order('a', 1)], { reviews: [{ name: 'Tote', stars: 1, at: now - DAY }, { name: 'Linen Shirt', stars: 5, at: now - DAY }, { name: 'Linen Shirt', stars: 1, at: now - 30 * DAY }] });
    expect(made.text('reviews')).toBe('2 reviews with 3.0 of 5 stars on average. That is too few to judge by. 1 shopper gave only one or two stars, for Tote.');
  });
});

describe('forecast', () => {
  /** One order at noon on each full day of the last weeks. */
  const weeks = (count: number, price: (week: number) => number) => Array.from({ length: count * 7 }, (_, day) => order('a', day + 1, { lines: [{ id: 'linen', qty: 1, price: price(Math.floor(day / 7)) }] })).sort((a, b) => a.at - b.at);
  it('adds up the usual weekdays', () => {
    expect(forecast(weeks(8, () => 1000), now)).toMatchObject({ likely: 30_000, low: 30_000, high: 30_000 });
  });
  it('gets wider when the weeks go up and down', () => {
    // Weeks of ₹700 and ₹1,400 by turns: ₹1,050 on average, with a spread of ₹374.
    const { likely, low, high, week } = forecast(weeks(8, (one) => (one % 2 ? 100 : 200)), now)!;
    expect(likely).toBeCloseTo(4500);
    expect(high - likely).toBeCloseTo(1.28 * 374.17 * Math.sqrt(30 / 7 + (30 / 7) ** 2 / 8), 0);
    expect(likely - low).toBeCloseTo(high - likely);
    expect(week.sales).toBeCloseTo(1050);
  });
  it('never goes below zero, and says nothing with less than four full weeks', () => {
    expect(forecast(weeks(4, (one) => (one ? 0 : 5000)), now)!.low).toBe(0);
    expect(forecast(weeks(3, () => 1000), now)).toBeNull();
    expect(read(weeks(3, () => 1000)).text('next')).toContain('too little to look ahead');
  });
});

describe('the whole report', () => {
  const made = read(Array.from({ length: 60 }, (_, day) => order(`c${day % 9}`, day, { sample: true, city: day % 2 ? 'Pune' : 'Delhi', status: day % 11 ? 'delivered' : 'returned' })), { days: 30 });
  it('starts with sales, and has three points and seven steps at most', () => {
    expect(made.top[0].chapter).toBe('sales');
    expect(made.top.length).toBeLessThanOrEqual(3);
    expect(made.steps.length).toBeLessThanOrEqual(7);
  });
  it('says that the orders are made up', () => {
    expect(made.note).toBe('All 30 orders in this report are made up, so that it has something to show.');
  });
  it('has every chapter in the email, without holes', () => {
    const text = asText(made);
    for (const { title } of made.chapters) expect(text).toContain(title);
    expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
  });
  it('works for a shop without orders', () => {
    const empty = read([]);
    expect(asText(empty)).not.toMatch(/undefined|NaN|Infinity|null/);
    expect(empty.note).toBe('There are no orders in this time.');
  });
  it('writes figures the Indian way', () => {
    expect([show(1234567, 'rupees'), show(-50, 'rupees'), show(12.6, 'percent'), show(0.4, 'hours'), show(72, 'hours'), show(4.25, 'stars')]).toEqual(['₹12,34,567', '−₹50', '13%', 'Under 1 hour', '3 days', '4.3 of 5']);
  });
});

describe('the next report by email', () => {
  const at = (time: string) => Date.parse(`${time}+05:30`);
  it('goes out on Monday or on the first of the month, at 8', () => {
    expect(nextReport('week', now)).toBe(at('2026-12-28T08:00'));
    expect(nextReport('month', now)).toBe(at('2027-01-01T08:00'));
    expect(nextReport('week', at('2026-12-28T07:59'))).toBe(at('2026-12-28T08:00'));
    expect(nextReport('week', at('2026-12-28T08:00'))).toBe(at('2027-01-04T08:00'));
  });
});

describe('new groupings in the report builder', () => {
  const orders = [order('a', 40), order('a', 3, { lines: [{ id: 'linen', qty: 5, price: 1000 }] }), order('b', 2, { discount: 100, total: 900 })];
  it('knows who had bought before, also when that order is not in the list', () => {
    expect(report(orders.slice(1), products, costs, 'customer', orders).map(({ key, sales }) => [key, sales])).toEqual([['Returning customer', 5000], ['New customer', 900]]);
  });
  it('keeps the sizes in their order', () => {
    expect(report(orders, products, costs, 'size').map(({ key }) => key)).toEqual(['Under ₹1,000', '₹1,000 to ₹1,999', '₹5,000 and more']);
  });
});
