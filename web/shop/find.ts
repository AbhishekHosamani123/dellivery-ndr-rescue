/** Rules for finding products: filters, sorting, suggestions and picks. Nothing here touches the page, so every rule can be tested. */

import { searchProducts, sizesOf, type Kind, type Product } from '../../src/catalogue';
import { kindName, KINDS, percentOff, rupees } from './names';

/** A product with what the server adds: its stars, and its place among the best sellers (1 sells most). */
export type Shown = Product & { rating?: number; reviews?: number; rank?: number };

/** The first word that fits a family decides how the colour is shown. A product can have several. */
const COLOURS: [string, string, RegExp][] = [
  ['Black', '#111827', /black|charcoal|monochrome/], ['White', '#ffffff', /white|ivory|monochrome/], ['Grey', '#9ca3af', /gr[ea]y|silver/],
  ['Blue', '#2563eb', /blue|navy|indigo|denim|chambray|teal/], ['Green', '#15803d', /green|olive|emerald|mint/], ['Red', '#c81e1e', /\bred\b|maroon|burgundy/],
  ['Pink', '#f4a6b7', /pink|blush|rose/], ['Brown', '#8b5a2b', /brown|\btan\b|bamboo|cognac/], ['Beige', '#e3d0b1', /beige|sand|cream|khaki/],
  ['Yellow', '#eab308', /yellow|mustard|\bgold/], ['Orange', '#ea7317', /orange|rust/], ['Purple', '#7c3aed', /purple|violet|lilac|lavender/],
  ['Many colours', 'conic-gradient(#c81e1e, #eab308, #15803d, #2563eb, #c81e1e)', /multi|many|floral|print|assorted/],
];
export const swatch = (colour: string) => COLOURS.find(([name]) => name === colour)![1];
/** Reads the colour the catalogue gives, or else the product's name. */
export const coloursOf = ({ colour, name }: Pick<Product, 'colour' | 'name'>) => COLOURS.filter(([, , words]) => words.test((colour ?? name).toLowerCase())).map(([family]) => family);

const by = (value: (product: Shown) => number) => (a: Shown, b: Shown) => value(a) - value(b);
export const SORTS = {
  picks: ['Our picks', () => 0],
  best: ['Best sellers', by(({ rank = Infinity }) => rank)],
  low: ['Price: low to high', by(({ price }) => price)],
  high: ['Price: high to low', by(({ price }) => -price)],
  off: ['Biggest discount', by((product) => -percentOff(product))],
  stars: ['Best rated', by(({ rating = 0 }) => -rating)],
} satisfies Record<string, [string, (a: Shown, b: Shown) => number]>;
export type Sort = keyof typeof SORTS;

/** Several kinds, sizes or colours mean "one of these". 0 and an empty text mean "any". */
export interface Filter { kinds: string[]; gender: string; sizes: string[]; colours: string[]; min: number; max: number; stars: number; off: number; stock: boolean; sort: Sort }
export const NO_FILTER: Filter = { kinds: [], gender: '', sizes: [], colours: [], min: 0, max: 0, stars: 0, off: 0, stock: false, sort: 'picks' };

/** Filters are kept in the address, so the back button, a reload and a shared link show the same list. */
export function toQuery(filter: Filter): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (String(value) !== String(NO_FILTER[key as keyof Filter])) query.set(key, String(value));
  return query.toString();
}
export function fromQuery(text: string): Filter {
  const query = new URLSearchParams(text);
  const list = (key: string) => (query.get(key) ?? '').split(',').filter(Boolean);
  const number = (key: string) => Math.max(0, Number(query.get(key)) || 0);
  const sort = query.get('sort') ?? '';
  return {
    kinds: list('kinds').filter((kind) => KINDS.some((one) => one.kind === kind)), gender: /^(wo)?men$/.exec(query.get('gender') ?? '')?.[0] ?? '',
    sizes: list('sizes'), colours: list('colours').filter((colour) => COLOURS.some(([name]) => name === colour)),
    min: number('min'), max: number('max'), stars: number('stars'), off: number('off'), stock: query.get('stock') === 'true', sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : 'picks',
  };
}

const oneOf = (wanted: string[], has: string[]) => !wanted.length || has.some((one) => wanted.includes(one));
export const matches = (product: Shown, { kinds, gender, sizes, colours, min, max, stars, off, stock }: Filter) =>
  oneOf(kinds, [product.kind]) && oneOf(sizes, sizesOf(product)) && oneOf(colours, coloursOf(product))
  && (!gender || product.gender === gender || product.gender === 'all')
  && product.price >= min && product.price <= (max || Infinity)
  && (product.rating ?? 0) >= stars && percentOff(product) >= off && (!stock || product.stock !== 0);

