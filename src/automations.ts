/** Rules that work alone, alerts, the watchlist and the festival plan. */

import type { Env } from './desk.ts';
import { Products } from './products.ts';

export class Automations extends Products {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }
}
