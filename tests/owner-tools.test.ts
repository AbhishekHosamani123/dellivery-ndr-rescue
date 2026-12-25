import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/catalogue.ts';
import { daysStart, istDate } from '../src/dates.ts';
import { CHAPTER_IDS, ownerReport } from '../src/insight-report.ts';
import { COSTS, statement } from '../src/profit.ts';
import { report } from '../src/reports.ts';
import { sampleDay } from '../src/samples.ts';
import { measure } from '../src/score.ts';
import { reportForAi } from '../src/tools/owner.ts';
import { toolsFor } from '../src/tools.ts';

const now = Date.parse('2026-12-25T12:00:00+05:30');
const products = PRODUCTS.map((product, index) => ({ ...product, stock: 3 + ((index * 17) % 46), cost: Math.round(product.price * 0.55), hidden: false }));
const orders = Array.from({ length: 180 }, (_, ago) => sampleDay(istDate(now, -ago), ago, now)).flat().filter(({ at }) => at <= now).sort((a, b) => a.at - b.at);
const made = (days: number) => ownerReport({ now, days, orders, products, costs: COSTS, assumed: products.length, people: [], campaigns: [], codes: new Map(), reviews: [], rescue: [], cash: { wait: 7, days: [], totals: { waiting: 0, late: 0, missing: 0 } } });

/** Runs one tool, and records which route it calls. */
async function run(name: string, input: object, answer: unknown = { ok: true }) {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const tool = toolsFor((path, init) => { calls.push({ path, method: init?.method, body: init?.body && JSON.parse(init.body as string) }); return Response.json(answer); }).find((one) => one.name === name)!;
  return { result: await tool.run(input), calls };
}

describe('the report for an AI app', () => {
  it('says in words what went up and what went down', async () => {
    const row = { orders: 10, sales: 200, average: 20, profit: 50, returnRate: 0.1 };
    const { result } = await run('make_report', { by: 'month', days: 62 }, { rows: [row, { ...row, sales: 150, average: 15, returnRate: 0.2 }] });
    expect((result as { rows: object[] }).rows[1]).toMatchObject({ since_the_one_before: { orders: 'same', sales: 'down 25.0%', average: 'down 25.0%', returnRate: 'up 100.0%' } });
  });
  it('starts a report by month on the first day of a month', async () => {
    const { calls: [{ path }] } = await run('make_report', { by: 'month', days: 60 }, { rows: [] });
    const start = istDate(daysStart(Number(new URLSearchParams(path.split('?')[1]).get('days'))));
    expect(start).toBe(`${istDate(Date.now(), -59).slice(0, 7)}-01`);
  });
  it('names every chapter, and stays short enough for a chat', () => {
    for (const days of [7, 30, 90]) {
      const report = reportForAi(made(days)) as { chapters: Record<string, string> };
      expect(Object.keys(report.chapters)).toEqual(CHAPTER_IDS);
      expect(JSON.stringify(report).length).toBeLessThan(8000);
    }
  });
  it('gives one chapter with its figures and tables, and that is short enough too', () => {
    for (const id of CHAPTER_IDS) expect(JSON.stringify(reportForAi(made(90), id)).length).toBeLessThan(8000);
    expect(reportForAi(made(30), 'profit')).toMatchObject({ chapter: { id: 'profit', figures: [{ label: 'Profit' }, {}, {}, {}], tables: [{ title: 'Products that earned the most' }] } });
  });
  it('shortens every chapter alike when there is too much to say', () => {
    const report = made(30);
    const long = { ...report, chapters: report.chapters.map((chapter) => ({ ...chapter, text: Array.from({ length: 9 }, (_, line) => `${line} ${'x'.repeat(150)}`) })) };
    const { chapters } = reportForAi(long) as { chapters: Record<string, string> };
    expect(new Set(Object.values(chapters).map(({ length }) => length)).size).toBe(1);
    expect(chapters.sales.startsWith('0 ')).toBe(true);
  });
  it('asks the same route as the page', async () => {
    const { calls, result } = await run('get_owner_report', { days: 7, chapter: 'sales' }, made(7));
    expect(calls).toEqual([{ path: '/owner-report?days=7', method: 'GET', body: undefined }]);
    expect(result).toMatchObject({ chapter: { title: 'Sales' } });
  });
});

describe('goals and memory for an AI app', () => {
  it('changes only the goals it was given', async () => {
    expect((await run('set_goals', { sales: 400000 })).calls).toEqual([{ path: '/score/goals', method: 'PUT', body: { sales: 400000 } }]);
  });
  it('says that a new entry waits for the merchant', async () => {
    const { calls, result } = await run('remember', { kind: 'rule', text: 'Never discount watches.' }, { id: 4, accepted: false });
    expect(calls).toEqual([{ path: '/memory', method: 'POST', body: { kind: 'rule', text: 'Never discount watches.' } }]);
    expect(result).toEqual({ saved: true, next: 'It counts after the merchant accepts it on the page “Shop memory”.' });
  });
  it('reads the text without the names of who wrote it', async () => {
    const { result } = await run('read_memory', {}, { text: '- Rules: Never discount watches.', left: 0, entries: [{ by: 'Priya', accepted: false }, { by: 'Priya', accepted: true }] });
    expect(result).toEqual({ text: '- Rules: Never discount watches.', waiting_for_the_merchant: 1 });
  });
});

it('shows the same profit in the report, the score, the report builder and on the Money page', () => {
  const start = daysStart(30, now);
  const month = orders.filter(({ at }) => at >= start);
  const { profit, sales } = statement(month, products, COSTS, 30).total;
  const figures = made(30).chapters.find(({ id }) => id === 'profit')!.figures!;
  expect(figures.find(({ label }) => label === 'Profit')!.value).toBe(profit);
  expect(measure({ orders, products, costs: COSTS, reviews: [], waiting: 0, now })).toMatchObject({ sales, profit });
  for (const by of ['day', 'product'] as const) expect(report(month, products, COSTS, by).reduce((sum, row) => sum + row.profit, 0)).toBe(profit);
});
