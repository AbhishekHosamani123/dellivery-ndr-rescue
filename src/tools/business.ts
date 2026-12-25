/** Tools for figures, reports, tasks and the team. */

import { z } from 'zod';
import { daysStart, istDate } from '../dates.ts';
import { GROUPINGS, type Grouping } from '../reports.ts';
import { at, DAYS, PAGE, query, type Row, type Toolbox, TO } from './kit.ts';
import { ORDER_STATUS } from './orders.ts';

/** The names say what each amount is, so that an AI cannot mix them up. */
const costNames = ({ orders, cancelled, returns, gross, discounts, sales, fees, cost, courier, cash, packing, lost, fixed, profit }: Row) =>
  ({ orders, cancelled, came_back: returns, at_full_price: gross, discounts, sales, fees_from_shoppers: fees, product_costs: cost, courier, cash_handling: cash, packing, returned_parcels: lost, monthly_costs: fixed, profit });
const HELPS: Record<string, string> = { returns: 'Half as many returned parcels', losing: 'No product that loses money', buying: 'Buying products 5% cheaper', courier: 'A courier that is ₹10 cheaper for each parcel' };

/** Says in words if a figure went up or down since the row before, because an AI mixes the two up. */
export const withChange = (rows: Row[]): Row[] => rows.map((row, index) => {
  const before = rows[index - 1];
  if (!before) return row;
  const turn = (now: number, was: number) => (now === was || !was ? 'same' : `${now > was ? 'up' : 'down'} ${Math.abs(((now - was) / Math.abs(was)) * 100).toFixed(1)}%`);
  return { ...row, since_the_one_before: Object.fromEntries(['orders', 'sales', 'average', 'profit', 'returnRate'].map((key) => [key, turn(row[key], before[key])])) };
});

export function businessTools({ tool, send }: Toolbox): void {
  tool('look', 'get_overview', 'Sales overview', 'Sales, orders, average order, delivery success, best sellers, low stock and what is waiting, compared with the period before.',
    { days: DAYS, to: TO },
    ({ days = 30, to }) => send(`/overview?${query({ days, to })}`));

  tool('look', 'get_profit', 'Profit and costs', 'What is left after product costs, courier, cash handling, packing, returns and monthly costs, in total and by product, compared with the period before.',
    { days: DAYS, to: TO },
    async ({ days = 30, to }) => {
      const { samples, guessed, total, before, products, helps } = await send(`/money?${query({ days, to })}`);
      return {
        samples, parcel_costs_are_our_guess: guessed, now: costNames(total), before: costNames(before), would_have_left_more: helps.map(({ id, rupees }: Row) => ({ step: HELPS[id], rupees })),
        lose_money: products.filter(({ profit }: Row) => profit < 0).map(({ name }: Row) => name),
        products: products.slice(0, 35).map(({ id, name, units, sales, profit, profitBefore, returned }: Row) => ({ id, name, sold: units, sales, profit, profit_before: profitBefore, came_back: returned || undefined })),
      };
    });

  tool('look', 'make_report', 'Make a report', 'Orders, pieces, sales, profit and returns, grouped any way you need. By month, every month in the answer is whole, except the current one when "unfinished" names it. Use it for every question about figures that the other tools do not answer.',
    {
      by: z.enum(Object.keys(GROUPINGS) as [Grouping, ...Grouping[]]), days: z.number().int().min(1).max(730).optional().describe('The last days to count, up to today. The default is 30. To compare two months, use at least 62'),
      city: z.string().optional(), status: z.enum(ORDER_STATUS).optional(), product_id: z.string().optional().describe('Only orders with this product'),
    },
    async ({ by, days = 30, city, status, product_id }) => {
      const now = Date.now();
      // Half a month at the start would look like a bad month.
      const whole = by === 'month' ? Math.round((daysStart(1, now) - Date.parse(`${istDate(now, 1 - days).slice(0, 7)}-01T00:00:00+05:30`)) / 86_400_000) + 1 : days;
      const made = await send(`/report?${query({ by, days: whole, city, status, product: product_id })}`);
      if (by === 'week' || by === 'month') made.rows = withChange(made.rows);
      return { ...made, today: istDate(now), unfinished: by === 'month' ? istDate(now).slice(0, 7) : undefined };
    });

  tool('look', 'list_tasks', 'List tasks', 'Everything that waits for a person, urgent first: orders, customers, campaigns to approve, stock, prices and tasks of the team.', {},
    async () => { const { open, skipped, done } = await send('/tasks'); return { open: open.map(({ act, link, ...task }: Row) => task), skipped: skipped.length, done: done.slice(0, 10) }; });

  tool('change', 'add_task', 'Add a task', 'Adds a task for the team.',
    { title: z.string().min(1).max(120), detail: z.string().max(500).optional(), member_id: z.string().optional().describe('id from list_team'), urgent: z.boolean().optional(), due: z.iso.date().optional().describe('For example 2026-12-31') },
    ({ title, detail, member_id, urgent, due }) => send('/tasks', 'POST', { title, detail, member: member_id, urgent, due: due && Date.parse(`${due}T18:00:00+05:30`) }));

  tool('change', 'finish_task', 'Finish a task', 'Marks a task of the team as done. Its key starts with "todo-". Other tasks finish by themselves when the work is done.', { key: z.string() }, ({ key }) => send(`/tasks/${at(key)}/done`, 'POST'));

  tool('change', 'skip_task', 'Skip a task', 'Hides a suggested task for a week.', { key: z.string() }, ({ key }) => send(`/tasks/${at(key)}/skip`, 'POST', {}));

  tool('look', 'list_team', 'List the team', 'Who works in the shop, their role, and how many open orders each one has.', {}, () => send('/team'));

  tool('look', 'list_activity', 'Show the activity log', 'Who changed what, newest first. "app" is the AI app that did it for a person.', { who: z.enum(['people', 'ai']).optional(), page: PAGE }, ({ who, page }) => send(`/activity?${query({ who, page })}`));
}
