/** Tools for products, stock, prices, texts and reviews. */

import { z } from 'zod';
import { maskPersonalData } from '../address.ts';
import { PRODUCTS, type Kind } from '../catalogue.ts';
import { MOST } from '../product-input.ts';
import type { State } from '../product-rules.ts';
import { at, date, PAGE, type Row, type Toolbox } from './kit.ts';

/** Rows in one answer. More would not fit into a chat. */
const ROWS = 30;
const KINDS = [...new Set(PRODUCTS.map(({ kind }) => kind))] as [Kind, ...Kind[]];
const STATES: Record<State, string> = { good: 'healthy', work: 'needs work', risk: 'at risk' };

const showProduct = ({ id, name, kind, price, was, cost, stock, sold, hidden, rating, reviews }: Row) => ({
  id, name, kind, price, old_price: was > price ? was : undefined, cost, stock, sold_in_30_days: sold, on_sale: !hidden, rating: rating && Number(rating.toFixed(1)), reviews,
});
const showHealth = ({ id, name, stock, score, state, step }: Row) => ({
  id, name, stock, score, state: STATES[state as State], next_step: step && { do: step.label, why: step.why, could_bring: step.gain, estimate: step.gain ? step.how : undefined },
});

export function productTools({ tool, send }: Toolbox): void {
  const productId = z.string().describe('id from list_products');
  const reviewId = z.number().int().describe('id from list_reviews');
  const find = async (id: string): Promise<Row> => {
    const product = (await send('/products')).find((one: Row) => one.id === id);
    if (!product) throw new Error('No such product. Take the id from list_products.');
    return product;
  };

  tool('look', 'list_products', 'List products', 'Products with their id, price, stock, rating and pieces sold in 30 days. Shoppers see only those that are on sale.',
    { search: z.string().max(60).optional().describe('Part of a name, or a kind such as "bag"'), page: PAGE },
    async ({ search = '', page = 1 }) => {
      const words = search.trim().toLowerCase();
      const found = (await send('/products')).filter(({ name, kind }: Row) => `${name} ${kind}`.toLowerCase().includes(words));
      return { total: found.length, page, pages: Math.ceil(found.length / ROWS), rows: found.slice((page - 1) * ROWS, page * ROWS).map(showProduct) };
    });

  tool('change', 'add_product', 'Add a product', 'Adds a new product. It stays off sale until the merchant gives it a photo in the dashboard.',
    {
      name: z.string().max(MOST.name), kind: z.enum(KINDS), for: z.enum(['all', 'men', 'women']).optional().describe('The default is all'),
      price: z.number().int().min(1).describe('In rupees'), old_price: z.number().int().optional().describe('Only when it cost more before'), cost: z.number().int().min(0).describe('What one piece costs the merchant, in rupees'), stock: z.number().int().min(0).describe('Pieces in stock'),
      text: z.string().max(MOST.about).describe('What it is, how it feels and what it goes with. Only facts from the merchant'), colour: z.string().max(MOST.colour).optional(), material: z.string().max(MOST.material).optional(),
    },
    async ({ for: gender = 'all', old_price: was, text: about, ...product }) => {
      const { id } = await send('/products', 'POST', { ...product, gender, was, about, photos: [] });
      return { id, on_sale: false, next: `Shoppers cannot see it yet, because it has no photo. In the dashboard open Products, then “${product.name}”, then “Change details” and “Add photos”. After that press “Put on sale”.`, page: `/console#/products/${id}/edit` };
    });

  tool('careful', 'change_product', 'Change a product', 'Changes the price, your cost, the stock, or whether a product is on sale. The shop shows it at once.',
    { product_id: productId, price: z.number().int().optional().describe('New price in rupees'), cost: z.number().int().optional().describe('What one piece costs the merchant, in rupees'), stock: z.number().int().optional().describe('New number of pieces in stock'), on_sale: z.boolean().optional() },
    async ({ product_id, price, cost, stock, on_sale }) => {
      if ([price, cost, stock, on_sale].every((one) => one === undefined)) throw new Error('Say what to change: price, cost, stock or on_sale.');
      await send(`/products/${at(product_id)}`, 'PUT', { price, cost, stock, hidden: on_sale === undefined ? undefined : !on_sale });
      return showProduct(await find(product_id));
    });

  tool('look', 'get_product_health', 'Product health', 'Which products need work: a score from 0 to 100, the next step, and what it could bring in rupees. The most valuable step comes first. With a product_id it explains every part of that score.',
    { product_id: productId.optional(), state: z.enum(['good', 'work', 'risk']).optional().describe('good: healthy. work: needs work. risk: at risk') },
    async ({ product_id, state }) => {
      const { samples, rows, missed } = await send('/product-health');
      if (product_id) {
        const row = rows.find(({ id }: Row) => id === product_id);
        if (!row) throw new Error('This product is off sale or does not exist, so it has no score.');
        return { ...showHealth(row), parts: row.parts, includes_sample_orders: samples };
      }
      const count = (wanted: State) => rows.filter((row: Row) => row.state === wanted).length;
      return {
        healthy: count('good'), need_work: count('work'), at_risk: count('risk'), includes_sample_orders: samples,
        products: rows.filter((row: Row) => !state || row.state === state).slice(0, 15).map(showHealth),
        wanted_but_not_on_sale: missed.slice(0, 10).map(({ id, name, hidden, viewers, offers }: Row) => ({ id, name, why: hidden ? 'off sale' : 'sold out', visitors_in_30_days: viewers, people_with_an_offer: offers })),
      };
    });

  tool('change', 'suggest_product_text', 'Suggest a product text', 'Writes a better name and text from the facts and reviews of a product, and keeps them as a suggestion. The shop still shows the old text.',
    { product_id: productId, tone: z.enum(['simple', 'friendly', 'premium']).optional().describe('The default is simple'), language: z.enum(['en', 'hinglish', 'hi']).optional().describe('The default is English') },
    async ({ product_id, tone = 'simple', language = 'en' }) => {
      const now = await find(product_id);
      const { name, about } = await send(`/product-texts/${at(product_id)}`, 'POST', { tone, language });
      return { in_the_shop_now: { name: now.name, text: now.about }, suggestion: { name, text: about } };
    });

  tool('careful', 'use_product_text', 'Use a product text', 'Puts the waiting suggestion of a product into the shop. Shoppers see it at once. With undo it brings back the text from before.',
    { product_id: productId, undo: z.boolean().optional().describe('true brings back the text from before') },
    async ({ product_id, undo }) => {
      const path = `/product-texts/${at(product_id)}`;
      const { suggestion } = undo ? { suggestion: null } : ((await send('/product-texts')).list.find(({ id }: Row) => id === product_id) ?? {});
      if (undo) await send(`${path}/undo`, 'POST');
      else if (suggestion) await send(path, 'PUT', { name: suggestion.name, about: suggestion.about });
      else throw new Error('No new text waits for this product. Call suggest_product_text first.');
      const { name, about } = await find(product_id);
      return { in_the_shop_now: { name, text: about } };
    });

  tool('look', 'list_ideas', 'Ideas for stock and prices', 'What to restock and what to make cheaper, with what each idea could bring, and what earlier ideas brought.', {},
    async () => {
      const { samples, ideas, done } = await send('/ideas');
      return {
        includes_sample_orders: samples,
        ideas: ideas.slice(0, 12).map(({ kind, product, name, now, then, why, gain }: Row) => ({ kind, product_id: product, name, now, then, why, could_bring: gain })),
        done: done.slice(0, 12).map(({ id, at: time, kind, name, was, became, undone, outcome }: Row) => ({ id, at: date(time), kind, name, was, became, undone, sold_per_day_before: outcome.before, sold_per_day_after: outcome.after })),
      };
    });

  tool('careful', 'use_idea', 'Use an idea', 'Makes the stock or price change of one idea from list_ideas. The shop shows it at once, and it can be undone.', { kind: z.enum(['stock', 'price']), product_id: z.string() }, ({ kind, product_id }) => send('/ideas', 'POST', { kind, product: product_id }));

  tool('change', 'undo_idea', 'Undo an idea', 'Takes back a change that was made with use_idea.', { change_id: z.number().int().describe('id from "done" in list_ideas') }, ({ change_id }) => send(`/ideas/${change_id}/undo`, 'POST'));

  tool('look', 'list_reviews', 'List reviews', 'What shoppers wrote about products and what the merchant answered, newest first. Reviews with "sample": true are made up.',
    { product_id: productId.optional(), most_stars: z.number().int().min(1).max(5).optional().describe('3 leaves out the happy shoppers'), unanswered: z.boolean().optional(), page: PAGE },
    async ({ product_id, most_stars = 5, unanswered, page = 1 }) => {
      const found: Row[] = (await send('/reviews')).filter((one: Row) => (!product_id || one.product === product_id) && one.stars <= most_stars && !(unanswered && (one.answer || one.hidden)));
      return {
        total: found.length, average_stars: found.length ? Number((found.reduce((sum, { stars }) => sum + stars, 0) / found.length).toFixed(1)) : null, page, pages: Math.ceil(found.length / ROWS),
        rows: found.slice((page - 1) * ROWS, page * ROWS).map(({ id, product, name, stars, text, at: time, hidden, sample, answer }) => ({
          id, product_id: product, name, stars, text: maskPersonalData(text ?? ''), at: date(time), visible: !hidden, sample, answer: answer ? maskPersonalData(answer) : undefined,
        })),
      };
    });

  tool('careful', 'answer_review', 'Answer a review', 'Writes the merchant’s answer below a review in the shop. Shoppers see it at once.',
    { review_id: reviewId, text: z.string().max(400).describe('Short and polite, without names, phone numbers or promises. An empty text takes the answer away') },
    async ({ review_id, text }) => {
      await send(`/reviews/${review_id}/answer`, 'POST', { text });
      return { answer: text.trim() || null };
    });

  tool('careful', 'show_review', 'Hide or show a review', 'Decides whether shoppers see a review.', { review_id: reviewId, visible: z.boolean() }, ({ review_id, visible }) => send(`/reviews/${review_id}`, 'POST', { hidden: !visible }));

  tool('look', 'get_bought_together', 'Bought together', 'Pairs of products that end up in one order more often than by chance, and whether the shop shows them together.', {},
    async () => {
      const { baskets, samples, products, pairs } = await send('/together');
      const name = (id: string) => products.find((one: Row) => one.id === id)?.name ?? id;
      return {
        orders_with_two_products_or_more: baskets, includes_sample_orders: samples,
        pairs: pairs.slice(0, ROWS).map(({ a, b, times, lift, shown, own }: Row) => ({ first: name(a), second: name(b), orders: times, times_as_often_as_by_chance: Number(lift.toFixed(1)), shown_in_the_shop: shown, made_by_the_merchant: own })),
      };
    });
}
