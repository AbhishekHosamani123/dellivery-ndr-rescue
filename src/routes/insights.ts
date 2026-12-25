/** What shoppers do before they buy. Nothing here changes anything. */

import { Hono } from 'hono';
import { spanIn, shop, type Ops, type Words } from '../http.ts';

export const insights = new Hono<Ops>();

insights.get('/insights/funnel', async (c) => c.json(await shop(c.env).pathToOrder(spanIn(c))));
insights.get('/insights/time', async (c) => c.json(await shop(c.env).bestTimes(c.req.query('days') === '28' ? 4 : 12, c.req.query('what') === 'visits' ? 'visits' : 'orders')));
insights.get('/insights/searches', async (c) => c.json(await shop(c.env).searched(spanIn(c))));
insights.get('/insights/live', async (c) => c.json(await shop(c.env).liveShoppers()));
insights.get('/insights/repeat', async (c) => c.json(await shop(c.env).repeatBuyers()));

export const insightsWords: Words = {};
