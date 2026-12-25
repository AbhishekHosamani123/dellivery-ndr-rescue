import { expect, test } from 'vitest';
import { couponOff, fill, GROUPS, messageProblem, people, safePercent, type Group, type Person } from '../src/growth.ts';
import { emailWords, languageOf, LANGUAGES, standardText, whatsappText } from '../src/messages.ts';
import { aiProblem, writeMessage } from '../src/offer-writer.ts';
import { afterQuiet, ago, boughtFrom, cameBack, controlGroup, fitPercent, ideaRests, intent, leftOut, mayWrite, readRules, reason, RULES, stepsOf, verdict, type Step } from '../src/offers.ts';
import type { Language } from '../src/understand.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-12-25T12:00:00+05:30');
const product = (id: string, name: string, price: number, cost: number, stock = 9) => ({ id, name, price, was: price, cost, stock, hidden: false, kind: 'shirt', gender: 'men', about: '', sizes: [], words: [] }) as never as Parameters<typeof reason>[2] & object;
const linen = product('linen-shirt', 'Linen Shirt', 900, 400);
const person = (change: Partial<Person> = {}): Person => ({ id: 'a', name: 'Asha Rao', city: 'Pune', sample: false, orders: 0, spent: 0, last: 0, bought: [], cart: null, looked: null, group: null, ...change });
const step = (kind: Step['kind'], hoursAgo: number, id: string | null = 'linen-shirt'): Step => ({ at: now - hoursAgo * HOUR, kind, product: id });
const cart = (hoursAgo: number, checkout = false, ids = ['linen-shirt']) => ({ lines: ids.map((id) => ({ id, qty: 1 })), at: now - hoursAgo * HOUR, checkout });

test('the reason is one sentence made from what the person did', () => {
  const twice = [step('cart', 30), step('cart', 3)];
  expect(reason(person({ group: 'cart', cart: cart(3) }), twice, linen, now)).toBe('Added the Linen Shirt twice, last time 3 hours ago, and did not order.');
  expect(reason(person({ group: 'cart', cart: cart(3) }), [step('cart', 3)], linen, now)).toBe('Added the Linen Shirt 3 hours ago, and did not order.');
  expect(reason(person({ group: 'checkout', cart: cart(1, true, ['linen-shirt', 'b', 'c']) }), [], linen, now)).toBe('Reached checkout with the Linen Shirt and 2 more products 1 hour ago, and did not order.');
  expect(reason(person({ group: 'interested', looked: { product: 'linen-shirt', times: 4, at: now - 2 * DAY } }), [], linen, now)).toBe('Looked at the Linen Shirt 4 times, last time 2 days ago, and did not add it.');
  expect(reason(person({ group: 'sleeping', orders: 2, last: now - 74 * DAY }), [], linen, now)).toBe('Ordered twice, but not in the last 74 days.');
  expect(reason(person({ group: 'once', orders: 1, last: now - 20 * DAY }), [], linen, now)).toBe('Ordered once, 20 days ago.');
  expect(reason(person({ group: 'best', orders: 5, spent: 128450, last: now - 12 * DAY }), [], linen, now)).toBe('Ordered 5 times, for ₹1,28,450 in total, last time 12 days ago.');
  expect([ago(now - 20_000, now), ago(now - 47 * HOUR, now)]).toEqual(['1 minute ago', '47 hours ago']);
});

test('times that were ordered already do not count as added again', () => {
  const steps = [step('cart', 90), step('order', 80), step('cart', 3)];
  expect(reason(person({ group: 'cart', orders: 1, last: now - 80 * HOUR, cart: cart(3) }), steps, linen, now)).toBe('Added the Linen Shirt 3 hours ago, and did not order.');
});

test('a safe discount leaves 15% of the price, and ₹150 a piece from ₹1,000 on', () => {
  expect(safePercent({ price: 900, cost: 400 })).toBe(47); // 477 is left: 400 cost and 77, which is 16%.
  expect(safePercent({ price: 899, cost: 899 })).toBe(0);
  expect(safePercent({ price: 1000, cost: 700 })).toBe(15); // 15% of the price alone would allow 17%.
  for (const [price, cost] of [[1000, 700], [1499, 1100], [2499, 900], [799, 500], [399, 340]]) {
    const percent = safePercent({ price, cost });
    const left = (off: number) => price - Math.round((price * off) / 100);
    const enough = (off: number) => (left(off) - cost) / left(off) >= 0.149 && (price < 1000 || left(off) - cost >= 149);
    expect(percent === 0 || enough(percent)).toBe(true);
    expect(enough(percent + 2)).toBe(false);
  }
  // A code that is safe for one product takes nothing off a product where it is not.
  expect(couponOff(20, [{ product: product('a', 'A', 1000, 500) as never, qty: 1 }, { product: product('b', 'B', 1000, 800) as never, qty: 1 }])).toEqual({ discount: 200, without: ['B'] });
});

