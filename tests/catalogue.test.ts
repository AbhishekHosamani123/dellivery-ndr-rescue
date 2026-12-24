import { describe, expect, it } from 'vitest';
import { priceCart, searchProducts } from '../src/catalogue.ts';

const ids = (text: string) => searchProducts(text).map((product) => product.id);

describe('shop search', () => {
  it('uses the kind, the gender and the price limit', () => expect(ids("men's shirts under ₹600")).toEqual(['linen-shirt']));
  it('does not read T-shirt as shirt', () => expect(ids('t-shirts')).toEqual(['plain-tee', 'crop-tee']));
  it('does not read women as men', () => expect(ids("women's dresses")).toEqual(['day-dress', 'wrap-dress']));
  it('finds products by name', () => expect(ids('oxford')).toEqual(['oxford-shirt']));
  it('finds nothing for unrelated text', () => expect(ids('what is the weather')).toEqual([]));
});

describe('cart price', () => {
  it('adds shipping and the cash fee', () => expect(priceCart([{ id: 'plain-tee', qty: 1 }]).total).toBe(349 + 99 + 15));
  it('has free shipping from ₹999', () => expect(priceCart([{ id: 'run-shoe', qty: 1 }]).total).toBe(1499 + 15));
  it('ignores unknown products and bad amounts', () => expect(priceCart([{ id: 'x', qty: 1 }, { id: 'tote', qty: -2 }]).total).toBe(0));
});
