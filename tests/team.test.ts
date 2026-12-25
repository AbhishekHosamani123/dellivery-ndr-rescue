import { describe as group, expect, it } from 'vitest';
import { describe } from '../src/activity.ts';
import { report } from '../src/reports.ts';
import { may } from '../src/roles.ts';
import type { ShopOrder } from '../src/orders.ts';

group('roles', () => {
  it('lets the owner do everything', () => {
    for (const path of ['/team', '/whatsapp/connect', '/campaigns']) expect(may('owner', 'POST', path)).toBe(true);
  });
  it('keeps the team and WhatsApp for the owner', () => {
    expect(may('manager', 'GET', '/team')).toBe(true);
    expect(may('manager', 'POST', '/team')).toBe(false);
    expect(may('manager', 'DELETE', '/team/x')).toBe(false);
    expect(may('manager', 'POST', '/whatsapp/disconnect')).toBe(false);
    expect(may('manager', 'POST', '/campaigns/proposals/1')).toBe(true);
  });
  it('shows the order team no money, customers or campaigns', () => {
    for (const path of ['/money', '/overview', '/customers', '/campaigns', '/coupons', '/report', '/activity', '/team', '/ideas', '/reviews', '/something-new']) expect(may('orders', 'GET', path)).toBe(false);
    for (const path of ['/orders/bulk', '/orders/SH-1/status', '/conversations/x/messages', '/tasks']) expect(may('orders', 'POST', path)).toBe(true);
    expect(may('orders', 'PUT', '/products/x')).toBe(false);
    expect(may('orders', 'PUT', '/brands/x')).toBe(false);
  });
  it('lets a viewer change nothing', () => {
    for (const area of ['orders/bulk', 'products/x', 'campaigns', 'coupons', 'tasks', 'team', 'samples', 'ideas', 'reviews/1', 'conversations/x/messages']) {
      for (const method of ['POST', 'PUT', 'DELETE']) expect(may('viewer', method, `/${area}`)).toBe(false);
    }
    expect(may('viewer', 'GET', '/orders')).toBe(true);
    expect(may('viewer', 'GET', '/team')).toBe(false);
  });
});

group('reports', () => {
  const order = (part: Partial<ShopOrder>): ShopOrder => ({ id: 'x', at: Date.parse('2026-12-20T20:00:00Z'), name: 'A', city: 'Pune', lines: [{ id: 'linen-shirt', qty: 2, price: 500 }], subtotal: 1000, shipping: 0, codFee: 0, total: 1000, status: 'delivered', chat: null, awb: null, history: [], sample: false, ...part });
  const products = [{ id: 'linen-shirt', cost: 300 }, { id: 'canvas-tote', cost: 100 }];
  const costs = { courier: 0, cash: 0, packing: 0, fixed: 0 };
  it('counts sales after the discount, and profit after costs', () => {
    expect(report([order({ discount: 100 })], products, costs, 'city')).toEqual([{ key: 'Pune', orders: 1, units: 2, sales: 900, average: 900, profit: 300, returned: 0, returnRate: 0 }]);
  });
  it('counts a return as a cost and not as a sale', () => {
    const [row] = report([order({}), order({ status: 'returned' })], products, costs, 'product');
    expect(row).toMatchObject({ orders: 2, units: 2, sales: 1000, profit: 225, returned: 1, returnRate: 0.5 });
  });
  it('uses Indian days', () => {
    expect(report([order({})], products, costs, 'day')[0].key).toBe('2026-12-21');
    expect(report([order({})], products, costs, 'weekday')[0].key).toBe('Monday');
    expect(report([order({})], products, costs, 'week')[0].key).toBe('2026-12-21');
    expect(report([order({})], products, costs, 'hour')[0].key).toBe('01:00');
  });
  it('counts an order once in each product it has', () => {
    const two = order({ lines: [{ id: 'linen-shirt', qty: 1, price: 500 }, { id: 'canvas-tote', qty: 1, price: 500 }] });
    expect(report([two], products, costs, 'product').map(({ orders }) => orders)).toEqual([1, 1]);
    expect(report([two], products, costs, 'city')[0].orders).toBe(1);
  });
});

group('activity log', () => {
  it('says what happened in simple words', () => {
    expect(describe('POST', '/orders/bulk', { ids: ['a', 'b'], status: 'packed' })![0]).toBe('Packed: 2 orders');
    expect(describe('PUT', '/products/linen-shirt', { price: 650 })![0]).toBe('Changed White Linen Shirt: price ₹650');
    expect(describe('POST', '/campaigns', { group: 'cart', percent: 10, propose: true })![0]).toContain('Proposed a campaign: 10% off');
  });
  it('never writes down what was said to a customer', () => {
    expect(describe('POST', '/conversations/x/messages', { text: 'Hello Asha' })![0]).not.toContain('Asha');
    expect(describe('POST', '/orders/SH-1/notes', { text: 'Asha is away' })![0]).not.toContain('Asha');
  });
});
