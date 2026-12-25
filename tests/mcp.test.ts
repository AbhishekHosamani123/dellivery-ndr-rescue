import { describe, expect, it } from 'vitest';
import { mcpServer } from '../src/mcp.ts';
import { SKILLS } from '../src/skills.ts';
import { showDelivery } from '../src/tools/orders.ts';
import { createMcpHandler } from '@modelcontextprotocol/server';

const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

/** Sends one MCP request and records which routes the tools call. */
async function ask(canChange: boolean, method: string, params: object, answer: (path: string) => Response = () => Response.json({ ok: true })) {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const call = (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method, body: init?.body && JSON.parse(init.body as string) });
    return answer(path);
  };
  const response = await createMcpHandler(() => mcpServer(call, { change: canChange, contacts: false })).fetch(new Request('https://shop.test/mcp', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }));
  const text = await response.text();
  const { result, error } = JSON.parse(text.startsWith('{') ? text : text.match(/^data: (.+)$/m)![1]);
  return { result, error, calls };
}

describe('tools for AI apps', () => {
  it('shows only reading tools to an app that may only look', async () => {
    const { tools } = (await ask(false, 'tools/list', {})).result;
    expect(tools.length).toBeGreaterThan(20);
    expect(tools.every((tool: any) => tool.annotations.readOnlyHint)).toBe(true);
    const all = (await ask(true, 'tools/list', {})).result.tools;
    expect(all.filter((tool: any) => tool.annotations.readOnlyHint).length).toBe(tools.length);
    expect(new Set(all.map(({ name }: any) => name)).size).toBe(all.length);
    expect(all.filter((tool: any) => tool.annotations.destructiveHint).map((tool: any) => tool.name)).toEqual(expect.arrayContaining(['send_message', 'approve_campaign', 'move_orders']));
  });
  it('saves a campaign without starting it, and starts it only when it is approved', async () => {
    const made = await ask(true, 'tools/call', { name: 'create_campaign', arguments: { group: 'cart', percent: 10 } }, () => Response.json({ id: 7, rows: [] }));
    expect(made.calls.map(({ path, method, body }) => [method, path, body])).toEqual([['POST', '/campaigns', { group: 'cart', percent: 10, propose: true }], ['GET', '/campaigns/proposals/7', undefined]]);
    const approved = await ask(true, 'tools/call', { name: 'approve_campaign', arguments: { proposal_id: 7 } });
    expect(approved.calls).toEqual([{ path: '/campaigns/proposals/7', method: 'POST', body: { yes: true } }]);
  });
  it('gives every skill as a prompt, and names only tools that exist', async () => {
    const { prompts } = (await ask(true, 'prompts/list', {})).result;
    expect(prompts.map(({ name }: any) => name).sort()).toEqual(SKILLS.map(({ id }) => id).sort());
    const names = (await ask(true, 'tools/list', {})).result.tools.map((tool: any) => tool.name);
    const looking = (await ask(false, 'tools/list', {})).result.tools.map((tool: any) => tool.name);
    for (const { steps, changes } of SKILLS) {
      for (const [tool] of steps.join(' ').matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)) {
        if (tool !== 'needs_ops') expect(changes ? names : looking).toContain(tool);
      }
    }
  });
  it('shows customers and orders without names', async () => {
    const people = await ask(false, 'tools/call', { name: 'list_customers', arguments: {} }, () => Response.json({ total: 1, everyone: 1, groups: {}, rows: [{ id: 'x-1', name: 'Asha Rao', city: 'Pune', orders: 2, spent: 900, last: 0 }] }));
    expect(people.result.content[0].text).toContain('Pune');
    expect(people.result.content[0].text).not.toMatch(/Asha/);
    const order = await ask(false, 'tools/call', { name: 'get_order', arguments: { order_id: 'SH-1' } }, () => Response.json({ id: 'SH-1', at: 0, name: 'Asha Rao', customer: 'x-1', city: 'Pune', lines: [], history: [], notes: [{ name: 'Priya', text: 'Asha wants it late, 9876543210', at: 0 }] }));
    expect(order.result.content[0].text).not.toMatch(/Asha|x-1|9876543210/);
  });
  it('refuses a change from an app that may only look', async () => {
    const { calls, result, error } = await ask(false, 'tools/call', { name: 'change_product', arguments: { product_id: 'linen-shirt', price: 1 } });
    expect(calls).toEqual([]);
    expect(error ?? result.isError).toBeTruthy();
  });
  it('changes only what was asked', async () => {
    const { calls } = await ask(true, 'tools/call', { name: 'change_product', arguments: { product_id: 'linen-shirt', stock: 25 } }, () => Response.json([{ id: 'linen-shirt', stock: 25 }]));
    expect(calls[0]).toEqual({ path: '/products/linen-shirt', method: 'PUT', body: { stock: 25 } });
  });
  it('cannot be steered to another route by an id', async () => {
    const { calls } = await ask(true, 'tools/call', { name: 'send_reminder', arguments: { chat_id: '../../products/x?' } });
    expect(calls[0].path).toBe('/conversations/..%2F..%2Fproducts%2Fx%3F/remind');
  });
  it("passes on the shop's own error", async () => {
    const { result } = await ask(true, 'tools/call', { name: 'move_order', arguments: { order_id: 'SH-1', status: 'packed' } }, () => Response.json({ error: 'The order has moved on.' }, { status: 409 }));
    expect(result).toMatchObject({ isError: true, content: [{ text: 'The order has moved on.' }] });
  });
  it('keeps the other rules when one changes', async () => {
    const old = { tone: 'friendly', languages: ['hi'], allowPrepaid: false, allowCancel: true, calls: true };
    const { calls } = await ask(true, 'tools/call', { name: 'change_agent_rules', arguments: { brand: 'Shopi', may_accept_cancellation: false } }, (path) => Response.json(path === '/metrics' ? { brands: ['Shopi'] } : { Shopi: old }));
    expect(calls.at(-1)!.body).toEqual({ ...old, allowCancel: false });
  });
  it('writes down a courier payment and says which orders are missing', async () => {
    const { calls } = await ask(true, 'tools/call', { name: 'note_courier_payment', arguments: { day: '2026-12-24', amount: 4200 } });
    expect(calls).toEqual([{ path: '/cash/2026-12-24', method: 'POST', body: { amount: 4200 } }, { path: '/cash/2026-12-24', method: 'GET', body: undefined }]);
    const { calls: none } = await ask(true, 'tools/call', { name: 'note_courier_payment', arguments: { day: '../orders', amount: 1 } });
    expect(none).toEqual([]);
  });
  it('hides names, phone numbers and addresses', () => {
    const shown = JSON.stringify(showDelivery({
      event: { awb: 'A1', brand: 'Shopi', reason_code: 'ADDRESS_ISSUE', courier_remark: 'Called 9876543210', attempt_no: 1, cod_amount: 713, customer: { name: 'Asha Rao', phone: '9876543210' }, address: { line1: '12 Lake Road', city: 'Pune', pincode: '411001' }, items: [] },
      conversation: null, messages: [{ text: 'Namaste Asha Rao, aapka order' }, { text: 'Flat 402, Palm Residency, near City Mall, 411045. Call 9123456789' }], timeline: [],
    }));
    for (const secret of ['9876543210', '9123456789', 'Lake Road', '411001', '411045', 'Palm Residency', 'Asha', 'Rao']) expect(shown).not.toContain(secret);
    expect(shown).toContain('aapka order');
  });
});
