import { describe, expect, it } from 'vitest';
import type { ChatDetail, ChatRow } from '../src/chats.ts';
import { toolsFor } from '../src/tools.ts';

const chat = { id: 'c1', nth: 3, name: 'Asha Rao', phone: '+91 98000 00001', person: true, out: false, unread: 1 };
const said = 'Hi, Asha here. Call 9800000001 or mail asha@example.com';
const row: ChatRow = { ...chat, last: { at: 0, by: 'customer', text: said } };
const detail = (count: number): ChatDetail => ({ ...chat, lines: Array.from({ length: count }, (_, id) => ({ id, at: id * 1000, by: id % 2 ? 'ai' : 'customer', text: `${id}: ${said} ${'x'.repeat(300)}`, ...(id % 2 && { tick: 'read' as const }) })) });

/** Runs one tool on made-up answers of the shop, and records the calls. */
async function run(name: string, input: object, contacts = false, lines = 4) {
  const calls: [string, string | undefined, unknown][] = [];
  const answers: Record<string, unknown> = {
    '/whatsapp': { state: 'connected', phone: '919000000001', subscribers: 4, out: 1, day: { sent: 9, arrived: 8, read: 6, offers: 5, limit: 100 }, messages: [{ text: said }] },
    '/inbox/c1': detail(lines),
    '/inbox/c1/customer': { who: 'browser-1', orders: [{ id: 'SH-1', at: 0, status: 'packed', total: 999, items: 'Linen Shirt' }] },
  };
  const tool = toolsFor((path, init) => {
    calls.push([path, init?.method, init?.body && JSON.parse(init.body as string)]);
    return Response.json(answers[path] ?? { linked: true, counts: { all: 60, unread: 1, person: 1, waiting: 1 }, chats: Array.from({ length: 60 }, () => row) });
  }, contacts).find((one) => one.name === name)!;
  const result = await tool.run(input);
  return { tool, calls, result: result as any, text: JSON.stringify(result) };
}

describe('the AI tools for WhatsApp', () => {
  it('tell the state without the whole number', async () => {
    const { result, text } = await run('get_whatsapp_status', {});
    expect(result).toMatchObject({ linked: true, number_ends_with: '0001', customers_joined: 4, last_24_hours: { sent: 9, offers: 5, offers_limit: 100 } });
    expect(text).not.toMatch(/9190000|Asha/);
  });
  it('hide who it is, unless the merchant allowed contact details', async () => {
    for (const [name, input] of [['list_chats', {}], ['read_chat', { chat_id: 'c1' }]] as const) {
      const hidden = await run(name, input);
      expect(hidden.text).toContain('Customer 3');
      expect(hidden.text).not.toMatch(/Asha|98000|example\.com|browser-1/i);
      const open = await run(name, input, true);
      expect(open.text).toContain('Asha Rao');
      expect(open.text).toContain('+91 98000 00001');
    }
  });
  it('keep every answer short, with the newest messages', async () => {
    const list = await run('list_chats', { show: 'person', search: 'a&b' });
    expect(list.calls[0][0]).toBe('/inbox?view=person&q=a%26b');
    expect(list.text.length).toBeLessThan(8000);
    const { result, text } = await run('read_chat', { chat_id: 'c1' }, true, 200);
    expect(text.length).toBeLessThan(8000);
    expect(result.messages.at(-1)).toMatchObject({ from: 'AI', state: 'read', text: expect.stringContaining('199: ') });
    expect(result.left_out + result.messages.length).toBe(200);
  });
  it('send an answer only to the chat that was meant, and ask first', async () => {
    const { tool, calls } = await run('answer_chat', { chat_id: '../campaigns', text: 'Yes, it is in stock.' });
    expect(tool.kind).toBe('careful');
    expect(calls).toEqual([['/inbox/..%2Fcampaigns/messages', 'POST', { text: 'Yes, it is in stock.' }]]);
  });
});
