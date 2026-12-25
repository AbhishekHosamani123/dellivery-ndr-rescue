/** Stock, profit, orders by city, returns, and why sales changed. */

import { Hono } from 'hono';
import { daysIn, shop, type Ops, type Words } from '../http.ts';

export const stock = new Hono<Ops>();

stock.get('/money', async (c) => c.json(await shop(c.env).money(daysIn(c))));

export const stockWords: Words = {};
