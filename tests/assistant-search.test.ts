import { describe, expect, test } from 'vitest';
import { findProducts, PRODUCTS, searchProducts, sizeFor, sizeGuide, sizesOf } from '../src/catalogue.ts';
import { describeNeeds, readNeeds, remember, type Needs } from '../src/needs.ts';

const ids = (text: string) => searchProducts(text).map(({ id }) => id);
const needs = (text: string) => { const { words, ...rest } = readNeeds(text); return rest; };

describe('facts about the products', () => {
  test('every product says what it is good for', () => {
    for (const { id, occasions } of PRODUCTS) expect(occasions?.length, id).toBeGreaterThan(0);
  });
  test('nothing is stated that the shop does not know', () => {
    expect(PRODUCTS.filter(({ colour }) => !colour).map(({ id }) => id)).toEqual(['loafers']); // Its photo shows three colours.
    expect(PRODUCTS.find(({ id }) => id === 'leather-jacket')!.material).toBe('Leather look');
    expect(PRODUCTS.find(({ id }) => id === 'red-tee')!.material).toBeUndefined();
  });
});

describe('finding products', () => {
  test.each([
    ['find me a shirt under 800', ['linen-shirt', 'cotton-shirt']],
    ['something for a wedding under 3000', ['maroon-shirt', 'red-bag', 'green-dress', 'sequin-dress', 'dress-boots']],
    ['shoes for my husband between 1000 and 2000', ['navy-shoe', 'run-shoe']],
    ['running shoes', ['run-shoe', 'navy-shoe', 'chunky-shoe']],
    ['black shoes, not boots', ['run-shoe', 'chunky-shoe']],
    ['a dress, not black', ['polka-dress', 'floral-dress', 'boho-dress', 'green-dress']],
    ['a gift for my wife under 1000', ['pink-bag']],
    ['jeans', ['slim-jeans', 'dark-jeans']],
    ['shorts', ['denim-shorts']],
    ['shirts, not t-shirts', ['linen-shirt', 'cotton-shirt', 'chambray-shirt', 'maroon-shirt']],
    ['laptop bag for office', ['backpack']],
    ['cheapest watch', ['bamboo-watch', 'white-watch', 'black-watch']],
    ['most expensive watch', ['black-watch', 'white-watch', 'bamboo-watch']],
    ['latest watches', ['black-watch', 'white-watch', 'bamboo-watch']],
    ['cotton shirts', ['cotton-shirt']],
    ['red dress', []],
    ['shirts and shoes under 1k', ['linen-shirt', 'cotton-shirt', 'chambray-shirt']],
    ['chamb', ['chambray-shirt']],
  ])('%s', (text, expected) => expect(ids(text)).toEqual(expected));

  test.each([
    ['kuch sasta shirt dikhao 600 tak', ['linen-shirt']],
    ['shaadi ke liye dress 2500 ke andar', ['green-dress', 'sequin-dress']],
    ['kaala bag chahiye', ['backpack', 'black-tote']],
    ['1000 se 1500 ke beech joote', ['navy-shoe', 'run-shoe']],
    ['800 रुपये से कम की शर्ट', ['linen-shirt', 'cotton-shirt']],
    ['काला बैग नहीं चाहिए', ['pink-bag', 'tan-bag', 'red-bag']],
    ['800 ரூபாய்க்குள் சட்டை', ['linen-shirt', 'cotton-shirt']],
    ['கருப்பு ஷூ காட்டு', ['run-shoe', 'chunky-shoe', 'dress-boots']],
  ])('%s', (text, expected) => expect(ids(text)).toEqual(expected));

  test('hidden products are never found', () => {
    const products = PRODUCTS.map((product) => (product.id === 'linen-shirt' ? { ...product, hidden: true } : product));
    expect(findProducts(products, readNeeds('linen shirt'))).toEqual([]);
  });
  test('"best rated" uses the shop\'s own reviews', () => {
    expect(findProducts(PRODUCTS, readNeeds('best rated shirts'), new Map([['maroon-shirt', 5], ['cotton-shirt', 4]])).map(({ id }) => id))
      .toEqual(['maroon-shirt', 'cotton-shirt', 'linen-shirt', 'chambray-shirt']);
  });
});

describe('reading prices', () => {
  test.each<[string, Pick<Needs, 'min' | 'max'>]>([
    ['under ₹1,500', { max: 1500 }],
    ['budget is 2k', { max: 2000 }],
    ['not more than 900 rupees', { max: 900 }],
    ['above 1000', { min: 1000 }],
    ['1000+', { min: 1000 }],
    ['1-2k', { min: 1000, max: 2000 }],
    ['500 to 1k', { min: 500, max: 1000 }],
    ['around 1000', { min: 700, max: 1250 }],
    ['₹700', { max: 700 }],
    ['any budget', { max: Infinity }],
  ])('%s', (text, expected) => expect(needs(text)).toEqual(expected));
  test.each(['size 40', 'my chest is 40 inches', 'delivered within 2 days', 'size 8 to 9', 'deliver to 400001'])('%s is not a price', (text) => expect(needs(text)).toEqual({}));
});

describe('remembering', () => {
  const after = (...texts: string[]) => texts.map(readNeeds).reduce(remember, {});
  test('a new colour keeps the kind and the price', () => {
    expect(after('shirts under 1000 for men', 'in blue')).toMatchObject({ kinds: ['shirt'], max: 1000, gender: 'men', colours: ['blue'] });
  });
  test('another kind drops the price and the colour, but not the person and the occasion', () => {
    const { kinds, max, colours, gender, occasions } = after('blue shirts under 1000 for my husband for a wedding', 'and shoes to go with it?', 'show watches');
    expect({ kinds, max, colours, gender, occasions }).toEqual({ kinds: ['watch'], gender: 'men', occasions: ['wedding'] });
  });
  test('"any colour" and "any price" take a wish back', () => {
    expect(after('black bags under 1000', 'any colour, any price')).toMatchObject({ kinds: ['bag'], colours: [], max: Infinity });
  });
  test('something refused can be asked for again later', () => {
    expect(after('bags, not black', 'ok, show the black bags').without).toBeUndefined();
  });
});

test('needs in plain words are read back as the same needs', () => {
  for (const text of ['blue shirts for men under 900', 'a dress for a wedding or a party, not black', 'cheapest boots', 'leather bags from 1000 to 2000', 'shoes for women for a date', 'latest shorts', 'best rated watches above 1000']) {
    expect(needs(describeNeeds(readNeeds(text))), text).toEqual(needs(text));
  }
});

describe('size guide', () => {
  const guide = (id: string) => sizeGuide(PRODUCTS.find((product) => product.id === id)!)!;
  test('has a size for every product with sizes', () => {
    for (const product of PRODUCTS) expect(sizeGuide(product)?.sizes.map(({ size }) => size) ?? [], product.id).toEqual(sizesOf(product));
  });
  test('gives the smallest size that is large enough', () => {
    expect(sizeFor(guide('linen-shirt'), 40)).toBe('L');
    expect(sizeFor(guide('polka-dress'), 34.5)).toBe('M');
    expect(sizeFor(guide('slim-jeans'), 31)).toBe('32');
    expect(sizeFor(guide('run-shoe'), 26)).toBe('9');
    expect(sizeFor(guide('linen-shirt'), 48)).toBeUndefined();
  });
});
