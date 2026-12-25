import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { answer, describeTool, readReply, shorten, strangeNumbers, type Question } from '../src/ask.ts';
import type { Tool } from '../src/tools.ts';

const profit: Tool = { kind: 'look', name: 'get_profit', title: 'Profit and returns', about: 'Sales and profit. More words.', shape: { days: z.union([z.literal(7), z.literal(30)]).optional() }, run: async () => ({ sales: 48250, profit: 12100 }) };
const contacts: Tool = { kind: 'look', name: 'list_contacts', title: 'Contact details', about: 'Contacts.', shape: {}, run: async () => [{ name: 'Asha Rao', phone: '919876543210' }], table: (rows) => ({ title: 'Contacts', columns: ['Name', 'Phone'], rows: rows.map((one: any) => [one.name, one.phone]) }) };
const price: Tool = { kind: 'change', name: 'change_product', title: 'Change a product', about: 'Changes the price.', shape: { product_id: z.string(), price: z.number().int().optional() }, run: async () => { throw new Error('must not run'); } };

/** Plays a model that gives these replies one after the other. */
async function talk(replies: object[], question: Partial<Question> = {}) {
  const asked: string[] = [];
  const steps: string[] = [];
  const result = await answer(
    { text: 'How is my profit?', said: [], page: 'money', tools: [profit, contacts, price], pages: { money: 'Profit', '': 'Overview' }, today: 'Friday 25 December 2026', ...question },
    async (_system, user) => { asked.push(user); return JSON.stringify(replies[asked.length - 1] ?? replies.at(-1)); },
    (title) => steps.push(title),
  );
  return { ...result, asked, steps };
}

describe('the chat in the dashboard', () => {
  it('describes a tool in one short line', () => {
    expect(describeTool(profit)).toBe('get_profit(days?: 7|30): Sales and profit');
    expect(describeTool(price)).toBe('change_product*(product_id: string, price?: number): Changes the price.');
  });
  it('says which month was the last one', async () => {
    const done = [{ text: 'Fine.' }];
    expect((await talk(done, { text: 'How were my sales last month?' })).asked[0]).toContain('"Last month" is November 2026.');
    expect((await talk(done, { today: 'Friday 1 January 2027' })).asked[0]).toContain('"Last month" is December 2026.');
  });
  it('answers in the language of the question', async () => {
    const done = [{ text: 'Fine.' }];
    expect((await talk(done, { text: 'What should I do first today?' })).asked[0]).toContain('table in English');
    expect((await talk(done, { text: 'Aaj sabse pehle kya karna chahiye?' })).asked[0]).toContain('table in Hinglish');
  });
  it('reads the data first and then answers', async () => {
    const { text, asked, steps, pages } = await talk([{ calls: [{ tool: 'get_profit', input: { days: 30 } }] }, { text: 'You kept ₹12,100 from sales of ₹48,250.', pages: ['money', 'nowhere'] }]);
    expect(steps).toEqual(['Profit and returns']);
    expect(asked[1]).toContain('"profit":12100');
    expect(text).toBe('You kept ₹12,100 from sales of ₹48,250.');
    expect(pages).toEqual(['money']);
  });
  it('sends an invented figure back, and drops the sentence when it comes again', async () => {
    const invented = { text: 'You kept ₹12,100. Next month you will earn ₹77,777.' };
    const { text, asked } = await talk([{ calls: [{ tool: 'get_profit' }] }, invented]);
    expect(asked[2]).toContain('not in the data: 77777');
    expect(text).toBe('You kept ₹12,100.');
  });
  it('turns a change into a card and never runs it', async () => {
    const { actions, text } = await talk([{ calls: [{ tool: 'change_product*', input: { product_id: 'linen-shirt', price: 899 } }], text: 'I have set the price to ₹899.' }], { text: 'Make the linen shirt ₹899' });
    expect(text).toBe('Shall I do this? Please check the details first.');
    expect(actions).toMatchObject([{ tool: 'change_product', careful: false, input: { product_id: 'linen-shirt', price: 899 } }]);
  });
  it('shows contact details to the merchant, but not to the model', async () => {
    const { asked, tables } = await talk([{ calls: [{ tool: 'list_contacts' }] }, { text: 'Here are your contacts.' }]);
    expect(tables[0].rows).toEqual([['Asha Rao', '919876543210']]);
    expect(asked.join()).not.toMatch(/Asha|9876543210/);
  });
  it('asks again after a wrong input or broken JSON, and gives up politely', async () => {
    const { asked } = await talk([{ calls: [{ tool: 'get_profit', input: { days: 8 } }] }, { text: 'Fine.' }]);
    expect(asked[1]).toContain('The input for get_profit was not right');
    expect((await talk([{}])).text).toMatch(/could not work this out/);
  });
  it('ignores tools that do not exist', async () => {
    expect((await talk([{ calls: [{ tool: 'delete_everything' }], text: 'I cannot do that.' }])).text).toBe('I cannot do that.');
  });
});

describe('figures', () => {
  const data = '{"sales":48250,"before":40000,"rate":0.125,"text":"3 orders"}';
  it.each(['₹48,250', 'about ₹48,000', '₹48.3k', '₹0.48 lakh', '21% more', '₹8,250 more than before', '5 orders'])('accepts "%s"', (text) => expect(strangeNumbers(text, data)).toEqual([]));
  it.each([['₹49,250', 49250], ['₹1.2 lakh', 120000], ['93.7% more', 93.7]])('notices "%s"', (text, value) => expect(strangeNumbers(text, data)).toEqual([value]));
});

it('shortens long lists and says so', () => {
  const text = shorten({ rows: Array.from({ length: 500 }, (_, id) => ({ id, name: 'Linen shirt', empty: null })) }, 1000);
  expect(text.length).toBeLessThanOrEqual(1000);
  expect(text).toMatch(/and 4\d\d more/);
  expect(text).not.toContain('empty');
});

it('reads replies with extra text around them, and refuses empty ones', () => {
  expect(readReply('Sure! {"text":"Hi **you**"} ')!.text).toBe('Hi you');
  expect(readReply('{"text":""}')).toBeNull();
  expect(readReply('no')).toBeNull();
  expect(readReply('{"text":"x","table":{"columns":["A","B"],"rows":[["a",1],["b"],["c",3]]}}')!.table!.rows).toEqual([['a', 1], ['c', 3]]);
});
