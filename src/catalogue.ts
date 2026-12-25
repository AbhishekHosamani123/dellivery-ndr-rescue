/** The demo shop's products. Shared, so the server never trusts a price sent by the browser. */

import { fits, isWish, readNeeds, wordsOf, type Needs, type Sort } from './needs.ts';

export type Kind = 'shirt' | 't-shirt' | 'jeans' | 'jacket' | 'dress' | 'sneaker' | 'formal-shoe' | 'bag' | 'watch';

export interface Product {
  id: string;
  name: string;
  kind: Kind;
  group: 'clothing' | 'footwear' | 'accessories';
  gender: 'men' | 'women' | 'all';
  price: number;
  was: number;
  /** How many photos it has in web/public/photos. */
  photos: number;
  /** Set by the shop's database: how many are left, and whether the merchant has taken it off sale. */
  stock?: number;
  hidden?: boolean;
  about: string;
  /** Plain facts that the shop's assistant and the product page use. */
  colour?: string;
  material?: string;
  occasions?: string[];
}

export const PRODUCTS: Product[] = [
  { id: 'linen-shirt', name: 'White Linen Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 599, was: 999, photos: 2, about: 'Breathable linen with a band collar and short sleeves.', colour: 'White', material: 'Linen', occasions: ['everyday', 'summer', 'beach'] },
  { id: 'cotton-shirt', name: 'Olive Relaxed Cotton Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 749, was: 1299, photos: 1, about: 'A loose open-neck shirt for warm days.', colour: 'Olive green', material: 'Cotton', occasions: ['everyday', 'summer', 'beach'] },
  { id: 'chambray-shirt', name: 'Blue Chambray Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 899, was: 1499, photos: 1, about: 'A light denim-look shirt that works tucked in or open.', colour: 'Light blue', material: 'Chambray', occasions: ['everyday', 'office', 'date'] },
  { id: 'maroon-shirt', name: 'Maroon Textured Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 1099, was: 1799, photos: 2, about: 'Textured weave with wooden buttons.', colour: 'Maroon', occasions: ['party', 'festive', 'wedding', 'date'] },
  { id: 'blue-tee', name: 'Washed Blue T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'all', price: 349, was: 699, photos: 1, about: 'Soft cotton with a round neck.', colour: 'Blue', material: 'Cotton', occasions: ['everyday', 'college', 'summer'] },
  { id: 'green-tee', name: 'Leaf Green T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'all', price: 349, was: 699, photos: 1, about: 'Soft cotton with a round neck.', colour: 'Green', material: 'Cotton', occasions: ['everyday', 'college', 'summer'] },
  { id: 'beige-tee', name: 'Sand Everyday T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'men', price: 399, was: 799, photos: 1, about: 'A plain tee in a warm sand shade.', colour: 'Sand beige', occasions: ['everyday', 'college', 'summer'] },
  { id: 'stripe-tee', name: 'Black and White Striped Tee', kind: 't-shirt', group: 'clothing', gender: 'women', price: 449, was: 899, photos: 1, about: 'Bold stripes in stretchy cotton.', colour: 'Black and white', material: 'Stretch cotton', occasions: ['everyday', 'college', 'summer'] },
  { id: 'red-tee', name: 'Red Ringer Tee', kind: 't-shirt', group: 'clothing', gender: 'women', price: 499, was: 899, photos: 1, about: 'Contrast collar and cuffs with a small chest pocket.', colour: 'Red', occasions: ['everyday', 'college', 'summer'] },
  { id: 'slim-jeans', name: 'Slim Indigo Jeans', kind: 'jeans', group: 'clothing', gender: 'men', price: 1199, was: 1999, photos: 1, about: 'Slim fit in deep indigo with some stretch.', colour: 'Indigo blue', material: 'Stretch denim', occasions: ['everyday', 'college', 'date'] },
  { id: 'dark-jeans', name: 'Dark Straight Jeans', kind: 'jeans', group: 'clothing', gender: 'men', price: 1299, was: 2199, photos: 1, about: 'A straight leg in dark blue denim.', colour: 'Dark blue', material: 'Denim', occasions: ['everyday', 'date', 'travel'] },
  { id: 'denim-shorts', name: 'Frayed Denim Shorts', kind: 'jeans', group: 'clothing', gender: 'women', price: 799, was: 1399, photos: 1, about: 'High-waist shorts with a frayed hem.', colour: 'Blue', material: 'Denim', occasions: ['summer', 'beach', 'everyday'] },
  { id: 'wind-jacket', name: 'Blue Windbreaker', kind: 'jacket', group: 'clothing', gender: 'men', price: 1499, was: 2499, photos: 2, about: 'A light two-tone jacket with a hood and a chest zip.', colour: 'Blue and navy', occasions: ['travel', 'sport', 'winter', 'everyday'] },
  { id: 'leather-jacket', name: 'Black Biker Jacket', kind: 'jacket', group: 'clothing', gender: 'women', price: 2999, was: 4999, photos: 2, about: 'A cropped biker jacket with quilted shoulders.', colour: 'Black', material: 'Leather look', occasions: ['winter', 'party', 'date'] },
  { id: 'denim-jacket', name: 'Classic Denim Jacket', kind: 'jacket', group: 'clothing', gender: 'women', price: 1699, was: 2799, photos: 2, about: 'A relaxed blue denim jacket with chest pockets.', colour: 'Blue', material: 'Denim', occasions: ['winter', 'everyday', 'travel', 'college'] },
  { id: 'polka-dress', name: 'White Polka Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 999, was: 1699, photos: 1, about: 'A strappy summer dress with small dots.', colour: 'White with small dots', occasions: ['summer', 'beach', 'date'] },
  { id: 'floral-dress', name: 'Floral Summer Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 1099, was: 1899, photos: 1, about: 'A gathered dress in a small floral print.', colour: 'Blue and pink floral', occasions: ['summer', 'beach', 'everyday'] },
  { id: 'boho-dress', name: 'Boho Print Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 1399, was: 2299, photos: 1, about: 'Printed cotton with lace at the sleeves and hem.', colour: 'White and blue', material: 'Printed cotton with lace', occasions: ['summer', 'beach', 'travel'] },
  { id: 'green-dress', name: 'Emerald Maxi Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 2199, was: 3499, photos: 2, about: 'A floor-length dress that moves as you walk.', colour: 'Emerald green', occasions: ['wedding', 'party', 'festive', 'date'] },
  { id: 'sequin-dress', name: 'Black Sequin Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 2499, was: 3999, photos: 1, about: 'A party dress covered in sequins.', colour: 'Black', material: 'Sequins', occasions: ['party', 'wedding'] },
  { id: 'run-shoe', name: 'Black Running Shoes', kind: 'sneaker', group: 'footwear', gender: 'all', price: 1499, was: 2499, photos: 2, about: 'Light knit running shoes with a soft white sole.', colour: 'Black', material: 'Knit', occasions: ['sport', 'everyday', 'travel'] },
  { id: 'chunky-shoe', name: 'Monochrome Chunky Sneakers', kind: 'sneaker', group: 'footwear', gender: 'women', price: 1899, was: 2999, photos: 1, about: 'Black and white sneakers with a thick sole.', colour: 'Black and white', occasions: ['everyday', 'college'] },
  { id: 'navy-shoe', name: 'Navy Canvas Sneakers', kind: 'sneaker', group: 'footwear', gender: 'men', price: 1299, was: 1999, photos: 2, about: 'Navy canvas with tan laces and trim.', colour: 'Navy blue', material: 'Canvas', occasions: ['everyday', 'college', 'travel', 'summer'] },
  { id: 'loafers', name: 'Leather Penny Loafers', kind: 'formal-shoe', group: 'footwear', gender: 'women', price: 1599, was: 2599, photos: 1, about: 'Slip-on loafers for work or weekends. Sold as one pair.', material: 'Leather', occasions: ['office', 'everyday'] },
  { id: 'dress-boots', name: 'Black Formal Boots', kind: 'formal-shoe', group: 'footwear', gender: 'men', price: 2499, was: 3999, photos: 1, about: 'Polished black boots for formal days.', colour: 'Black', material: 'Leather look', occasions: ['office', 'wedding', 'party'] },
  { id: 'brown-boots', name: 'Brown Lace-Up Boots', kind: 'formal-shoe', group: 'footwear', gender: 'men', price: 2299, was: 3799, photos: 1, about: 'Sturdy brown boots that look good with denim.', colour: 'Brown', material: 'Leather look', occasions: ['everyday', 'winter', 'travel'] },
  { id: 'backpack', name: 'Black City Backpack', kind: 'bag', group: 'accessories', gender: 'all', price: 1399, was: 2299, photos: 2, about: 'Fits a laptop and a day of things.', colour: 'Black', material: 'Leather look', occasions: ['office', 'college', 'travel'] },
  { id: 'tan-bag', name: 'Tan Shoulder Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1199, was: 1999, photos: 1, about: 'A slim everyday bag with a long strap.', colour: 'Tan brown', material: 'Leather look', occasions: ['everyday', 'office'] },
  { id: 'red-bag', name: 'Red Chain Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1299, was: 2199, photos: 1, about: 'A small bag with a gold chain and clasp.', colour: 'Red', material: 'Leather look', occasions: ['party', 'wedding', 'date'] },
  { id: 'pink-bag', name: 'Blush Mini Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 899, was: 1499, photos: 1, about: 'A small bag with a tassel, just right for essentials.', colour: 'Blush pink', material: 'Suede look', occasions: ['party', 'date', 'gift'] },
  { id: 'black-tote', name: 'Black Carry-All Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1799, was: 2999, photos: 1, about: 'A roomy bag with handles and a shoulder strap.', colour: 'Black', material: 'Leather look', occasions: ['office', 'travel', 'everyday'] },
  { id: 'bamboo-watch', name: 'Bamboo Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1499, was: 2499, photos: 1, about: 'A bamboo case on a tan strap.', colour: 'Light wood with a tan strap', material: 'Bamboo', occasions: ['everyday', 'gift'] },
  { id: 'white-watch', name: 'White Dial Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1799, was: 2999, photos: 1, about: 'A slim watch with a clean white dial.', colour: 'White dial, black strap', occasions: ['office', 'gift', 'everyday'] },
  { id: 'black-watch', name: 'Black Marble Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1899, was: 3199, photos: 1, about: 'A marble-pattern dial on a black strap.', colour: 'Black', occasions: ['office', 'party', 'gift'] },
];

/** Products the merchant added, and names or texts they changed. The server and the browser put them here after loading them. */
const changed = new Map<string, Product>();
export function setProducts(list: Product[]): void {
  changed.clear();
  for (const product of list) changed.set(product.id, product);
}
export const productById = (id: string) => changed.get(id) ?? PRODUCTS.find((product) => product.id === id);
/** Every product, also the ones the merchant added. */
export const allProducts = () => [...PRODUCTS.map(({ id }) => productById(id)!), ...[...changed.values()].filter(({ id }) => !PRODUCTS.some((product) => product.id === id))];

/** `size` is one of sizesOf(product), and is missing for products without sizes. */
export interface CartLine { id: string; qty: number; size?: string }

const LETTER_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const SIZES: Partial<Record<Kind, string[]>> = {
  shirt: LETTER_SIZES, 't-shirt': LETTER_SIZES, jacket: LETTER_SIZES, dress: LETTER_SIZES,
  jeans: ['28', '30', '32', '34', '36'], sneaker: ['6', '7', '8', '9', '10', '11'], 'formal-shoe': ['6', '7', '8', '9', '10', '11'],
};
export const percentOff = ({ price, was }: Pick<Product, 'price' | 'was'>) => Math.max(0, Math.round((1 - price / was) * 100));
export const sizesOf = ({ kind }: Pick<Product, 'kind'>): string[] => SIZES[kind] ?? [];

/** How to choose a size. This is a general guide, not measured on these products, and whoever shows it must say so. */
export interface SizeGuide {
  measure: 'chest' | 'waist' | 'foot';
  unit: 'inches' | 'cm';
  /** The largest body measure for each size. */
  sizes: { size: string; upTo: number }[];
}
const CHEST = { men: [36, 38, 40, 42, 44], women: [34, 36, 38, 40, 42] };
const FOOT = [24.2, 25, 25.9, 26.7, 27.6, 28.4];
export function sizeGuide(product: Pick<Product, 'kind' | 'gender' | 'group'>): SizeGuide | null {
  const sizes = sizesOf(product);
  if (!sizes.length) return null;
  if (product.kind === 'jeans') return { measure: 'waist', unit: 'inches', sizes: sizes.map((size) => ({ size, upTo: Number(size) })) };
  const most = product.group === 'footwear' ? FOOT : CHEST[product.gender === 'women' ? 'women' : 'men'];
  return { measure: product.group === 'footwear' ? 'foot' : 'chest', unit: product.group === 'footwear' ? 'cm' : 'inches', sizes: sizes.map((size, i) => ({ size, upTo: most[i] })) };
}
/** The smallest size that is large enough, or undefined when even the largest is too small. */
export const sizeFor = (guide: SizeGuide, measure: number) => guide.sizes.find(({ upTo }) => measure <= upTo)?.size;

export const MAX_QTY = 5;
const COD_FEE = 15;
export const FREE_SHIPPING_FROM = 999;
const SHIPPING = 99;

/** Adds up a cart. Unknown products are ignored. The fee is for handling cash, so an order that is `paid` has none. */
export function priceCart(lines: CartLine[], products: Product[] = allProducts(), discountFor: (items: { product: Product; qty: number }[]) => number = () => 0, paid = false) {
  const items = lines.flatMap(({ id, qty, size }) => {
    const product = products.find((one) => one.id === id);
    if (!product || !Number.isInteger(qty) || qty < 1) return [];
    return [{ product, qty: Math.min(qty, MAX_QTY), size: size && sizesOf(product).includes(size) ? size : undefined }];
  });
  const subtotal = items.reduce((sum, { product, qty }) => sum + product.price * qty, 0);
  const shipping = !subtotal || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING;
  const codFee = subtotal && !paid ? COD_FEE : 0;
  const discount = discountFor(items);
  return { items, subtotal, discount, shipping, codFee, total: subtotal - discount + shipping + codFee };
}

/** Every shirt has these words, so they do not make one a better match than another. */
export const COMMON = ['shirt', 'tee', 'jean', 'dress', 'jacket', 'shoe', 'sneaker', 'bag', 'watch'];
const discount = ({ price, was }: Product) => 1 - price / was;

/** The products that fit the needs, the best match first. `ratings` holds average stars by product id. */
export function findProducts<P extends Product>(products: P[], needs: Needs, ratings = new Map<string, number>()): P[] {
  const matches = ({ name }: Product) => wordsOf(name).filter((word) => !COMMON.includes(word) && needs.words?.includes(word)).length;
  const suits = ({ occasions }: Product) => needs.occasions?.filter((one) => occasions?.includes(one)).length ?? 0;
  const order: Record<Sort, (a: P, b: P) => number> = {
    cheap: () => 0,
    dear: (a, b) => b.price - a.price,
    new: (a, b) => products.indexOf(b) - products.indexOf(a),
    rated: (a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0),
    off: (a, b) => discount(b) - discount(a),
  };
  const first = needs.sort ? order[needs.sort] : (a: P, b: P) => matches(b) - matches(a) || suits(b) - suits(a);
  return products.filter((product) => !product.hidden && (isWish(needs) ? fits(product, needs) && (!needs.occasions || suits(product)) : matches(product)))
    .sort((a, b) => first(a, b) || a.price - b.price);
}

/** Finds products for a sentence like "men's shirts under ₹600, not black". */
export function searchProducts(sentence: string): Product[] {
  const typed = sentence.toLowerCase().trim();
  const needs = readNeeds(sentence);
  const found = findProducts(allProducts(), needs);
  return found.length || isWish(needs) || typed.length < 3 ? found : allProducts().filter(({ name }) => name.toLowerCase().includes(typed)); // Half a word, such as "chamb".
}
