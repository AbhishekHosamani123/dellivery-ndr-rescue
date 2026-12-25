/** The briefing, the shop's score, the owner report and the shop's memory. */

import { Hono } from 'hono';
import type { Ops, Words } from '../http.ts';

export const owner = new Hono<Ops>();

export const ownerWords: Words = {};
