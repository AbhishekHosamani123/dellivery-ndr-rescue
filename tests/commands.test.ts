import { describe, expect, it } from 'vitest';
import { PRODUCTS, productById } from '../src/catalogue.ts';
import { readCommand } from '../web/shop/commands.ts';

const linen = productById('linen-shirt')!;
const tee = productById('blue-tee')!;
const read = (text: string, shown = [linen, tee], cart = [tee]) => {
  const command = readCommand(text, PRODUCTS, shown, cart);
  return command && ('products' in command ? [command.do, ...command.products.map(({ id }) => id)] : [command.do]);
};

describe('shop assistant commands', () => {
  it.each([
    ['add the white linen shirt to my cart', ['add', 'linen-shirt']],
    ['Please add the second one', ['add', 'blue-tee']],
    ['add it to cart', ['add', 'linen-shirt']],
    ['remove the blue t-shirt', ['remove', 'blue-tee']],
    ['add a spaceship', ['add']],
    ['clear my cart', ['clear']],
    ["what's in my cart?", ['show']],
    ['checkout', ['checkout']],
    ['where is my order', ['orders']],
    ['any coupons?', ['offer']],
  ])('%s', (text, wanted) => { expect(read(text)).toEqual(wanted); });

  it.each(["men's shirts under ₹600", 'something for a beach trip', 'bags under 1000', 'jeans to put on for work', 'a watch for my dad'])('leaves the search alone: %s', (text) => {
    expect(read(text)).toBeNull();
  });
});
