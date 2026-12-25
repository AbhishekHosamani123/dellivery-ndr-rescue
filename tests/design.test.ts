import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/catalogue.ts';
import { cut, smooth, ticks, type Dot } from '../web/merchant/curve.ts';
import { roll } from '../web/merchant/digits.ts';
import { best, fit, WORDS } from '../web/merchant/find.ts';
import { headline } from '../web/merchant/headline.ts';
import { addressLines, itemNames, nextStep, payText, pickList, rescueText, sums, type Order } from '../web/merchant/order.ts';
import { landing, MOVE, pillAt, resist } from '../web/merchant/pill.ts';
import { addDays, addMonths, daysIn, monthDays, pick, quickRanges, rangeText, walk } from '../web/merchant/ranges.ts';
import { rowsOf, shared, wayTo, wholeTree } from '../web/merchant/tree.ts';

describe('menu tree', () => {
  const page = (path: string, under?: string) => ({ path, under });
  const trunk = { x: 19.5, end: 31 };

  it('hangs pages with the same group on one row, at the place of the first', () => {
    const rows = rowsOf([page('orders'), page('deliveries', 'Failed'), page('cities'), page('rules', 'Failed')]);
    expect(rows.map((row) => row.map(({ path }) => path))).toEqual([['orders'], ['deliveries', 'rules'], ['cities']]);
  });
  it('makes a group with one page a plain row', () => {
    expect(rowsOf([page('orders'), page('deliveries', 'Failed')])).toEqual([[page('orders')], [page('deliveries', 'Failed')]]);
  });
  it('draws the trunk down to the last branch, and a round corner to every row', () => {
    expect(wayTo(trunk, 47.5)).toBe('M19.5 0V39.5a8 8 0 0 0 8 8H31');
    expect(wholeTree(trunk, [15.5, 47.5])).toBe('M19.5 0V39.5M19.5 7.5a8 8 0 0 0 8 8H31M19.5 39.5a8 8 0 0 0 8 8H31');
    expect(wholeTree(trunk, [])).toBe('');
  });
  it('lets the lit line travel from the place where two ways part', () => {
    const length = (y: number) => y - 8 + 4 * Math.PI + 3.5;
    for (const [a, b] of [[15.5, 79.5], [79.5, 15.5], [47.5, 47.5]]) {
      expect(shared(trunk, a, b) * length(a)).toBeCloseTo(Math.min(a, b) - 8);
      expect(shared(trunk, a, b)).toBeLessThan(1);
    }
  });
});

describe('the pill under the tabs', () => {
  const [from, to] = [{ left: 0, right: 80 }, { left: 200, right: 300 }];

  it('starts at the old option and ends exactly at the new one', () => {
    expect(pillAt(from, to, 0)).toEqual(from);
    expect(pillAt(from, to, MOVE)).toEqual(to);
    expect(pillAt(to, from, MOVE + 50)).toEqual(from);
  });
  it('moves the front edge first, in both directions', () => {
    const [right, left] = [pillAt(from, to, 100), pillAt(to, from, 100)];
    expect(right.right - from.right).toBeGreaterThan(right.left - from.left);
    expect(to.left - left.left).toBeGreaterThan(to.right - left.right);
  });
  it('lets the back edge go 3 px too far before it settles', () => {
    expect(pillAt(from, to, 300)).toEqual({ left: 203, right: 300 });
    expect(pillAt(to, from, 300)).toEqual({ left: 0, right: 77 });
  });
  it('resists at the ends', () => {
    expect(resist(10, 300)).toBeLessThan(6);
    expect(resist(1000, 300)).toBeLessThan(300);
  });
  it('lands on the nearest option, and one further after a flick', () => {
    const centres = [40, 120, 200];
    expect(landing(centres, 0, 90, 0)).toBe(1);
    expect(landing(centres, 1, 122, 0)).toBe(1);
    expect(landing(centres, 1, 122, 200)).toBe(2);
    expect(landing(centres, 1, 118, -200)).toBe(0);
    expect(landing(centres, 2, 205, 900)).toBe(2);
  });
});

describe('rolling digits', () => {
  const moved = (...texts: string[]) => texts.reduce((digits, text, turn) => roll(digits, text, turn), [] as ReturnType<typeof roll>);

  it('moves only what changed, counted from the right', () => {
    expect(moved('₹1,240', '₹1,250').map(({ turn }) => turn)).toEqual([0, 0, 0, 0, 1, 0]);
    expect(moved('₹980', '₹1,020').map(({ char, old, turn }) => `${old}${turn ? '>' : '='}${char}`)).toEqual(['>₹', '>1', '₹>,', '9>0', '8>2', '=0']);
    expect(moved('12', '7')).toEqual([{ char: '7', old: '2', up: false, turn: 1 }]);
  });
  it('lets a digit finish its own move when another one changes', () => {
    expect(moved('10', '20', '21')).toMatchObject([{ char: '2', old: '1', turn: 1, up: true }, { char: '1', old: '0', turn: 2, up: true }]);
  });
  it('rolls down when the figure fell, also when it lost a digit', () => {
    expect(moved('₹1,00,000', '₹99,999').at(-1)).toMatchObject({ up: false, old: '0' });
  });
});

