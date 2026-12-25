import { describe, expect, it } from 'vitest';
import { movers, salesChange, verdict } from '../src/dip.ts';
import type { StockRow } from '../src/restock.ts';
import { toolsFor } from '../src/tools.ts';

/** Runs one tool against made-up answers of the shop, and notes what it asked for. */
async function run(name: string, input: object, answers: Record<string, unknown>) {
  const asked: { path: string; method: string; body: unknown }[] = [];
  const tool = toolsFor((path, init) => {
    asked.push({ path, method: init!.method!, body: init!.body && JSON.parse(init!.body as string) });
    return Response.json(answers[path] ?? { ok: true });
  }).find((one) => one.name === name)!;
  return { result: (await tool.run(input)) as any, asked };
}

const row = (id: string, more: Partial<StockRow> = {}): StockRow => ({
  id, name: `A product with a rather long name, ${id}`, kind: 'shirt', hidden: false, stock: 10, price: 1000, cost: 500, coming: [], perDay: 1, trend: 1, seen: 56, quiet: false, lead: 7, safety: 3, known: false,
  days: 100, early: 80, late: 130, need: 'enough', by: null, pieces: 0, sells: { expected: 45, low: 34, high: 56 }, risk: 0, sold7: 7, sold30: 30, band: 'quarter', advice: { do: 'fine' }, ...more,
});
const urgent = row('b', { days: 5, need: 'now', by: '2026-12-25', pieces: 40, advice: { do: 'order', pieces: 40, by: '2026-12-25' } });
const soon = row('a', { days: 14, need: 'soon', by: '2026-12-29', pieces: 20, advice: { do: 'order', pieces: 20, by: '2026-12-29' } });
const later = row('c', { days: 30, by: '2027-01-14' });
const slow = row('d', { days: null, need: 'much', advice: { do: 'cheaper', price: 900 } });
const totals = { pieces: 40, cost: 20_000, price: 40_000, soon: 2, out: 0, slow: 1, stuck: 5000 };

describe('tools for stock', () => {
  it('names what runs out first, and what to do', async () => {
    const { result } = await run('get_stock', {}, { '/stock': { samples: true, rows: [slow, soon, urgent], totals } });
    expect(result.products.map(({ id, days_left, step }: any) => [id, days_left, step])).toEqual([['b', 5, 'Order 40 by 2026-12-25'], ['a', 14, 'Order 20 by 2026-12-29'], ['d', 'over a year', 'Sells slowly. Try ₹900']]);
    const only = await run('get_stock', { show: 'too_much' }, { '/stock': { samples: true, rows: [slow, soon, urgent], totals } });
    expect(only.result.products.map(({ id }: any) => id)).toEqual(['d']);
  });
  it('plans an order with its cost, and leaves the cost out for people who may not see it', async () => {
    const plan = { samples: false, today: '2026-12-25', coming: [{ id: 3, at: 0, product: 'c', name: 'C', pieces: 12, due: '2027-01-02' }] };
    const { result } = await run('plan_restock', {}, { '/stock/plan?days=45': { ...plan, rows: [slow, later, soon, urgent] } });
    expect(result).toMatchObject({ pieces: 60, cost: 30_000, supplier_days_are_our_guess: true, later: [{ order_by: '2027-01-14' }], on_the_way: [{ stock_order_id: 3, pieces: 12, arrives: '2027-01-02' }] });
    expect(result.order.map(({ product_id, cost }: any) => [product_id, cost])).toEqual([['b', 20_000], ['a', 10_000]]);
    const { cost, ...hidden } = urgent;
    const team = await run('plan_restock', { days: 30 }, { '/stock/plan?days=30': { ...plan, rows: [hidden] } });
    expect(team.asked[0].path).toBe('/stock/plan?days=30');
    expect(JSON.stringify(team.result)).not.toContain('"cost"');
  });
  it('writes down an order and its arrival', async () => {
    const ordered = await run('mark_ordered', { product_id: 'b', pieces: 40, arrives: '2027-01-05' }, {});
    expect(ordered.asked).toEqual([{ path: '/stock/orders', method: 'POST', body: { lines: [{ id: 'b', pieces: 40 }], due: '2027-01-05' } }]);
    const arrived = await run('mark_arrived', { stock_order_id: 3 }, {});
    expect(arrived.asked).toEqual([{ path: '/stock/orders/3/arrived', method: 'POST', body: {} }]);
  });
  it('finds a city however it is written, and says when nobody ordered there', async () => {
    const pune = { city: 'Pune', orders: 5, sales: 4000, ended: 4, firstTry: 3, failed: 1, returned: 1, cancelled: 0, share: 1, ordersBefore: 4, salesBefore: 3000, risky: false, noCash: true };
    const answers = { '/cities?days=30': { samples: true, rows: [pune] }, '/cities/Pune?days=30': { city: 'Pune', products: [{ id: 'b', name: 'B', units: 2, sales: 2000 }], problems: [{ id: 'ADDRESS_ISSUE', count: 1 }, { id: '', count: 1 }], pincodes: [{ pincode: '411001', orders: 1, returned: 0 }] } };
    const { result } = await run('get_cities', { city: ' pune' }, answers);
    expect(result).toMatchObject({ orders: 5, payment_first: true, best_products: [{ name: 'B', sold: 2 }], failed_deliveries: [{ reason: 'Problem with the address', parcels: 1 }, { reason: 'No reason known', parcels: 1 }] });
    expect(JSON.stringify(result)).not.toContain('411001');
    await expect(run('get_cities', { city: 'Agra' }, answers)).rejects.toThrow('No orders from Agra');
  });
  it('explains a change with parts that add up, and with evidence', async () => {
    const part = (units: number) => ({ id: 'b', name: 'B', units, sales: units * 1000, profit: 0, returned: 0 });
    const order = { id: 'x', at: 0, name: '', city: 'Pune', lines: [], shipping: 0, codFee: 0, total: 0, status: 'delivered' as const, chat: null, awb: null, history: [], sample: false };
    const change = salesChange([{ ...order, subtotal: 5000 }], [{ ...order, subtotal: 9000 }, { ...order, subtotal: 6000 }]);
    const { result } = await run('explain_sales_change', { days: 7 }, { '/dip?days=7': { ...change, samples: false, verdict: verdict(change, 7), movers: movers([part(5)], [part(15)], { b: { price: [1000, 1000], out: [0, 4], views: null } }, 7), viewsSince: null } });
    expect(result.parts.reduce((sum: number, { rupees }: any) => sum + rupees, 0)).toBe(-10_000);
    expect(result).toMatchObject({ change: -10_000, products: [{ name: 'B', change: -10_000, sold: 5, sold_before: 15, evidence: ['Sold out on 4 days, 0 before'] }] });
  });
  it('keeps the answers short in a big shop', async () => {
    const rows = Array.from({ length: 200 }, (_, index) => row(`product-${index}`, { need: 'now', by: '2026-12-25', pieces: 45, advice: { do: 'order', pieces: 45, by: '2026-12-25' } }));
    const stock = await run('get_stock', {}, { '/stock': { samples: true, rows, totals } });
    const plan = await run('plan_restock', {}, { '/stock/plan?days=45': { samples: true, today: '2026-12-25', rows, coming: [] } });
    for (const { result } of [stock, plan]) expect(JSON.stringify(result).length).toBeLessThan(9000);
    expect(stock.result.found).toBe(200);
    expect(plan.result.pieces).toBe(200 * 45);
  });
});
