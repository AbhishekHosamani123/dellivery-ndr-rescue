/** What shoppers do before they buy. */

import { Hono } from 'hono';
import type { Ops, Words } from '../http.ts';

export const insights = new Hono<Ops>();

export const insightsWords: Words = {};
