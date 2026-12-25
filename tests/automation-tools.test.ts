import { Hono } from 'hono';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Ops } from '../src/http.ts';
import { may, type Role } from '../src/roles.ts';
import { automation } from '../src/routes/automation.ts';
import { toolsFor } from '../src/tools.ts';
import { openShop } from './shop-in-memory.ts';

let { shop } = openShop();
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-25T12:00:00+05:30') });
  ({ shop } = openShop());
});
afterEach(() => vi.useRealTimers());

/** The tools, the roles, the routes and the shop are the real ones. */
async function use(name: string, input: object = {}, role: Role = 'owner'): Promise<any> {
  const app = new Hono<Ops>().use(async (c, next) => {
    if (!may(role, c.req.method, c.req.path)) return c.json({ error: 'Your role cannot do this.' }, 403);
    c.set('actor', { id: role, name: role, role });
    await next();
  }).route('/', automation);
  const tool = toolsFor((path, init) => app.request(path, init, { SHOP: { idFromName: () => '', get: () => shop } })).find((one) => one.name === name)!;
  return tool.run(z.object(tool.shape).parse(input));
}

it('shows only what is new in the alerts, and the order team only its own', async () => {
  shop.placeOrder([{ id: 'red-tee', qty: 1 }], 'a');
  shop.changeProduct('blue-tee', { stock: 2 });
  await shop.alarm();
  expect((await use('list_alerts')).alerts.map(({ title }: any) => title)).toEqual(expect.arrayContaining(['Washed Blue T-Shirt: only 2 left', expect.stringMatching(/^New order/)]));
  expect((await use('list_alerts', {}, 'orders')).alerts).toEqual([expect.objectContaining({ title: expect.stringMatching(/^New order/), at: expect.stringMatching(/^2026-12-25T/) })]);
  shop.readAlerts('owner');
  expect(await use('list_alerts')).toEqual({ unread: 0, alerts: [] });
  expect((await use('list_alerts', { all: true })).alerts.length).toBeGreaterThan(1);
});

it('follows a city, changes one wish and leaves the others, and stops', async () => {
  await use('watch', { kind: 'product', id: 'linen-shirt', under: 8 });
  await use('watch', { kind: 'product', id: 'linen-shirt', fall: 40 });
  await use('watch', { kind: 'city', id: 'Navi Mumbai' });
  expect(await use('get_watchlist')).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'linen-shirt', sales: 0, alert_when: { under: 8, fall: 40, out: true } }), expect.objectContaining({ id: 'Navi Mumbai' })]));
  await use('unwatch', { kind: 'city', id: 'Navi Mumbai' });
  expect(await use('get_watchlist')).toHaveLength(1);
  await expect(use('watch', { kind: 'product', id: '../../automations/stop' })).rejects.toThrow('not in your shop');
});

it('changes a rule inside its limits, but not for the order team', async () => {
  await use('set_automation', { rule_id: 'big-order', mode: 'ask', numbers: { amount: 4000 } });
  const { rules } = await use('list_automations');
  expect(rules.find(({ id }: any) => id === 'big-order')).toMatchObject({ mode: 'ask', modes: 'off, ask, alone', numbers: { amount: '4000, from 500 to 50000' } });
  await expect(use('set_automation', { rule_id: 'big-order', numbers: { amount: 1 } })).rejects.toThrow('500 to 50,000');
  for (const name of ['list_automations', 'get_watchlist', 'list_festivals']) await expect(use(name, {}, 'orders')).rejects.toThrow('role');
  await expect(use('set_automation', { rule_id: 'big-order', mode: 'off' }, 'orders')).rejects.toThrow('role');
});

it('plans a festival once, and says what is ready', async () => {
  const [first] = await use('list_festivals');
  expect(first).toMatchObject({ id: 'new-year-2027', days_left: 7, last_day_to_ship: '2026-12-27', planned: false });
  expect(await use('plan_festival', { festival_id: 'holi-2027', language: 'hi' })).toMatchObject({ tasks_made: 3, offer: 'prepared later' });
  const holi = await use('list_festivals', { festival_id: 'holi-2027' });
  expect(holi).toMatchObject({ planned: true, about: true, plan: { open_tasks: 3 } });
  expect(holi.message).toContain('{code}');
  await expect(use('plan_festival', { festival_id: 'holi-2027' })).rejects.toThrow('already');
  await expect(use('list_festivals', { festival_id: 'moon-day' })).rejects.toThrow('not in the next 12 months');
});

it('keeps every answer short enough for a chat', async () => {
  shop.showSamples(true);
  for (const { id } of shop.products()) shop.watch('product', id, {});
  for (const [name, input] of [['list_automations', {}], ['list_festivals', {}], ['list_festivals', { festival_id: 'diwali-2027' }], ['get_watchlist', {}], ['list_alerts', { all: true }]] as const) {
    expect(JSON.stringify(await use(name, input)).length, name).toBeLessThan(8000);
  }
});

it('lets the order team mark alerts as read, but keeps settings and marks from others', () => {
  expect([may('orders', 'GET', '/alerts'), may('orders', 'POST', '/alerts/read'), may('orders', 'PUT', '/alerts/settings'), may('orders', 'PUT', '/automations/rescue')]).toEqual([true, true, false, false]);
  expect([may('viewer', 'GET', '/automations/few-left/try'), may('viewer', 'POST', '/alerts/read'), may('viewer', 'PUT', '/alerts/settings')]).toEqual([true, false, false]);
});
