import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/catalogue.ts';
import type { Ops } from '../src/http.ts';
import type { ShopOrder } from '../src/orders.ts';
import { photoProblem, photoType, readFile, readProduct } from '../src/product-input.ts';
import { afterChange, changedWords, complaintIn, healthOf, isStrong, leftOf, nextStep, outcomeOf, pairsIn, partnersOf, usualOf, worthOf, type Facts } from '../src/product-rules.ts';
import type { Role } from '../src/roles.ts';
import { products } from '../src/routes/products.ts';
import { sampleReviews } from '../src/sample-reviews.ts';
import { sampleDay } from '../src/samples.ts';
import { copyProblem, writeCopy } from '../src/writer.ts';

const DAY = 86_400_000;
const now = Date.parse('2026-12-24T12:00:00+05:30');
const typed = { name: 'Block Print Kurta', kind: 'shirt', gender: 'men', price: 899, was: 1199, cost: 420, stock: 12, about: 'A light kurta with a hand-drawn print.', colour: 'Indigo', material: 'Cotton' };

describe('price changes', () => {
  it('raises and lowers prices, and can make them end in 9', () => {
    const before = { price: 1000, stock: 4, hidden: false };
    expect(afterChange(before, { percent: -15 }).price).toBe(850);
    expect(afterChange(before, { percent: 5, nine: true }).price).toBe(1049);
    expect(afterChange({ ...before, price: 3 }, { percent: -90, nine: true }).price).toBe(9);
    expect(afterChange(before, { hidden: true })).toEqual({ ...before, hidden: true });
  });
  it('adds or sets stock, and never goes below nothing', () => {
    const before = { price: 1000, stock: 4, hidden: false };
    expect([afterChange(before, { add: 10 }).stock, afterChange(before, { add: -10 }).stock, afterChange(before, { stock: 7 }).stock]).toEqual([14, 0, 7]);
  });
  it('warns when less than 15% is left', () => {
    expect(leftOf({ price: 1000, cost: 850 })).toEqual({ rupees: 150, percent: 15, thin: false });
    expect(leftOf({ price: 1000, cost: 851 }).thin).toBe(true);
    expect(leftOf({ price: 500, cost: 600 })).toMatchObject({ rupees: -100, thin: true });
  });
});

describe('what the merchant types', () => {
  it('reads a product and tidies its words', () => {
    expect(readProduct({ ...typed, name: '  Block   Print Kurta ' })).toEqual(typed);
    expect(readProduct({ ...typed, was: undefined, gender: undefined })).toMatchObject({ was: 899, gender: 'all' });
  });
  it.each([[{ name: 'A' }, 'name'], [{ kind: 'boat' }, 'kind'], [{ price: 0 }, 'price'], [{ price: 99.5 }, 'price'], [{ was: 500 }, 'old price'], [{ cost: undefined }, 'costs'], [{ stock: -1 }, 'stock'], [{ about: 'Nice' }, 'Describe']])('refuses %o', (wrong, word) => {
    expect(readProduct({ ...typed, ...wrong })).toContain(word);
  });
  it('checks a photo by its first bytes and its size', () => {
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 9, 9, 9, 0x57, 0x45, 0x42, 0x50, 1]);
    expect(photoType(webp)).toBe('image/webp');
    expect(photoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(photoProblem(new TextEncoder().encode('<svg onload="alert(1)">'))).toContain('WebP or JPEG');
    expect(photoProblem(new Uint8Array(500_000).fill(0).map((_, index) => webp[index] ?? 0))).toContain('too large');
  });
});

