/** Understands what a shopper wants done with the cart or an order. Everything else is a product search. */

import type { Product } from '../../src/catalogue';

export type Command =
  | { do: 'show' | 'clear' | 'checkout' | 'orders' | 'offer' }
  | { do: 'add' | 'remove'; products: Product[] };

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map((word) => word.replace(/s$/, ''));
const ORDINALS = [/\b(first|1st|1)\b/, /\b(second|2nd|2)\b/, /\b(third|3rd|3)\b/, /\b(fourth|4th|4)\b/];

/** The products whose names fit the text best. Several come back when the text fits them equally. */
export function named(text: string, products: Product[]): Product[] {
  const said = new Set(words(text));
  const scores = products.map((product) => {
    const name = words(product.name);
    return { product, hits: name.filter((word) => said.has(word)).length, size: name.length };
  });
  const most = Math.max(0, ...scores.map(({ hits }) => hits));
  const best = scores.filter(({ hits }) => hits === most && most > 0);
  const whole = best.filter(({ hits, size }) => hits === size);
  return (whole.length ? whole : best).map(({ product }) => product);
}

/** `shown` are the products of the last answer, for "add the second one". */
export function readCommand(text: string, products: Product[], shown: Product[], cart: Product[]): Command | null {
  const said = text.toLowerCase();
  if (/\b(clear|empty)\b.*\b(cart|bag|everything)\b/.test(said)) return { do: 'clear' };
  const change = said.match(/^(?:please |can you |could you )?(add|put|remove|delete|take out)\b(.*)/);
  if (change) {
    const remove = !/add|put/.test(change[1]);
    const from = remove ? cart : products;
    const byName = named(change[2].replace(/\b(to|from|in|the|my|cart|bag)\b/g, ' '), from);
    const place = ORDINALS.findIndex((one) => one.test(change[2]));
    const pointed = remove ? cart : shown;
    const chosen = byName.length ? byName : place >= 0 && pointed[place] ? [pointed[place]] : /\b(it|this|that)\b/.test(change[2]) ? pointed.slice(0, 1) : [];
    return { do: remove ? 'remove' : 'add', products: chosen };
  }
  if (/\b(check ?out|place (my |the )?order)\b/.test(said)) return { do: 'checkout' };
  if (/\b(show|view|see|open|what).*\b(cart|bag)\b|^(my )?cart$/.test(said)) return { do: 'show' };
  if (/\b(where|track|status)\b.*\b(orders?|parcel|delivery|package)\b|^(show )?my orders?$/.test(said)) return { do: 'orders' };
  if (/\b(coupons?|promo|discount code|any offers?|any discounts?)\b/.test(said)) return { do: 'offer' };
  return null;
}
