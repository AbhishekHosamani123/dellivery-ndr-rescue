/** How the shop is doing, in plain words. */

import { rupees } from './format';

interface Day { sales: number; orders: number }
const orders = (count: number) => `${count.toLocaleString('en-IN')} ${count === 1 ? 'order' : 'orders'}`;

/** `before` are the sales of the same number of days before them. `past` names a time that is over, and what it is compared with. Without it, `days` ends with today. */
export function headline(days: Day[], before: number, past?: { name: string; before: string }): { title: string; about: string } {
  const [today, yesterday] = [days.at(-1)!, days.at(-2)];
  const sales = days.reduce((sum, day) => sum + day.sales, 0);
  const count = days.reduce((sum, day) => sum + day.orders, 0);
  const change = before ? Math.round(((sales - before) / before) * 100) : null;
  const one = days.length === 1;
  const time = past ? (one ? 'that day' : `these ${days.length} days`) : one ? 'today' : `the last ${days.length} days`;
  const [during, over] = one ? [past ? `on ${time}` : time, past ? `on ${time}` : time] : [`in ${time}`, `over ${time}`];
  const title = !count ? `No orders ${during}`
    : change === null ? `${orders(count)} ${during}`
      : Math.abs(change) < 3 ? `Sales are steady ${over}`
        : `Sales are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% ${over}`;
  return {
    title,
    about: past ? `${past.name}: ${rupees(sales)} from ${orders(count)}, compared with ${past.before}.` : `${today.orders ? `Today so far ${rupees(today.sales)} from ${orders(today.orders)}.` : 'No order yet today.'} ${!yesterday ? '' : yesterday.orders ? `Yesterday ${rupees(yesterday.sales)} from ${orders(yesterday.orders)}.` : 'None came yesterday.'}`,
  };
}