describe('import from a file', () => {
  const HEAD = 'Name,Kind,Price,Cost,Stock,Text';
  it('reads quotes, commas, rupee signs and words for the kind', () => {
    const rows = readFile(`\uFEFF${HEAD}\r\n"Kurta, long","Shirts","₹1,299",600,10,"Soft ""block print"" for warm days"\r\n\r\n`, []);
    expect(rows).toEqual([expect.objectContaining({ line: 2, product: expect.objectContaining({ name: 'Kurta, long', kind: 'shirt', price: 1299, was: 1299, about: 'Soft "block print" for warm days' }) })]);
  });
  it('reads the semicolons that Excel writes in some countries', () => {
    expect(readFile('Name;Type;Price;Cost;Qty;Description\nTote;Bag;999;400;5;A roomy bag for every day', [])).toMatchObject([{ product: { kind: 'bag', stock: 5 } }]);
  });
  it('says what is wrong in each row', () => {
    const rows = readFile([HEAD, 'Tote,boat,999,400,5,A roomy bag for every day', 'Tote,bag,free,400,5,A roomy bag for every day', 'Tote,bag,999,400,,A roomy bag for every day', 'Linen Shirt,shirt,999,400,5,A cool shirt for warm days', 'Tote,bag,999,400,5,A roomy bag for every day', 'tote,bag,999,400,5,A roomy bag for every day'].join('\n'), ['Linen shirt']);
    expect((rows as { problem?: string }[]).map(({ problem }) => problem?.split(' ').slice(0, 3).join(' '))).toEqual(['Choose what kind', 'The price must', 'The stock must', 'You already have', undefined, 'You already have']);
  });
  it('refuses a file without the right columns or without products', () => {
    expect(readFile('Name,Price\nTote,999', [])).toContain('Missing: kind, cost, stock, text');
    expect(readFile(HEAD, [])).toContain('no products');
  });
});

const good: Facts = {
  product: { ...PRODUCTS[0], stock: 30, cost: 300, price: 1000, was: 1200, about: 'x'.repeat(80), photos: 3, colour: 'White', material: 'Linen' },
  sold: 20, before: 18, quarter: 55, ended: 40, returned: 2, rating: 4.6, reviews: 9, complaint: null, viewers: 200, buyers: 20, fresh: false,
};
const make = (more: Omit<Partial<Facts>, 'product'>, product: Partial<Facts['product']> = {}): Facts => ({ ...good, ...more, product: { ...good.product, ...product } });
const usual = { buys: 0.1, returns: 0.05, sells: { [good.product.kind]: 12 } };

describe('product health', () => {
  it('calls a product healthy when it sells, stays with the customer and earns', () => {
    expect(healthOf(good, usual)).toMatchObject({ state: 'good', step: null });
  });
  it('lowers the score for each weak part, and leaves out what it cannot judge', () => {
    const part = (facts: Facts, name: string) => healthOf(facts, usual).parts.find((one) => one.name === name)!.score;
    expect(part(make({ returned: 10 }), 'Returns')).toBe(0);
    expect(part(make({ ended: 3, returned: 3 }), 'Returns')).toBeNull();
    expect(part(make({ rating: 3 }), 'Reviews')).toBe(50);
    expect(part(make({}, { stock: 0 }), 'Stock')).toBe(0);
    expect(part(make({ buyers: 5 }), 'Visitors')).toBe(18);
    expect(part(make({ sold: 0 }), 'Sales')).toBe(0);
    expect(part(make({ sold: 0, fresh: true }), 'Sales')).toBeNull();
  });
  it('puts a product at risk when it is sold out or loses money', () => {
    expect(healthOf(make({}, { stock: 0 }), usual).state).toBe('risk');
    expect(healthOf(make({}, { cost: 1000 }), usual).state).toBe('risk');
  });
  it('knows what is usual in the shop', () => {
    expect(usualOf([good, make({ sold: 4, viewers: 100, buyers: 1, ended: 10, returned: 3 })])).toEqual({ buys: 0.07, returns: 0.1, sells: { [good.product.kind]: 20 } });
  });
  it.each<[string, Facts, object | null]>([
    ['a sale that loses money', make({}, { cost: 1100 }), { kind: 'off', gain: 2000 }],
    ['stock that ends soon', make({}, { stock: 4 }), { kind: 'stock', then: 30, gain: 16_000 }],
    ['a sold-out product that people bought', make({ sold: 0, quarter: 30 }, { stock: 0 }), { kind: 'stock', then: 15, gain: 10_000 }],
    ['a sold-out product that nobody bought', make({ sold: 0, quarter: 0 }, { stock: 0 }), { kind: 'off' }],
    ['a slow product', make({ sold: 1 }), { kind: 'price', then: 900, gain: 12 * 900 - 1000 }],
    ['reviews that complain about the size', make({ complaint: 'size' }), { kind: 'text' }],
    ['many returns', make({ returned: 8 }), { kind: 'text', gain: 2000 }],
    ['one photo', make({}, { photos: 1 }), { kind: 'photo', gain: null }],
    ['visitors who do not buy', make({ buyers: 5 }), { kind: 'text', gain: 15_000 }],
    ['a slow product with a new price', make({ sold: 1, fresh: true }), null],
    ['a product without problems', good, null],
  ])('finds the next step for %s', (_, facts, step) => {
    if (step) expect(nextStep(facts, usual)).toMatchObject(step);
    else expect(nextStep(facts, usual)).toBeNull();
  });
  it('does not promise anything when it cannot compare', () => {
    expect(worthOf({ kind: 'price', now: 1000, then: 899 }, make({ sold: 12 }), usual).gain).toBeNull();
  });
});

