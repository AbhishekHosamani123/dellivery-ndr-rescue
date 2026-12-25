/** Rules, alerts, the watchlist and the festival plan. */

import { Hono } from 'hono';
import { isAlertKind } from '../alerts.ts';
import { productById } from '../catalogue.ts';
import { FESTIVALS } from '../festivals.ts';
import { body, readText, shop, type Ops, type Words } from '../http.ts';
import { isRule, RULES, type Mode } from '../rules.ts';
import type { WatchKind } from '../watch.ts';

export const automation = new Hono<Ops>();

const isMode = (value: unknown): value is Mode => value === 'off' || value === 'ask' || value === 'alone';
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const NO_RULE = { error: 'This rule does not exist.' };

// Rules

automation.get('/automations', async (c) => c.json(await shop(c.env).automations()));

automation.get('/automations/log', async (c) => {
  const { rule, state, page } = c.req.query();
  return c.json(await shop(c.env).ruleLog({ rule, state, page: Math.max(1, Number(page) || 1) }));
});

automation.get('/automations/:id', async (c) => {
  const id = c.req.param('id');
  return isRule(id) ? c.json(await shop(c.env).ruleDetails(id)) : c.json(NO_RULE, 404);
});

automation.put('/automations/:id', async (c) => {
  const id = c.req.param('id');
  const { mode, settings = {} } = await body(c);
  if (!isRule(id)) return c.json(NO_RULE, 404);
  if ((mode !== undefined && !isMode(mode)) || !isObject(settings)) return c.json({ error: 'Choose Off, Ask me first, or Does it alone.' }, 400);
  const store = shop(c.env);
  await store.setSite(new URL(c.req.url).origin);
  const problem = await store.changeRule(id, mode, settings);
  return problem ? c.json({ error: problem }, 400) : c.json({ ok: true });
});

automation.post('/automations/stop', async (c) => {
  await shop(c.env).stopRules((await body(c)).stop !== false);
  return c.json({ ok: true });
});

automation.post('/automations/write', async (c) => {
  const text = await readText(c);
  if (!text) return c.json({ error: 'Please write one sentence, for example: Tell me when an order waits more than 12 hours.' }, 400);
  const draft = await shop(c.env).draftRule(text);
  return typeof draft === 'string' ? c.json({ error: draft }, 409) : c.json(draft);
});

/** Shows what the rule would do, and does nothing. Other numbers than the saved ones come as ?hours=12. */
automation.get('/automations/:id/try', async (c) => {
  const id = c.req.param('id');
  if (!isRule(id)) return c.json(NO_RULE, 404);
  const preview = await shop(c.env).tryRule(id, Object.fromEntries(Object.entries(c.req.query()).map(([key, value]) => [key, Number(value)])));
  return typeof preview === 'string' ? c.json({ error: preview }, 400) : c.json(preview);
});

automation.post('/automations/:id/run', async (c) => {
  const id = c.req.param('id');
  if (!isRule(id)) return c.json(NO_RULE, 404);
  const count = await shop(c.env).runNow(id);
  return typeof count === 'string' ? c.json({ error: count }, 409) : c.json({ count });
});

automation.post('/automations/log/:id', async (c) => {
  const { yes } = await body(c);
  if (typeof yes !== 'boolean') return c.json({ error: 'Please answer with yes or no.' }, 400);
  const problem = await shop(c.env).answer(Number(c.req.param('id')), yes, c.get('actor').name);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

automation.post('/automations/log/:id/undo', async (c) => {
  const problem = await shop(c.env).undoRule(Number(c.req.param('id')), c.get('actor').name);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

// Alerts

automation.get('/alerts', async (c) => c.json(await shop(c.env).alerts(c.get('actor'))));

automation.post('/alerts/read', async (c) => {
  const { ids } = await body(c);
  if (ids !== undefined && !(Array.isArray(ids) && ids.length <= 100 && ids.every(Number.isInteger))) return c.json({ error: 'Please send the numbers of the alerts.' }, 400);
  await shop(c.env).readAlerts(c.get('actor').id, ids as number[] | undefined);
  return c.json({ ok: true });
});

automation.get('/alerts/settings', async (c) => c.json(await shop(c.env).alertSettings()));

automation.put('/alerts/settings', async (c) => {
  const { kind, on, email, settings } = await body(c);
  if (!isAlertKind(kind) || (on !== undefined && typeof on !== 'boolean') || (email !== undefined && typeof email !== 'boolean') || (settings !== undefined && !isObject(settings))) return c.json({ error: 'Please choose one of the alerts.' }, 400);
  const store = shop(c.env);
  await store.setSite(new URL(c.req.url).origin);
  const problem = await store.setAlert(kind, { on, email, settings });
  return problem ? c.json({ error: problem }, 400) : c.json({ ok: true });
});

// Watchlist

const isWatchKind = (value: string): value is WatchKind => value === 'product' || value === 'city';

automation.get('/watchlist', async (c) => c.json(await shop(c.env).watchlist()));

automation.put('/watchlist/:kind/:id', async (c) => {
  const { kind, id } = c.req.param();
  if (!isWatchKind(kind)) return c.json({ error: 'You can watch products and cities.' }, 400);
  const problem = await shop(c.env).watch(kind, id.trim(), await body(c));
  return problem ? c.json({ error: problem }, 400) : c.json({ ok: true });
});

automation.delete('/watchlist/:kind/:id', async (c) => {
  const { kind, id } = c.req.param();
  if (isWatchKind(kind)) await shop(c.env).unwatch(kind, id);
  return c.json({ ok: true });
});

// Festivals

automation.get('/festivals', async (c) => c.json(await shop(c.env).festivals()));

automation.post('/festivals/:key/plan', async (c) => {
  const { language = 'en' } = await body(c);
  if (language !== 'en' && language !== 'hinglish' && language !== 'hi' && language !== 'ta') return c.json({ error: 'Choose English, Hinglish, Hindi or Tamil.' }, 400);
  const plan = await shop(c.env).planFestival(c.req.param('key'), language, c.get('actor').name);
  return typeof plan === 'string' ? c.json({ error: plan }, 409) : c.json(plan, 201);
});

const MODE: Record<Mode, string> = { off: 'Switched off the rule', ask: 'Set to ask first: the rule', alone: 'Set to work alone: the rule' };

export const automationWords: Words = {
  automations({ id, what, body: { mode, stop, yes } }) {
    if (id === 'write') return null;
    if (id === 'stop') return [stop === false ? 'Started the rules again' : 'Stopped all rules', 'automations'];
    if (id === 'log') return [yes === undefined ? 'Took back what a rule did' : `Said ${yes ? 'yes' : 'no'} to a question of a rule`, 'automations/log'];
    return isRule(id) ? [`${what === 'run' ? 'Ran the rule' : isMode(mode) ? MODE[mode] : 'Changed the numbers of the rule'} “${RULES[id].name}”`, 'automations'] : null;
  },
  alerts: ({ id }) => (id === 'settings' ? ['Changed which alerts come', 'alerts'] : null),
  watchlist: ({ method, id, what }) => [`${method === 'DELETE' ? 'Took off the watchlist:' : 'Put on the watchlist:'} ${id === 'product' ? productById(what)?.name ?? 'a product' : what}`, 'watchlist'],
  festivals: ({ id }) => [`Planned ${FESTIVALS.find((one) => one.id === id.slice(0, -5))?.name ?? 'a festival'}`, 'festivals'],
};
