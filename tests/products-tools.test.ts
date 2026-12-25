import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { PRODUCTS } from '../src/catalogue.ts';
import { healthOf, usualOf, type Facts } from '../src/product-rules.ts';
import { toolsFor } from '../src/tools.ts';

const NOW = Date.UTC(2026, 11, 25);
const facts = PRODUCTS.map((product): Facts => ({
  product: { ...product, stock: 40, cost: Math.round(product.price * 0.6) },
  sold: 1, before: 20, quarter: 60, ended: 40, returned: 9, rating: 3.2, reviews: 5, complaint: null, viewers: 200, buyers: 3, fresh: false,
}));
const list = facts.map(({ product }) => ({ ...product, hidden: false, sold: 1, rating: 3.2, reviews: 5 }));
const review = { id: 1, product: 'linen-shirt', name: 'White Linen Shirt', stars: 2, text: 'Too small. Call me on 98765 43210 or asha@example.com', at: NOW, hidden: false, sample: false, answer: null };

/** What the shop's routes answer, and a list of what the tools asked them. */
function shop(texts: object[] = []) {
  const asked: { path: string; method: string; body?: any }[] = [];
  const answers: Record<string, unknown> = {
    '/products': list,
    '/product-health': { samples: true, rows: facts.map((one) => ({ id: one.product.id, name: one.product.name, kind: one.product.kind, stock: 40, ...healthOf(one, usualOf(facts)) })), missed: [{ id: 'backpack', name: 'Black City Backpack', hidden: false, viewers: 40, offers: 3, add: 12 }] },
    '/reviews': [review, ...Array.from({ length: 200 }, (_, index) => ({ ...review, id: index + 2, stars: 5, sample: true, text: 'Looks and feels great. '.repeat(3), answer: index % 2 ? 'Thank you.' : null }))],
    '/product-texts': { samples: true, list: texts },
    '/product-texts/linen-shirt': { name: 'Cool Linen Shirt', about: 'A cool linen shirt for warm days.' },
    '/together': { baskets: 90, samples: false, products: list, pairs: [{ a: 'linen-shirt', b: 'backpack', times: 5, lift: 2.345, shown: true, own: false }] },
  };
  const tools = toolsFor((path, init) => {
    asked.push({ path, method: init!.method!, body: init!.body && JSON.parse(init!.body as string) });
    return init!.method === 'POST' && path === '/products' ? Response.json({ id: 'own-1' }) : Response.json(answers[path] ?? { ok: true });
  });
  const use = async (name: string, input: object = {}) => {
    const tool = tools.find((one) => one.name === name)!;
    return (await tool.run(z.object(tool.shape).parse(input))) as any;
  };
  return { asked, use, tools };
}

describe('AI tools for products', () => {
  it.each([['list_products', {}], ['get_product_health', {}], ['get_product_health', { product_id: 'linen-shirt' }], ['list_reviews', {}], ['get_bought_together', {}]])('keeps the answer of %s short enough for a chat', async (name, input) => {
    expect(JSON.stringify(await shop().use(name, input)).length).toBeLessThan(8000);
  });
  it('finds products by name or kind, page by page', async () => {
    const { use } = shop();
    expect(await use('list_products')).toMatchObject({ total: 34, pages: 2, rows: { length: 30 } });
    expect((await use('list_products', { page: 2 })).rows).toHaveLength(4);
    expect((await use('list_products', { search: 'watch' })).rows.map(({ kind }: { kind: string }) => kind)).toEqual(['watch', 'watch', 'watch']);
  });
  it('adds a product off sale, and says where to add its photo', async () => {
    const { use, asked } = shop();
    const added = await use('add_product', { name: 'Jute Tote', kind: 'bag', price: 799, cost: 300, stock: 9, text: 'A roomy jute bag for the market.' });
    expect(asked).toEqual([{ path: '/products', method: 'POST', body: { name: 'Jute Tote', kind: 'bag', gender: 'all', price: 799, cost: 300, stock: 9, about: 'A roomy jute bag for the market.', photos: [] } }]);
    expect(added).toMatchObject({ id: 'own-1', on_sale: false, page: '/console#/products/own-1/edit' });
    expect(added.next).toContain('Add photos');
  });
  it('uses only a text that was suggested and checked before', async () => {
    const suggestion = { name: 'Cool Linen Shirt', about: 'A cool linen shirt for warm days.', tone: 'simple', language: 'en' };
    const { use, asked } = shop([{ id: 'linen-shirt', suggestion }, { id: 'backpack', suggestion: null }]);
    await use('use_product_text', { product_id: 'linen-shirt' });
    expect(asked).toContainEqual({ path: '/product-texts/linen-shirt', method: 'PUT', body: { name: suggestion.name, about: suggestion.about } });
    await expect(use('use_product_text', { product_id: 'backpack' })).rejects.toThrow('suggest_product_text');
    await use('use_product_text', { product_id: 'linen-shirt', undo: true });
    expect(asked).toContainEqual({ path: '/product-texts/linen-shirt/undo', method: 'POST', body: undefined });
  });
  it('shows reviews without contact details', async () => {
    const unhappy = await shop().use('list_reviews', { most_stars: 3, unanswered: true });
    expect(unhappy).toMatchObject({ total: 1, average_stars: 2 });
    expect(unhappy.rows[0].text).toContain('Too small');
    expect(JSON.stringify(unhappy)).not.toMatch(/98765|43210|asha@/);
  });
  it('warns before shoppers see a change', () => {
    const careful = shop().tools.filter(({ kind }) => kind === 'careful').map(({ name }) => name);
    expect(careful).toEqual(expect.arrayContaining(['change_product', 'use_product_text', 'answer_review', 'show_review', 'use_idea']));
  });
});