describe('who sees the costs', () => {
  const store = { products: async () => [good.product], sold: async () => ({}), ratings: async () => ({}), productPage: async () => ({ product: good.product, health: healthOf(good, usual) }) };
  const read = async (role: Role, path: string) => {
    const app = new Hono<Ops>().use('*', async (c, next) => { c.set('actor', { id: 'one', name: 'One', role }); await next(); }).route('/', products);
    return (await app.request(path, {}, { SHOP: { idFromName: () => 'main', get: () => store } })).text();
  };
  it.each<[Role, boolean]>([['owner', true], ['manager', true], ['viewer', true], ['orders', false]])('%s: %s', async (role, sees) => {
    expect((await read(role, '/products')).includes('"cost":300')).toBe(sees);
    const page = await read(role, `/products/${good.product.id}`);
    expect([page.includes('"cost":300'), page.includes('You keep')]).toEqual([sees, sees]);
  });
});

const basket = (...ids: string[]) => ({ status: 'delivered' as const, lines: ids.map((id) => ({ id, qty: 1, price: 100 })) });
const times = (count: number, ...ids: string[]) => Array.from({ length: count }, () => basket(...ids));

describe('bought together', () => {
  const orders = [...times(6, 'shirt', 'belt'), ...times(8, 'shoe', 'sock'), ...times(2, 'shirt', 'sock'), ...times(9, 'watch')];
  it('finds pairs that come together more often than by chance', () => {
    const { baskets, pairs } = pairsIn([...orders, { ...basket('shirt', 'watch'), status: 'cancelled' }]);
    expect(baskets).toBe(16);
    expect(pairs.filter(isStrong).map(({ a, b, times: seen }) => [a, b, seen])).toEqual([['belt', 'shirt', 6], ['shoe', 'sock', 8]]);
    expect(pairs.find(({ a, b }) => a === 'shoe' && b === 'sock')!.lift).toBeCloseTo((8 * 16) / (8 * 10));
  });
  it('does not call two popular products a pair', () => {
    expect(pairsIn([...times(4, 'a', 'b'), ...times(4, 'a', 'c'), ...times(4, 'b', 'c')]).pairs.filter(isStrong)).toEqual([]);
  });
  it('shows the merchant’s own pairs first, and never what is hidden or sold out', () => {
    const { pairs } = pairsIn(orders);
    const ready = new Set(['shirt', 'belt', 'watch', 'sock']);
    expect(partnersOf('shirt', [], pairs, ready)).toEqual(['belt']);
    expect(partnersOf('shirt', [{ a: 'shirt', b: 'watch', shown: true }], pairs, ready)).toEqual(['watch', 'belt']);
    expect(partnersOf('shirt', [{ a: 'belt', b: 'shirt', shown: false }], pairs, ready)).toEqual([]);
    expect(partnersOf('sock', [], pairs, ready)).toEqual([]);
  });
});

describe('what an idea brought', () => {
  const order = (daysAgo: number, more: Partial<ShopOrder> = {}) => ({ ...basket('shirt'), at: now - daysAgo * DAY, ...more }) as ShopOrder;
  it('compares sales per day before and after, once 14 days have passed', () => {
    const orders = [order(25), order(16), order(5), order(4), order(3), order(8, { status: 'returned' }), order(1)];
    expect(outcomeOf({ at: now - 15 * DAY, product: 'shirt' }, orders, now)).toEqual({ days: 14, before: 2 / 14, after: 3 / 14 });
    expect(outcomeOf({ at: now - 6 * DAY, product: 'shirt' }, orders, now)).toMatchObject({ days: 6, after: null });
  });
});

