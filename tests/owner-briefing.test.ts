import { describe, expect, it } from 'vitest';
import { doFirst, greeting, noteProblem, planned, worth, writeNote, yesterday } from '../src/briefing.ts';
import type { ShopOrder } from '../src/orders.ts';
import type { LiveProduct } from '../src/shop.ts';
import type { Task } from '../src/tasks.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-12-25T12:00:00+05:30'); // A Friday, so yesterday was a Thursday.
const products = [{ id: 'linen-shirt', name: 'Linen Shirt', kind: 'shirts', group: 'clothing', price: 1000, cost: 600, stock: 2, hidden: false }] as unknown as LiveProduct[];
const costs = { courier: 0, cash: 0, packing: 0, fixed: 0 };
let number = 0;
const order = (customer: string, daysAgo: number, more: Partial<ShopOrder> = {}): ShopOrder => ({
  id: `SH-${++number}`, at: now - daysAgo * DAY, name: 'Demo', city: 'Pune', customer, lines: [{ id: 'linen-shirt', qty: 1, price: 1000 }], subtotal: 1000, shipping: 0, codFee: 0, total: 1000, status: 'delivered', chat: null, awb: null, history: [], sample: false, ...more,
});
const sorted = (orders: ShopOrder[]) => orders.sort((a, b) => a.at - b.at);

describe('yesterday', () => {
  // One order on each of the last four Thursdays, and three orders yesterday.
  const thursdays = [8, 15, 22, 29].map((ago) => order('a', ago));
  const day = yesterday(sorted([...thursdays, order('a', 1), order('b', 1), order('c', 1), order('a', 0.1)]), products, costs, now);
  it('is compared with a usual day of the same weekday', () => {
    expect(day).toMatchObject({ date: '2026-12-24', weekday: 'Thursday', weeks: 4, headline: 'Yesterday you sold ₹3,000 from 3 orders, 200% more than on a usual Thursday.' });
    expect(day.figures.map(({ label, value, before }) => [label, value, before])).toEqual([['Sales', 3000, 1000], ['Orders', 3, 1], ['Average order', 1000, 1000], ['Profit', 1200, 400], ['New customers', 2, 0.25]]);
  });
  it('tells the good news that the figures show', () => {
    expect(day.good).toEqual(['Yesterday brought 200% more than a usual Thursday.', 'The last 7 days brought 200% more than the 7 days before.', '2 people bought from you for the first time yesterday.']);
  });
  it('compares nothing before there are three such weekdays', () => {
    const young = yesterday(sorted([order('a', 8), order('b', 1)]), products, costs, now);
    expect(young).toMatchObject({ weeks: 0, headline: 'Yesterday you sold ₹1,000 from 1 order.' });
    expect(young.figures[0].before).toBeUndefined();
  });
  it('says when nobody ordered', () => {
    expect(yesterday(sorted([...thursdays]), products, costs, now).headline).toBe('Nobody ordered yesterday. On a usual Thursday you sell about ₹1,000.');
    expect(yesterday([], products, costs, now)).toMatchObject({ headline: 'Nobody ordered yesterday.', good: [], facts: ['Nobody ordered yesterday.'] });
  });
});

describe('do this first', () => {
  const task = (key: string, urgent = false): Task => ({ key, kind: 'orders', title: key, detail: '', evidence: '', urgent, link: '' });
  const about = { orders: [order('a', 1, { id: 'SH-X', status: 'new', discount: 100 }), order('b', 1, { id: 'SH-Y', status: 'failed' })], products, sold: { 'linen-shirt': 12 }, again: ['SH-Y'], carts: { cart: 4096, best: 0 } };
  it('knows what a task is worth, and what that amount means', () => {
    expect(worth('new', about)).toEqual({ rupees: 900, how: 'What these orders are worth' });
    expect(worth('again', about)).toMatchObject({ rupees: 1000 });
    expect(worth('stock-linen-shirt', about)).toEqual({ rupees: 10_000, how: '10 sales you could miss in 30 days' });
    expect(worth('price-linen-shirt', about)).toEqual({ rupees: 1200, how: 'Your money in this stock' });
    expect(worth('group-cart', about)).toMatchObject({ rupees: 4096 });
    for (const key of ['group-best', 'chats', 'todo-4', 'proposal-2', 'stock-gone']) expect(worth(key, about)).toBeNull();
  });
  it('puts urgent work first, then money, and shows five at most', () => {
    const list = ['group-cart', 'todo-1', 'stock-linen-shirt', 'price-linen-shirt', 'proposal-1', 'proposal-2'].map((key) => ({ ...task(key, key === 'todo-1'), worth: worth(key, about) }));
    expect(doFirst(list).map(({ key }) => key)).toEqual(['todo-1', 'stock-linen-shirt', 'group-cart', 'price-linen-shirt', 'proposal-1']);
  });
});