test('people who only looked get less than people who left at checkout', () => {
  const offers = (group: Group) => [[true, true], [true, false], [false, true], [false, false]].map(([back, bought]) => fitPercent(group, linen, { back, bought }).percent);
  expect(Math.max(...offers('interested'))).toBeLessThan(Math.min(...offers('checkout')));
  expect(fitPercent('checkout', linen, { back: true, bought: false })).toEqual({ percent: 12, safe: 47, how: ['10% is usual for “Left at checkout”.', '2% more, because they came back to it.'] });
  expect(fitPercent('checkout', product('b', 'B', 900, 710), { back: true, bought: false })).toMatchObject({ percent: 7, safe: 7, how: [expect.anything(), expect.anything(), 'Lowered to 7%, the most that is safe for this product.'] });
  expect(cameBack([step('view', 30), step('view', 2)], 'linen-shirt')).toBe(true);
  expect(cameBack([step('view', 3), step('view', 2)], 'linen-shirt')).toBe(false);
});

test('the intent score adds up what a person did', () => {
  const steps = [step('view', 30), step('view', 5), step('cart', 4), step('checkout', 3, null)];
  const hot = intent(person({ orders: 1, last: now - 40 * DAY, cart: cart(3, true) }), steps, now);
  expect(hot.why.map(({ points }) => points)).toEqual([4, 15, 25, 20, 20, 10]);
  expect(hot.score).toBe(94);
  expect(intent(person({ orders: 1, last: now - 40 * DAY }), [], now)).toEqual({ score: 10, why: [{ points: 10, text: 'Ordered here before' }] });
  expect(intent(person({ cart: cart(200) }), Array.from({ length: 40 }, () => step('view', 1)), now).score).toBeLessThanOrEqual(100);
});

test('samples without steps get them from their cart and views', () => {
  expect(stepsOf(person({ cart: cart(3, true) }), []).map(({ kind }) => kind)).toEqual(['cart', 'checkout']);
  expect(stepsOf(person({ looked: { product: 'linen-shirt', times: 3, at: now } }), [])).toHaveLength(3);
  expect(stepsOf(person({ cart: cart(3) }), [step('cart', 3)])).toHaveLength(1);
});

test('everyone who is left out has one clear reason', () => {
  const fine = { resting: false, out: false, channels: ['shop' as const], product: linen, percent: 10 };
  expect(leftOut(fine)).toBeNull();
  expect(leftOut({ ...fine, resting: true, out: true })).toBe('resting');
  expect(leftOut({ ...fine, out: true })).toBe('out');
  expect(leftOut({ ...fine, channels: [] })).toBe('unreachable');
  expect(leftOut({ ...fine, product: product('a', 'A', 900, 400, 0) })).toBe('soldout');
  expect(leftOut({ ...fine, percent: 2 })).toBe('unsafe');
});

test('someone who left and came back to order needs no offer', () => {
  expect(boughtFrom([step('cart', 30), step('checkout', 29.9, null), step('order', 5)], now)).toBe('checkout');
  expect(boughtFrom([step('view', 30), step('order', 5)], now)).toBe('interested');
  expect(boughtFrom([step('view', 30), step('order', 5, 'other')], now)).toBeNull();
  expect(boughtFrom([step('cart', 5.05), step('checkout', 5.02, null), step('order', 5)], now)).toBeNull(); // In one go.
});

test('people who are in the shop now are left alone', () => {
  const shopper = { who: 'a', name: 'A', city: 'Pune', sample: false };
  const group = (minutes: number, here?: Set<string>) => people([], [{ ...shopper, lines: [{ id: 'x', qty: 1 }], at: now - minutes * 60_000, checkout: false }], [], now, here)[0].group;
  expect([group(5), group(30), group(30, new Set(['a']))]).toEqual([null, 'cart', null]);
});

test('offers wait for the end of the quiet hours in India', () => {
  const at = (time: string) => Date.parse(`2026-12-25T${time}:00+05:30`);
  expect(afterQuiet(at('20:59'), RULES)).toBe(at('20:59'));
  expect(afterQuiet(at('21:00'), RULES)).toBe(at('09:00') + DAY);
  expect(afterQuiet(at('02:30'), RULES)).toBe(at('09:00'));
  expect(afterQuiet(at('09:00'), RULES)).toBe(at('09:00'));
  expect(afterQuiet(at('14:00'), { ...RULES, quietFrom: 13, quietTo: 15 })).toBe(at('15:00'));
  expect(afterQuiet(at('02:30'), { ...RULES, quietFrom: 9, quietTo: 9 })).toBe(at('02:30')); // No quiet hours.
});

test('limits for a person and for a day', () => {
  expect(mayWrite('whatsapp', { today: 0, person: 2 }, RULES)).toBe('no');
  expect(mayWrite('whatsapp', { today: 100, person: 1 }, RULES)).toBe('later');
  expect(mayWrite('email', { today: 100, person: 1 }, RULES)).toBe('yes');
  expect(readRules({ quietFrom: 22, stopped: true }, RULES)).toEqual({ ...RULES, quietFrom: 22, stopped: true });
  expect(readRules({ perWeek: 0 }, RULES)).toMatch('1 to 7');
  expect(readRules({ emailPerDay: '5' }, RULES)).toMatch('emails');
});

