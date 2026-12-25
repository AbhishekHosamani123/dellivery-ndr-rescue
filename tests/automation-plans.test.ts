import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/catalogue.ts';
import { weekday } from '../src/dates.ts';
import { coming, FESTIVALS, festivalMessage, needFor, planKey, productsFor, stateOf, stepsOf } from '../src/festivals.ts';
import { messageProblem } from '../src/growth.ts';
import type { ShopOrder } from '../src/orders.ts';
import { guessDraft, readDraft, rulePrompt } from '../src/rule-words.ts';
import { RULE_IDS } from '../src/rules.ts';
import { FIRST_WISHES, readWishes, salesOf, trueNow } from '../src/watch.ts';

const DAY = 86_400_000;
const now = Date.parse('2026-12-25T12:00:00+05:30');

describe('festivals', () => {
  const list = coming(now);

  it('lists the next 12 months, the nearest first', () => {
    expect(list).toHaveLength(FESTIVALS.length);
    expect(list[0]).toMatchObject({ date: '2027-01-01', days: 7, about: false });
    expect(list.at(-1)).toMatchObject({ date: '2027-12-25', days: 365 });
    expect(list.map(({ date }) => date)).toEqual(list.map(({ date }) => date).toSorted());
  });

  it('has the checked dates of 2027 on their days of the week', () => {
    const days = Object.fromEntries(list.map(({ festival, date }) => [festival.id, `${date} ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday(date)]}`]));
    expect(days).toMatchObject({
      sankranti: '2027-01-15 Fri', eid: '2027-03-10 Wed', holi: '2027-03-22 Mon', ugadi: '2027-04-07 Wed', 'akshaya-tritiya': '2027-05-09 Sun', 'raksha-bandhan': '2027-08-17 Tue',
      'ganesh-chaturthi': '2027-09-04 Sat', onam: '2027-09-12 Sun', navratri: '2027-09-30 Thu', dussehra: '2027-10-09 Sat', dhanteras: '2027-10-27 Wed', diwali: '2027-10-29 Fri', christmas: '2027-12-25 Sat',
    });
  });

  it('says "about" only for dates that follow the moon or the stars', () => {
    expect(list.filter(({ about }) => !about).map(({ festival }) => festival.id)).toEqual(['new-year', 'republic-day', 'valentines', 'independence-day', 'christmas']);
  });

  it('keeps a season while it runs, and drops a day that is over', () => {
    const february = coming(Date.parse('2027-02-20T12:00:00+05:30'));
    expect(february.find(({ festival }) => festival.id === 'weddings-winter')).toMatchObject({ days: 0 });
    expect(february.some(({ festival }) => festival.id === 'sankranti')).toBe(false);
    expect(february.find(({ festival }) => festival.id === 'new-year')).toMatchObject({ date: '2028-01-01' });
  });

  it('counts the steps back from the festival', () => {
    expect(stepsOf('2027-10-29').map(({ key, date }) => [key, date])).toEqual([['order', '2027-09-29'], ['ready', '2027-10-13'], ['offer', '2027-10-15'], ['ship', '2027-10-24']]);
    expect(planKey(list.at(-1)!)).toBe('christmas-2027');
  });

  it('has a message in four languages that a campaign can use', () => {
    for (const festival of FESTIVALS) for (const language of ['en', 'hinglish', 'hi', 'ta'] as const) expect(messageProblem(festivalMessage(festival, language))).toBeNull();
  });

  it('finds products that suit it, and what they need', () => {
    const valentines = FESTIVALS.find(({ id }) => id === 'valentines')!;
    const plain = PRODUCTS.map(({ occasions, ...product }) => product); // Without what the catalogue says about occasions, only the kind counts.
    const [first, ...others] = productsFor(valentines, [...plain, { ...PRODUCTS[0], id: 'rose-tee', kind: 't-shirt', occasions: ['date', 'gift'] }], { 'white-dress': 3 });
    expect(first.id).toBe('rose-tee');
    expect(others.every(({ kind }) => ['watch', 'bag', 'dress'].includes(kind))).toBe(true);
    expect(needFor(30)).toBe(21);
    expect(needFor(0)).toBe(0);
  });

  it('knows the state of a city, also by its old name', () => {
    expect([stateOf(' bangalore '), stateOf('Kochi'), stateOf('Atlantis')]).toEqual(['Karnataka', 'Kerala', null]);
    const states = new Set(['Mumbai', 'Bengaluru', 'Delhi', 'Chennai', 'Pune', 'Hyderabad', 'Kolkata', 'Jaipur'].map(stateOf));
    expect(states.has(null)).toBe(false);
  });
});