describe('planned today', () => {
  it('names what happens until midnight', () => {
    const list = planned({
      campaigns: [{ group: 'cart', status: 'planned', starts: now + 5 * HOUR, ends: now + 3 * DAY }, { group: 'best', status: 'running', starts: now - DAY, ends: now + 6 * HOUR }, { group: 'once', status: 'running', starts: now - DAY, ends: now + DAY }],
      coupons: [{ code: 'XMAS', ends: now + HOUR, active: true, campaign: null }, { code: 'CART1', ends: now + HOUR, active: true, campaign: 1 }],
      tasks: [{ key: 'todo-1', kind: 'team', title: 'Call the supplier', detail: '', evidence: '', urgent: false, link: '', due: now + 6 * HOUR }], orders: [order('a', 1, { status: 'shipped' })], report: now + 3 * DAY, now,
    });
    expect(list.map(({ text }) => text)).toEqual(['The offer for “Added, did not buy” starts at 5:00 pm.', 'The offer for “Best customers” ends at 6:00 pm.', 'The coupon XMAS ends at 1:00 pm.', '“Call the supplier” is due today.', '1 parcel is on the way to customers.']);
  });
  it('greets by the Indian clock', () => {
    expect(['T03:00:00Z', 'T07:00:00Z', 'T13:00:00Z'].map((time) => greeting(Date.parse(`2026-12-25${time}`)))).toEqual(['Good morning', 'Good afternoon', 'Good evening']);
  });
});

describe('the text of the model', () => {
  const facts = 'Yesterday you sold ₹12,400 from 6 orders, 18% more than on a usual Thursday.\nThe last 7 days brought ₹77,895, 15% less than the 7 days before.';
  it('may use only the numbers of the facts', () => {
    expect(noteProblem('You sold ₹12,400 yesterday from 6 orders. That is 18% more than on a usual Thursday.', facts, 'en')).toBeNull();
    expect(noteProblem('You sold ₹12,500 yesterday.', facts, 'en')).toBe('The number 12500 is not in the facts.');
    expect(noteProblem('You sold ₹12,400 yesterday, 6% more than usual.', facts, 'en')).toBe('The number 6 is not in the facts.');
    expect(noteProblem('Sales were ₹18 higher.', facts, 'en')).toBe('The number 18 is not in the facts.');
  });
  it('reads Hindi and Tamil digits', () => {
    expect(noteProblem('कल आपने ₹१२,४०० की बिक्री की, ६ ऑर्डर से।', facts, 'hi')).toBeNull();
    expect(noteProblem('कल आपने ₹१२,५०० की बिक्री की।', facts, 'hi')).toBe('The number 12500 is not in the facts.');
    expect(noteProblem('நேற்று ₹௧௨,௪௦௦ விற்பனை, 6 ஆர்டர்கள்.', facts, 'ta')).toBeNull();
  });
  it('refuses numbers in words, in every language', () => {
    for (const [text, language] of [['You sold for twelve thousand rupees.', 'en'], ['Sales were almost double.', 'en'], ['You sold for 6k.', 'en'], ['Kal lagbhag barah hazaar ki sale hui.', 'hinglish'], ['कल लगभग बारह हज़ार की बिक्री हुई।', 'hi'], ['நேற்று பன்னிரண்டு ஆயிரம் ரூபாய்.', 'ta']] as const) expect(noteProblem(text, facts, language), text).toContain('is a number in words');
  });
  it('refuses the wrong language, links, and empty or endless texts', () => {
    expect(noteProblem('You sold ₹12,400.', facts, 'hi')).toBe('The text is in the wrong language.');
    expect(noteProblem('कल ₹12,400 की बिक्री हुई।', facts, 'hinglish')).toBe('The text is in the wrong language.');
    expect(noteProblem('Kal ₹12,400 ki sale hui.', facts, 'hinglish')).toBeNull();
    expect(noteProblem('See https://example.com', facts, 'en')).toBe('The text has a link in it.');
    expect(noteProblem('', facts, 'en')).toContain('empty');
    expect(noteProblem('word '.repeat(200), facts, 'en')).toContain('too long');
  });
  it('is thrown away when it is wrong, and tidied when it is right', async () => {
    const ai = (text: string) => async () => ({ text });
    expect(await writeNote(ai('"You sold ₹12,400 yesterday!\n\nThat is 18% more than usual."'), facts, 'en')).toBe('You sold ₹12,400 yesterday. That is 18% more than usual.');
    await expect(writeNote(ai('You sold ₹99,999 yesterday.'), facts, 'en')).rejects.toThrow('99999');
  });
});
