/** Stock, restocking, profit, returns, orders by city, and why sales changed. */

import { daysStart } from './dates.ts';
import type { Env } from './desk.ts';
import { money } from './growth.ts';
import { Inbox } from './inbox.ts';

export class Stock extends Inbox {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  money(days: number) {
    const start = daysStart(days);
    const orders = this.ordersSince(daysStart(days * 2));
    const products = this.products();
    const current = money(orders.filter(({ at }) => at >= start), products);
    return { ...current, before: money(orders.filter(({ at }) => at < start), products).total };
  }
}
