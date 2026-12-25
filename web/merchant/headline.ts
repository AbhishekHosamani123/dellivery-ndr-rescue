/** How the shop is doing, in plain words. */

import { rupees } from './format';

interface Day { sales: number; orders: number }
const orders = (count: number) => `${count.toLocaleString('en-IN')} ${count === 1 ? 'order' : 'orders'}`;

/** `days` ends with today, which is not over yet. `before` are the sales of the same number of days before them. */
export function headline(days: Day[], before: number): { title: string; about: string } {
  const [today, yesterday] = [days.at(-1)!, days.at(-2)!];
  const sales = days.reduce((sum, day) => sum + day.sales, 0);
  const count = days.reduce((sum, day) => sum + day.orders, 0);
  const change = before ? Math.round(((sales - before) / before) * 100) : null;
  const time = `the last ${days.length} days`;
  const title = !count ? `No orders in ${time}`
    : change === null ? `${orders(count)} in ${time}`
      : Math.abs(change) < 3 ? `Sales are steady over ${time}`
        : `Sales are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% over ${time}`;
  return {
    title,
    about: `${today.orders ? `Today so far ${rupees(today.sales)} from ${orders(today.orders)}.` : 'No order yet today.'} ${yesterday.orders ? `Yesterday ${rupees(yesterday.sales)} from ${orders(yesterday.orders)}.` : 'None came yesterday.'}`,
  };
}
