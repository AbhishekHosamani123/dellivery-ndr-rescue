/** The briefing, the shop's score, the owner report, and what the shop's AI should remember. This is the class that runs. */

import { Automations } from './automations.ts';
import type { Env } from './desk.ts';
import { health } from './growth.ts';
import { LOW_STOCK } from './shop.ts';

export class Shop extends Automations {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  health(days: number) {
    const { total, before } = this.money(days);
    const { totals: { now } } = this.overview(days);
    const products = this.products().filter(({ hidden }) => !hidden);
    const buyers = this.everyone().filter(({ orders }) => orders);
    return health({
      sales: total.sales, salesBefore: before.sales, delivered: now.delivered, ended: now.ended, profit: total.profit,
      products: products.length, low: products.filter(({ stock }) => stock <= LOW_STOCK).length,
      customers: buyers.length, returning: buyers.filter(({ orders }) => orders > 1).length,
    });
  }
}
