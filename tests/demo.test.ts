import { describe, expect, it } from 'vitest';
import { readSpan } from '../src/dates.ts';
import { hideKeys, withoutContacts } from '../src/privacy.ts';
import { hidesPeople, may, TEAM_ROLES } from '../src/roles.ts';
import { headline } from '../web/merchant/headline.ts';
import { quickRanges, rangeBefore, rangeText } from '../web/merchant/ranges.ts';
import { inSteps } from '../web/merchant/steps.ts';

const can = (method: string, path: string) => may('demo', method, path);

describe('the demo merchant', () => {
  it('works in the real dashboard', () => {
    for (const path of ['/overview', '/inbox', '/activity', '/team', '/whatsapp']) expect(can('GET', path)).toBe(true);
    for (const path of ['/campaigns', '/campaigns/write', '/campaigns/proposals/3', '/orders/SH-1/status', '/ask', '/tasks/x/done', '/conversations/abc/takeover', '/product-texts/x']) expect(can('POST', path)).toBe(true);
    for (const path of ['/campaigns/proposals', '/conversations', '/orders', '/tasks']) expect(can('POST', path)).toBe(true); // So the buttons are there.
    for (const path of ['/products', '/products/linen-shirt', '/brands']) expect(can('PUT', path)).toBe(true);
  });

  it('cannot reach real people, publish, or lock the owner out', () => {
    for (const path of ['/whatsapp/connect', '/whatsapp/disconnect', '/whatsapp/test', '/email/connect', '/email/test', '/owner-report/email', '/inbox/1/messages', '/team', '/products', '/products/import', '/reviews/1/answer', '/memory', '/automations/stop']) expect(can('POST', path)).toBe(false);
    for (const path of ['/samples', '/team/guests', '/campaigns/rules', '/automations/x', '/products/x/details', '/product-texts/x']) expect(can('PUT', path)).toBe(false);
    expect(can('GET', '/orders.csv')).toBe(false);
    expect(can('DELETE', '/products/x')).toBe(false);
  });

  it('is not a role for the team, and sees no real customer', () => {
    expect(TEAM_ROLES).toEqual(['manager', 'orders', 'viewer']);
    expect(hidesPeople('demo')).toBe(true);
    expect(JSON.stringify(withoutContacts({ messages: [{ by: 'customer', text: 'Call Meera on 98765 43210' }], qr: 'secret' }))).not.toMatch(/43210|secret/);
    const id = '0b9d4c1e-7a52-4f0e-9d7b-2f6a8c1e3b5d';
    expect(hideKeys(id)).toBe(hideKeys(id));
    expect(hideKeys(id)).not.toContain(id);
  });
});

describe('the days of a report', () => {
  const now = Date.parse('2026-12-25T15:00:00+05:30');
  it('reads any days, and falls back to the last 30', () => {
    expect(readSpan({ from: '2025-01-01', to: '2025-12-31' }, now)).toEqual({ days: 365, now: Date.parse('2026-01-01T00:00:00+05:30') - 1 });
    expect(readSpan({ from: '2026-12-25', to: '2026-12-25' }, now)).toEqual({ days: 1, now });
    expect(readSpan({ days: '7', to: '2026-11-30' }, now)).toEqual({ days: 7, now: Date.parse('2026-12-01T00:00:00+05:30') - 1 });
    for (const wrong of [{}, { days: '0' }, { from: '2026-12-20', to: '2026-12-10' }, { from: '1999-01-01' }, { days: 'x' }]) expect(readSpan(wrong, now).days).toBe(30);
    expect(readSpan({ from: '2026-12-01', to: '2030-01-01' }, now)).toEqual({ days: 25, now });
  });

  it('names the quick choices and the time before', () => {
    const all = Object.fromEntries(quickRanges('2026-12-25'));
    expect(all['Last year']).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(rangeBefore(all['Last year'])).toEqual({ from: '2024-01-02', to: '2024-12-31' });
    expect(rangeText(all['Last 7 days'], '2026-12-25', false)).toMatch(/19 Dec to 25 Dec/);
  });

  it('puts long times into whole weeks and months', () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ date: new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10), sales: index }));
    const sum = (list: { sales: number }[]) => list.reduce((total, { sales }) => total + sales, 0);
    for (const [count, step, length, missing] of [[30, 'day', 30, 0], [364, 'week', 52, 0], [365, 'week', 52, 1], [730, 'month', 24, 0]] as const) {
      const made = inSteps(rows(count));
      expect([made.step, made.rows.length, sum(made.rows)]).toEqual([step, length, sum(rows(count).slice(missing))]);
    }
  });

  it('does not call a day of last year today', () => {
    expect(headline([{ sales: 100, orders: 1 }], 0, { name: '10 Nov', before: '9 Nov' })).toEqual({ title: '1 order on that day', about: '10 Nov: ₹100 from 1 order, compared with 9 Nov.' });
    expect(headline([{ sales: 100, orders: 1 }], 50).title).toBe('Sales are up 100% today');
  });
});
