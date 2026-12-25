/** Tools for products, stock, prices and reviews. */

import { z } from 'zod';
import { maskPersonalData } from '../address.ts';
import { at, type Row, type Toolbox } from './kit.ts';

export function productTools({ tool, send }: Toolbox): void {
  tool('look', 'list_products', 'List products', 'Every product with its id, price, stock and pieces sold in 30 days. A hidden product is not on sale.', {}, () => send('/products'));

  tool('change', 'change_product', 'Change a product', 'Changes the price, your cost, the stock, or whether a product is on sale. The shop shows it at once.',
    { product_id: z.string().describe('id from list_products'), price: z.number().int().optional().describe('New price in rupees'), cost: z.number().int().optional().describe('What one piece costs the merchant, in rupees'), stock: z.number().int().optional().describe('New number of pieces in stock'), on_sale: z.boolean().optional() },
    async ({ product_id, price, cost, stock, on_sale }) => {
      if ([price, cost, stock, on_sale].every((one) => one === undefined)) throw new Error('Say what to change: price, cost, stock or on_sale.');
      await send(`/products/${at(product_id)}`, 'PUT', { price, cost, stock, hidden: on_sale === undefined ? undefined : !on_sale });
      return (await send('/products')).find((product: Row) => product.id === product_id);
    });

  tool('look', 'list_ideas', 'Ideas for stock and prices', 'What to restock and what to make cheaper, and the changes made so far.', {}, () => send('/ideas'));

  tool('change', 'use_idea', 'Use an idea', 'Makes the stock or price change of one idea from list_ideas. It can be undone.', { kind: z.enum(['stock', 'price']), product_id: z.string() }, ({ kind, product_id }) => send('/ideas', 'POST', { kind, product: product_id }));

  tool('change', 'undo_idea', 'Undo an idea', 'Takes back a change that was made with use_idea.', { change_id: z.number().int().describe('id from "done" in list_ideas') }, ({ change_id }) => send(`/ideas/${change_id}/undo`, 'POST'));

  tool('look', 'list_reviews', 'List reviews', 'What shoppers wrote about products, newest first.', {}, async () => (await send('/reviews')).map(({ text, ...one }: Row) => ({ ...one, text: maskPersonalData(String(text ?? ''), '') })));

  tool('change', 'show_review', 'Hide or show a review', 'Decides whether shoppers see a review.', { review_id: z.number().int(), visible: z.boolean() }, ({ review_id, visible }) => send(`/reviews/${review_id}`, 'POST', { hidden: !visible }));
}