/** What is sold out never stands before something that can be bought. */
export const soldOutLast = (products: Shown[]) => [...products].sort(by(({ stock }) => (stock === 0 ? 1 : 0)));
export const filtered = (products: Shown[], filter: Filter) => soldOutLast(products.filter((product) => matches(product, filter)).sort(SORTS[filter.sort][1]));
/** The first ten. Empty while the shop has sold nothing. */
export const bestSellers = (products: Shown[]) => filtered(products, { ...NO_FILTER, sort: 'best' }).filter(({ rank }) => rank).slice(0, 10);
/** How many products a choice would leave, with the other filters as they are. */
export const countWith = (products: Shown[], filter: Filter, choice: Partial<Filter>) => products.filter((product) => matches(product, { ...filter, ...choice })).length;

export const priceName = (min: number, max: number) => (!min ? `Under ${rupees(max + 1)}` : !max ? `${rupees(min)} and more` : `${rupees(min)} to ${rupees(max)}`);
/** One chip for each filter in use. Pressing it applies `without`. */
export function chipsOf(filter: Filter): { label: string; without: Partial<Filter> }[] {
  const { kinds, gender, sizes, colours, min, max, stars, off, stock } = filter;
  const each = (key: 'kinds' | 'sizes' | 'colours', name: (value: string) => string) => filter[key].map((value) => ({ label: name(value), without: { [key]: filter[key].filter((one) => one !== value) } }));
  return [
    ...each('kinds', kindName),
    ...(gender ? [{ label: gender === 'men' ? 'For men' : 'For women', without: { gender: '' } }] : []),
    ...each('sizes', (size) => `Size ${size}`),
    ...each('colours', (colour) => colour),
    ...(min || max ? [{ label: priceName(min, max), without: { min: 0, max: 0 } }] : []),
    ...(stars ? [{ label: `${stars} stars and more`, without: { stars: 0 } }] : []),
    ...(off ? [{ label: off > 1 ? `${off}% off or more` : 'On sale', without: { off: 0 } }] : []),
    ...(stock ? [{ label: 'In stock', without: { stock: false } }] : []),
  ];
}

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** True while someone is still typing: each typed word starts a word of the text. */
function begins(typed: string, text: string): boolean {
  const all = words(text);
  return words(typed).every((word) => all.some((one) => one.startsWith(word)));
}
export const suggestKinds = (typed: string) => KINDS.filter((one) => begins(typed, `${one.label} ${one.words}`));
/** Products with the typed words in their name come first, then others of a kind that fits. */
export const suggest = (typed: string, products: Shown[]) =>
  soldOutLast(products.filter((product) => begins(typed, `${product.name} ${KINDS.find(({ kind }) => kind === product.kind)!.words}`))
    .sort((a, b) => Number(begins(typed, b.name)) - Number(begins(typed, a.name)) || SORTS.best[1](a, b)));

/** Reads a whole wish first, such as "men's shirts under ₹600". If that finds nothing, the start of a word is enough. */
export function find(text: string, products: Shown[]): Shown[] {
  const wish = searchProducts(text).flatMap(({ id }) => products.find((product) => product.id === id) ?? []);
  return wish.length || !words(text).length ? soldOutLast(wish) : suggest(text, products);
}

const alike = (a: Shown, b: Shown) =>
  (a.kind === b.kind ? 4 : 0) + (a.gender === b.gender ? 2 : 0) + (a.group === b.group ? 1 : 0) + (coloursOf(a).some((colour) => coloursOf(b).includes(colour)) ? 1 : 0);
/** Products like the ones a shopper opened. What they opened last (it comes first) counts most. */
export function picksFor(viewed: string[], products: Shown[], count: number): Shown[] {
  const seen = viewed.flatMap((id) => products.find((product) => product.id === id) ?? []);
  if (!seen.length) return [];
  const score = (product: Shown) => seen.reduce((sum, one, index) => sum + alike(product, one) / (index + 1), 0);
  return products.filter(({ id, stock }) => !viewed.includes(id) && stock !== 0).map((product) => ({ product, points: score(product) }))
    .sort((a, b) => b.points - a.points || SORTS.best[1](a.product, b.product)).slice(0, count).map(({ product }) => product);
}

/** Where each kind is worn. Two products go together when they are worn in different places. */
const WORN: Record<Kind, string> = { shirt: 'top', 't-shirt': 'top', dress: 'top and legs', jeans: 'legs', jacket: 'over', sneaker: 'feet', 'formal-shoe': 'feet', bag: 'hand', watch: 'wrist' };
/** A whole look around one product, for a shop that has no sales to learn from yet. */
export function lookWith(product: Shown, products: Shown[], count: number): Shown[] {
  const shared = (one: Shown) => (product.occasions ?? []).filter((occasion) => one.occasions?.includes(occasion)).length;
  const others = products.filter(({ kind, gender, stock }) => stock !== 0 && !WORN[kind].includes(WORN[product.kind]) && !WORN[product.kind].includes(WORN[kind]) && (gender === product.gender || gender === 'all' || product.gender === 'all'))
    .sort((a, b) => shared(b) - shared(a) || SORTS.best[1](a, b));
  return others.filter((one, index) => others.findIndex(({ kind }) => WORN[kind] === WORN[one.kind]) === index).slice(0, count);
}