describe('the watchlist', () => {
  const order = (values: Partial<ShopOrder> & { ago: number }): ShopOrder => {
    const { ago, ...rest } = values;
    return { id: 'SH-1', at: now - ago * DAY, name: 'Asha Rao', city: 'Pune', lines: [{ id: 'linen-shirt', qty: 2, price: 500 }, { id: 'red-tee', qty: 1, price: 1000 }], subtotal: 2000, shipping: 0, codFee: 0, total: 2000, status: 'delivered', chat: null, awb: 'SH-1', history: [], sample: false, ...rest };
  };

  it('adds the sales up by day, against the 30 days before', () => {
    const orders = [order({ ago: 70 }), order({ ago: 31 }), order({ ago: 1, discount: 200 }), order({ ago: 0, status: 'returned' })];
    const shirt = salesOf('product', 'linen-shirt', orders, now);
    expect([shirt.days[28], shirt.days[29], shirt.before[28], shirt.pieces, shirt.ordersBefore]).toEqual([900, 0, 1000, 2, 1]);
    const pune = salesOf('city', 'pune', orders, now);
    expect([pune.days[28], pune.before[28], pune.last]).toEqual([1800, 2000, now]);
  });

  it('tells when stock is low, sold out, or sales fell', () => {
    const wishes = { under: 5, fall: 30, out: true };
    const sales = { days: [600], before: [1000], ordersBefore: 3 };
    expect(trueNow('Shirt', wishes, sales, 4).map(({ wish }) => wish)).toEqual(['under', 'fall']);
    expect(trueNow('Shirt', wishes, sales, 0).map(({ wish }) => wish)).toEqual(['out', 'fall']);
    expect(trueNow('Shirt', wishes, { ...sales, days: [700] }, 5)).toEqual([]);
    expect(trueNow('Shirt', wishes, { ...sales, ordersBefore: 2 }, 5)).toEqual([]);
    expect(trueNow('Shirt', { under: null, fall: null, out: false }, sales, 0)).toEqual([]);
  });

  it('checks the wishes', () => {
    expect(readWishes('product', { under: 8, fall: null }, FIRST_WISHES.product)).toEqual({ under: 8, fall: null, out: true });
    expect(readWishes('product', { under: 0 }, FIRST_WISHES.product)).toMatch(/1 to 1,000/);
    expect(readWishes('city', { under: 5 }, FIRST_WISHES.city)).toMatch(/no stock/);
  });
});

describe('a rule in the merchant’s own words', () => {
  it('names every rule and product to the model', () => {
    const prompt = rulePrompt(PRODUCTS);
    for (const id of [...RULE_IDS, 'linen-shirt', 'White Linen Shirt']) expect(prompt).toContain(id);
  });

  it('takes a known rule, and moves numbers into the limits', () => {
    expect(readDraft('Here: {"rule":"order-waits","settings":{"hours":12}}', PRODUCTS)).toEqual({ kind: 'rule', rule: 'order-waits', settings: { hours: 12 }, moved: false });
    expect(readDraft('{"rule":"order-waits","settings":{"hours":500,"nights":2},"mode":"alone"}', PRODUCTS)).toEqual({ kind: 'rule', rule: 'order-waits', settings: { hours: 72 }, moved: true });
    expect(readDraft('{"rule":"order-waits","settings":{"hours":"soon"}}', PRODUCTS)).toMatchObject({ settings: { hours: 24 }, moved: false });
  });

  it('takes an alert for a known product or a city', () => {
    expect(readDraft('{"watch":"product","id":"linen-shirt","under":5}', PRODUCTS)).toEqual({ kind: 'watch', on: 'product', id: 'linen-shirt', name: 'White Linen Shirt', wishes: { under: 5, fall: null, out: false }, moved: false });
    expect(readDraft('{"watch":"city","id":"Pune","fall":2,"under":5}', PRODUCTS)).toEqual({ kind: 'watch', on: 'city', id: 'Pune', name: 'Pune', wishes: { under: null, fall: 5, out: false }, moved: true });
    for (const wrong of ['{"watch":"product","id":"gold-car","under":5}', '{"watch":"city","id":"<b>Pune","fall":30}', '{"watch":"product","id":"linen-shirt"}']) expect(readDraft(wrong, PRODUCTS)).toMatchObject({ kind: 'none' });
  });

  it('does nothing with anything else', () => {
    expect(readDraft('{"rule":"delete-shop"}', PRODUCTS)).toEqual({ kind: 'none', closest: 'few-left' });
    expect(readDraft('{"rule":null,"closest":"slow"}', PRODUCTS)).toEqual({ kind: 'none', closest: 'slow' });
    expect(readDraft('{"rule":"toString"}', PRODUCTS)).toMatchObject({ kind: 'none' });
    expect(readDraft('I am not sure.', PRODUCTS)).toBeNull();
  });

  it('can guess from the words alone in four languages', () => {
    const rule = (text: string) => { const draft = guessDraft(text, PRODUCTS); return draft.kind === 'rule' ? [draft.rule, ...Object.values(draft.settings)] : draft; };
    expect(guessDraft('Tell me when the linen shirt is under 5 pieces', PRODUCTS)).toMatchObject({ kind: 'watch', id: 'linen-shirt', wishes: { under: 5 } });
    expect(rule('order 12 hours se zyada wait kare to batao')).toEqual(['order-waits', 12]);
    expect(rule('जब कोई 1 स्टार दे तो बताओ')).toEqual(['bad-review', 1]);
    expect(rule('ஸ்டாக் 8 க்கு குறைந்தால் சொல்')).toEqual(['few-left', 8]);
    expect(guessDraft('Make me a coffee', PRODUCTS)).toEqual({ kind: 'none', closest: 'few-left' });
  });
});
