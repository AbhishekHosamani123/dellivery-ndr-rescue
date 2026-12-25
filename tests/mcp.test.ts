import { describe, expect, it } from 'vitest';
import { mcpServer, showDelivery } from '../src/mcp.ts';
import { createMcpHandler } from '@modelcontextprotocol/server';

const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

/** Sends one MCP request and records which routes the tools call. */
async function ask(canChange: boolean, method: string, params: object, answer: (path: string) => Response = () => Response.json({ ok: true })) {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const call = (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method, body: init?.body && JSON.parse(init.body as string) });
    return answer(path);
  };
  const response = await createMcpHandler(() => mcpServer(call, canChange)).fetch(new Request('https://shop.test/mcp', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }));
  const text = await response.text();
  const { result, error } = JSON.parse(text.startsWith('{') ? text : text.match(/^data: (.+)$/m)![1]);
  return { result, error, calls };
}

describe('tools for AI apps', () => {
  it('shows only reading tools to an app that may only look', async () => {
    const { tools } = (await ask(false, 'tools/list', {})).result;
    expect(tools.length).toBe(12);
    expect(tools.every((tool: any) => tool.annotations.readOnlyHint)).toBe(true);
    const all = (await ask(true, 'tools/list', {})).result.tools;
    expect(all.length).toBe(25);
    expect(all.filter((tool: any) => tool.annotations.destructiveHint).map((tool: any) => tool.name)).toEqual(expect.arrayContaining(['send_message', 'start_campaign']));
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
    const old = { tone: 'friendly', languages: ['hi'], allowPrepaid: false, allowCancel: true };
    const { calls } = await ask(true, 'tools/call', { name: 'change_agent_rules', arguments: { brand: 'Shopi', may_accept_cancellation: false } }, (path) => Response.json(path === '/metrics' ? { brands: ['Shopi'] } : { Shopi: old }));
    expect(calls.at(-1)!.body).toEqual({ ...old, allowCancel: false });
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