describe('chart curves', () => {
  const points: Dot[] = [[0, 50], [10, 50], [20, 10], [30, 40], [40, 45]];

  it('never shows a value that is not there', () => {
    const heights = cut(points, 400);
    expect(Math.min(...heights)).toBeCloseTo(10, 1);
    expect(Math.max(...heights)).toBeCloseTo(50, 5);
    expect(heights.slice(0, 95).every((y) => Math.abs(y - 50) < 1e-9)).toBe(true);
  });
  it('goes through every point, however many there are', () => {
    for (const [index, [, y]] of points.entries()) expect(cut(points, 41)[index * 10]).toBeCloseTo(y);
    expect(cut([[0, 7]], 3)).toEqual([7, 7, 7]);
    expect(smooth(points).match(/C/g)).toHaveLength(4);
    expect(smooth([])).toBe('');
  });
  it('draws lines at round numbers around all figures, with zero among them', () => {
    expect(ticks(0, 1190)).toEqual([0, 300, 600, 900, 1200]);
    expect(ticks(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(ticks(0, 0)).toEqual([0, 1, 2, 3, 4]);
    expect(ticks(-420, 950)).toEqual([-800, -400, 0, 400, 800, 1200]);
    for (const [low, high] of [[0, 5], [0, 13], [-7, 41], [-25_300, 0], [12, 100_001]]) {
      const lines = ticks(low, high);
      expect(lines).toContain(0);
      expect(lines.every(Number.isInteger)).toBe(true);
      expect(lines[0]).toBeLessThanOrEqual(low);
      expect(lines.at(-1)).toBeGreaterThanOrEqual(high);
    }
  });
});

describe('date ranges', () => {
  const today = '2026-03-02';
  const quick = Object.fromEntries(quickRanges(today));

  it('counts both ends, also over a month and a leap year', () => {
    expect(quick['Last 7 days']).toEqual({ from: '2026-02-24', to: today });
    expect(daysIn(quick['Last 90 days'])).toBe(90);
    expect(quick['This month']).toEqual({ from: '2026-03-01', to: today });
    expect(quick['Last month']).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
  });
  it('puts the first day under its weekday', () => {
    const days = monthDays('2026-12'); // The first of December 2026 is a Tuesday.
    expect(days.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(days).toHaveLength(32);
  });
  it('lets you click the two ends in any order', () => {
    const first = pick({ from: '2026-01-01', to: '2026-01-05' }, '2026-02-10');
    expect(first).toEqual({ from: '2026-02-10', to: null });
    expect(pick(first, '2026-02-20')).toEqual({ from: '2026-02-10', to: '2026-02-20' });
    expect(pick(first, '2026-02-01')).toEqual({ from: '2026-02-01', to: '2026-02-10' });
    expect(pick(first, '2026-02-10')).toEqual({ from: '2026-02-10', to: '2026-02-10' });
  });
  it('walks through the calendar with the keyboard', () => {
    const day = '2026-01-31'; // A Saturday.
    expect(['ArrowRight', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown', 'Tab'].map((key) => walk(day, key))).toEqual(['2026-02-01', '2026-01-24', '2026-01-26', '2026-02-01', '2025-12-31', '2026-02-28', undefined]);
  });
  it('names a range in few words', () => {
    expect(rangeText(quick['Last 30 days'], today)).toBe('Last 30 days');
    expect(rangeText({ from: '2026-01-03', to: '2026-01-17' }, today)).toBe('3 Jan to 17 Jan');
    expect(rangeText({ from: '2025-12-30', to: '2026-01-02' }, today)).toContain('25');
  });
});

describe('an order in words', () => {
  const order = (part: object): Order => ({
    id: 'S1', at: 0, name: 'Test', city: 'Pune', lines: [], subtotal: 1000, shipping: 0, codFee: 49, total: 1049, status: 'failed', chat: 'c1', awb: null, history: [], sample: false,
    assigned: null, notes: [], next: ['shipped', 'returned'], rescue: null, ...part,
  });
  const agreed = (part: object) => order({ rescue: { status: 'resolved', rescued: true, agreed: { result: 'again', day: '2026-12-26', slot: 'evening', online: false, address: null, ...part } } });

  it('says the day that the customer agreed, and offers to send it out', () => {
    expect(rescueText(agreed({}))).toBe('Send out again on Sat 26 Dec, evening');
    expect(rescueText(agreed({ day: null, slot: null }))).toBe('Send out again');
    expect(nextStep(agreed({}))).toBe('shipped');
  });
  it('never calls a cancelled order fixed, and offers to take it back', () => {
    expect(rescueText(agreed({ result: 'return' }))).toBe('Customer cancelled: take it back');
    expect(nextStep(agreed({ result: 'return' }))).toBe('returned');
  });
  it('waits while the customer has not decided', () => {
    const talks = order({ rescue: { status: 'needs_ops', rescued: false, agreed: { result: null, day: null, slot: null, online: false, address: null } } });
    expect(nextStep(talks)).toBeUndefined();
    expect(rescueText(talks)).toBe('The customer needs a person');
    expect(rescueText(order({ chat: null }))).toBe('No chat yet');
    expect(nextStep(order({ status: 'new', next: ['packed', 'cancelled'], rescue: null }))).toBe('packed');
  });
  it('shows how the total comes together, with the discount', () => {
    expect(sums(order({ discount: 100, coupon: 'FEST10', total: 949 }))).toEqual([['Subtotal', '₹1,000'], ['Discount (FEST10)', '−₹100'], ['Shipping', 'Free'], ['Cash fee', '₹49'], ['Total', '₹949']]);
  });
  it('says what the courier collects', () => {
    expect(payText(order({}))).toBe('Collect ₹1,049 in cash');
    expect(payText(order({ paid: 'test' }))).toBe('Paid online, collect nothing');
    expect(payText(agreed({ online: true }))).toContain('collect nothing');
    expect(payText(order({ status: 'cancelled' }))).toBe('Nothing to collect');
  });
  it('sends a corrected address, not the old one', () => {
    const to = { phone: '9000000000', email: null, address: '1 Old Road', pincode: '411001' };
    expect(addressLines(order({ to }))).toEqual(['Test', '1 Old Road', 'Pune 411001', 'Phone 9000000000']);
    expect(addressLines({ ...agreed({ address: '2 New Road, Pune, 411002' }), to })).toEqual(['Test', '2 New Road, Pune, 411002', 'Phone 9000000000']);
  });
  it('picks every size on its own line, and tells the packer when a size is missing', () => {
    const [shirt, bag] = ['shirt', 'bag'].map((kind) => PRODUCTS.find((product) => product.kind === kind)!);
    const list = pickList([
      order({ id: 'A', lines: [{ id: shirt.id, qty: 2, size: 'L', price: 1 }, { id: bag.id, qty: 1, price: 1 }] }),
      order({ id: 'B', lines: [{ id: shirt.id, qty: 1, size: 'M', price: 1 }] }),
      order({ id: 'C', lines: [{ id: shirt.id, qty: 1, size: 'L', price: 1 }, { id: shirt.id, qty: 1, price: 1 }] }),
    ]);
    expect(list.filter(({ name }) => name === shirt.name)).toMatchObject([{ size: 'not given', qty: 1, orders: ['C'] }, { size: 'M', qty: 1, orders: ['B'] }, { size: 'L', qty: 3, orders: ['A', 'C'] }]);
    expect(list.find(({ name }) => name === bag.name)).toMatchObject({ size: '', qty: 1 });
    expect(itemNames({ lines: [{ id: shirt.id, qty: 2, size: 'L', price: 1 }] })).toBe(`${shirt.name} (L) × 2`);
  });
});

describe('headline', () => {
  const days = (...sales: number[]) => sales.map((one) => ({ sales: one, orders: one ? 1 : 0 }));

  it('says in plain words how sales went', () => {
    expect(headline(days(100, 100), 100).title).toBe('Sales are up 100% over the last 2 days');
    expect(headline(days(50, 40), 100).title).toBe('Sales are down 10% over the last 2 days');
    expect(headline(days(50, 51), 100).title).toBe('Sales are steady over the last 2 days');
    expect(headline(days(50, 50), 0).title).toBe('2 orders in the last 2 days');
    expect(headline(days(0, 0), 100).title).toBe('No orders in the last 2 days');
  });
  it('tells today and yesterday apart', () => {
    expect(headline(days(1200, 0), 0).about).toBe('No order yet today. Yesterday ₹1,200 from 1 order.');
    expect(headline(days(0, 1200), 0).about).toBe('Today so far ₹1,200 from 1 order. None came yesterday.');
  });
});

describe('search', () => {
  it('knows a page by the start of its name, by any word in it, and by other words for it', () => {
    expect(fit('stock ov', 'Stock overview')).toBe(3);
    expect(fit('plan', 'Restock planner')).toBe(2);
    expect(fit('reorder', 'Restock planner', WORDS['stock/plan'])).toBe(1);
    expect(fit('stock', 'Restock planner')).toBe(0);
    expect(fit('shirt', 'Washed Blue T-Shirt')).toBe(2);
  });
  it('puts the best fit first and leaves out the rest', () => {
    const pages: [string, string][] = [['Restock planner', 'stock'], ['Bought together', ''], ['Catalogue', 'stock'], ['Stock history', '']];
    expect(best('stock', pages, (page) => page).map(([name]) => name)).toEqual(['Stock history', 'Restock planner', 'Catalogue']);
  });
});