test('the comparison group is 10%, always the same people, and only in bigger campaigns', () => {
  const ids = Array.from({ length: 100 }, (_, index) => `person-${index}`);
  const held = controlGroup(7, ids);
  expect(held.size).toBe(10);
  expect(controlGroup(7, [...ids].reverse())).toEqual(held);
  expect(controlGroup(8, ids)).not.toEqual(held);
  expect(controlGroup(7, ids.slice(0, 19)).size).toBe(0);
  expect(controlGroup(7, ids.slice(0, 20)).size).toBe(2);
});

test('the result says when it is too early, and does not call chance a success', () => {
  const result = { people: 180, buyers: 40, held: 20, heldBuyers: 0, profit: 9000, over: true };
  expect(verdict(result)).toEqual({ tone: 'good', text: 'It worked. 22% of the people with the offer ordered, and 0% of those without it. ₹9,000 profit is left.' });
  expect(verdict({ ...result, profit: -5 }).tone).toBe('warn');
  expect(verdict({ ...result, buyers: 20, heldBuyers: 2 }).text).toMatch('can be chance');
  expect(verdict({ ...result, people: 12, held: 0 }).text).toBe('Too early to say. Only 12 real people were in this campaign, and a result needs 20.');
  expect(verdict({ ...result, people: 0, held: 0 }).text).toMatch('made-up');
  expect(verdict({ ...result, held: 0, buyers: 0 }).text).toMatch('did not work');
});

test('a rejected idea stays away for 30 days, but a smaller discount may come back', () => {
  const no = { at: now - 3 * DAY, why: 'discount' as const, percent: 10 };
  expect(ideaRests(no, 10, now)).toMatch('Suggest less than 10%');
  expect(ideaRests(no, 8, now)).toBeNull();
  expect(ideaRests({ ...no, why: 'people' }, 8, now)).toMatch('wrong people');
  expect(ideaRests({ ...no, why: 'people', at: now - 31 * DAY }, 8, now)).toBeNull();
});

test('every standard text is complete, in its own language, and reads well without a name', () => {
  for (const group of Object.keys(GROUPS) as Group[]) {
    for (const language of Object.keys(LANGUAGES) as Language[]) {
      const text = standardText(group, language);
      expect(messageProblem(text)).toBeNull();
      expect(aiProblem(text, language)).toBeNull();
      const filled = fill(text, { name: 'Shopper 4F2A', product: 'Linen Shirt', offer: '10%', code: 'CART-ABCD', until: '28 December' });
      expect(filled).not.toMatch(/Shopper|[{}]| ,/);
    }
  }
  expect(fill(GROUPS.cart.message, { name: 'Asha Rao', product: 'Linen Shirt', offer: '10%', code: 'CART-ABCD', until: '28 December' })).toBe('Hi Asha, we saved your cart. Take 10% off your Linen Shirt with code CART-ABCD, until 28 December.');
  expect(fill(GROUPS.cart.message, { name: 'Demo Customer', product: '$& Shirt', offer: '10%', code: 'C', until: 'D' })).toMatch('Hi there, we saved your cart. Take 10% off your $& Shirt');
  expect(languageOf(standardText('cart', 'ta'))).toBe('ta');
  expect(whatsappText(standardText('cart', 'hi'), 'https://shop.example/o/CART-ABCDEF')).toMatch(/\n\nhttps:\/\/shop\.example\/o\/CART-ABCDEF\n\n.*STOP/);
  expect(emailWords(standardText('cart', 'hinglish'), 'White Linen Shirt', 8)).toEqual({ subject: 'White Linen Shirt par 8% off', button: 'Offer dekhein' });
});

test('the AI text is used only when it keeps the holes and promises nothing', async () => {
  const good = 'Hello {name}, we kept your {product} for you. Take {offer} off with {code}, until {until}.';
  const ai = (text: string) => ({ run: async () => ({ response: text }) }) as never as Ai;
  expect(await writeMessage(ai(`"${good}"`), 'cart', 'en')).toEqual({ message: good, byAi: true });
  for (const bad of ['', good.replace('{code}', ''), `${good} {code}`, `${good} Free delivery too.`, `${good} Only 3 left.`, `${good} See www.example.com`]) {
    expect(await writeMessage(ai(bad), 'cart', 'en')).toEqual({ message: GROUPS.cart.message, byAi: false });
  }
  expect((await writeMessage(ai(good), 'cart', 'hi')).message).toBe(standardText('cart', 'hi'));
  expect((await writeMessage({ run: async () => { throw new Error('down'); } } as never, 'cart', 'ta')).byAi).toBe(false);
});
