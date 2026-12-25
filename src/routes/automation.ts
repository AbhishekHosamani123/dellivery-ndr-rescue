/** Rules that work alone, alerts, the watchlist and the festival plan. */

import { Hono } from 'hono';
import type { Ops, Words } from '../http.ts';

export const automation = new Hono<Ops>();

export const automationWords: Words = {};
