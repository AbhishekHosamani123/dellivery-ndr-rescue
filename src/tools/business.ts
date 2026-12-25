/** Tools for figures, reports, tasks and the team. */

import { z } from 'zod';
import { GROUPINGS, type Grouping } from '../reports.ts';
import { at, DAYS, PAGE, query, type Row, type Toolbox } from './kit.ts';
import { ORDER_STATUS } from './orders.ts';

export function businessTools({ tool, send }: Toolbox): void {
  tool('look', 'get_overview', 'Sales overview', 'Sales, orders, average order, delivery success, best sellers, low stock and what is waiting, compared with the period before.',
    { days: DAYS },
    ({ days = 30 }) => send(`/overview?days=${days}`));

  tool('look', 'get_profit', 'Profit and returns', 'Sales, product costs, discounts, returns and profit, in total and by product, compared with the period before.',
    { days: DAYS },
    ({ days = 30 }) => send(`/money?days=${days}`));

  tool('look', 'make_report', 'Make a report', 'Orders, pieces, sales, profit and returns, grouped any way you need. Use it for every question about figures that the other tools do not answer.',
    {
      by: z.enum(Object.keys(GROUPINGS) as [Grouping, ...Grouping[]]), days: z.number().int().min(1).max(180).optional().describe('The last days to count. The default is 30'),
      city: z.string().optional(), status: z.enum(ORDER_STATUS).optional(), product_id: z.string().optional().describe('Only orders with this product'),
    },
    ({ by, days = 30, city, status, product_id }) => send(`/report?${query({ by, days, city, status, product: product_id })}`));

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
