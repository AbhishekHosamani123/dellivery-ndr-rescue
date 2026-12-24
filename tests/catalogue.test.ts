/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { priceCart, PRODUCTS, searchProducts } from '../src/catalogue.ts';

const stored = import.meta.glob('../web/public/photos/*.webp');
const ids = (text: string) => searchProducts(text).map((product) => product.id);

describe('shop search', () => {
  it('uses the kind, the gender and the price limit', () => expect(ids("men's shirts under ₹600")).toEqual(['linen-shirt']));
  it('does not read T-shirt as shirt', () => expect(ids('t-shirts')).toEqual(['blue-tee', 'green-tee', 'beige-tee', 'stripe-tee', 'red-tee']));
  it('does not read women as men', () => expect(ids("women's dresses")).toEqual(['polka-dress', 'floral-dress', 'boho-dress', 'green-dress', 'sequin-dress']));
  it('finds products by name', () => expect(ids('chambray')).toEqual(['chambray-shirt']));
  it('finds nothing for unrelated text', () => expect(ids('what is the weather')).toEqual([]));
});

describe('product photos', () => {
  it('exist for every product in both sizes', () => {
    const files = PRODUCTS.flatMap(({ id, photos }) => Array.from({ length: photos }, (_, view) => (view ? `${id}-${view + 1}` : id)))
      .flatMap((name) => [`${name}-400.webp`, `${name}-800.webp`]);
    expect(files.filter((file) => !(`../web/public/photos/${file}` in stored))).toEqual([]);
  });
});

describe('cart price', () => {
  it('adds shipping and the cash fee', () => expect(priceCart([{ id: 'blue-tee', qty: 1 }]).total).toBe(349 + 99 + 15));
  it('has free shipping from ₹999', () => expect(priceCart([{ id: 'run-shoe', qty: 1 }]).total).toBe(1499 + 15));
  it('ignores unknown products and bad amounts', () => expect(priceCart([{ id: 'x', qty: 1 }, { id: 'backpack', qty: -2 }]).total).toBe(0));
});