describe('reviews', () => {
  const orders = Array.from({ length: 180 }, (_, index) => sampleDay(new Date(now - (180 - index) * DAY).toISOString().slice(0, 10), 180 - index, now)).flat();
  it('makes the same sample reviews every time, by people who got the product', () => {
    const reviews = sampleReviews(orders, PRODUCTS, now);
    expect(sampleReviews(orders, PRODUCTS, now)).toEqual(reviews);
    expect(new Set(reviews.map(({ stars }) => stars)).size).toBe(5);
    for (const { id } of PRODUCTS) expect(reviews.filter(({ product }) => product === id).length).toBeLessThanOrEqual(6);
    for (const { who, product, at } of reviews) expect(orders.some((order) => order.customer === who && order.at < at && at < now && order.lines.some((line) => line.id === product))).toBe(true);
  });
  it('finds what several unhappy reviews share', () => {
    expect(complaintIn([{ stars: 2, text: 'Too tight for me' }, { stars: 3, text: 'Order one size up' }, { stars: 5, text: 'Lovely colour' }])).toBe('size');
    expect(complaintIn([{ stars: 2, text: 'Too tight for me' }, { stars: 5, text: 'The size is right' }])).toBeNull();
  });
});

describe('the AI writer', () => {
  const product = { ...PRODUCTS[0], name: 'White Linen Shirt', about: 'A white linen shirt for warm days.', colour: 'White', material: 'Linen', occasions: ['office'] };
  const about = 'A cool white linen shirt that stays light on warm days. Wear it to the office or on a slow Sunday.';
  it('accepts a text that keeps to the facts', () => {
    expect(copyProblem({ name: 'Cool White Linen Shirt', about }, product)).toBeNull();
    for (const one of PRODUCTS) expect(copyProblem({ name: one.name, about: one.about.padEnd(40, '.') }, one)).toBeNull();
  });
  it.each([
    ['material', `${about} Made with soft cotton.`], ['number', `${about} It has 3 buttons.`], ['number word', `${about} It has two buttons.`], ['promise', `${about} With a warranty.`], ['origin', `${about} Made in Jaipur.`],
    ['Hindi material', 'यह सफेद शर्ट सूती कपड़े की है और गर्मी के दिनों में बहुत हल्की लगती है।'], ['link', `${about} See www.example.com`], ['praise', `${about} The best shirt you can buy.`], ['opinion of shoppers', `${about} Many say it fits small.`], ['length', 'A shirt.'],
  ])('refuses an invented %s', (_, text) => {
    expect(copyProblem({ name: 'White Linen Shirt', about: text }, product)).not.toBeNull();
  });
  it('tells the model why a text was refused, and gives up after the second one', async () => {
    const asked: string[] = [];
    const ai = (...answers: object[]) => ({ run: async (_: string, { messages }: { messages: { content: string }[] }) => { asked.push(messages[1].content); return { response: JSON.stringify(answers.shift()) }; } }) as unknown as Ai;
    const write = (AI: Ai, reviews: { stars: number; text: string }[] = []) => writeCopy({ AI }, product, reviews, { tone: 'simple', language: 'en' });
    const bad = { name: 'White Silk Shirt', about };
    const reviews = [{ stars: 2, text: 'Too small. Call me on 98765 43210' }];
    expect(await write(ai(bad, { name: 'Cool White Shirt', about }), reviews)).toEqual({ name: 'Cool White Shirt', about });
    expect(asked[1]).toContain('“Silk” is not in the facts');
    expect(asked[0]).not.toContain('43210');
    expect(await write(ai(bad, bad))).toContain('Silk');
  });
  it('marks the words that are new', () => {
    expect(changedWords('A white shirt for warm days.', 'A soft, cool white shirt for days at home.')).toEqual([
      { text: 'A', changed: false }, { text: 'soft, cool', changed: true }, { text: 'white shirt for days', changed: false }, { text: 'at home.', changed: true },
    ]);
  });
});
