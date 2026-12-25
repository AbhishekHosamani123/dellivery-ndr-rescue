/** Rules that work alone, alerts, the watchlist and the festival plan. */

import type { Env } from './desk.ts';
import { Team } from './team.ts';

export class Automations extends Team {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }
}
