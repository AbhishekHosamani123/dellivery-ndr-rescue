/** The merchant's email address: connecting it, and what was sent. */

import { Hono } from 'hono';
import type { App, Ops, Words } from '../http.ts';

export const email = new Hono<Ops>();
/** Pages that nobody has to log in for. */
export const emailPublic = new Hono<App>();

export const emailWords: Words = {};
