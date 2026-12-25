/** The demo shop's products. Shared, so the server never trusts a price sent by the browser. */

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
  { id: 'linen-shirt', name: 'White Linen Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 599, was: 999, photos: 2, about: 'Breathable linen with a band collar and short sleeves.' },
  { id: 'cotton-shirt', name: 'Olive Relaxed Cotton Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 749, was: 1299, photos: 1, about: 'A loose open-neck shirt for warm days.' },
  { id: 'chambray-shirt', name: 'Blue Chambray Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 899, was: 1499, photos: 1, about: 'A light denim-look shirt that works tucked in or open.' },
  { id: 'maroon-shirt', name: 'Maroon Textured Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 1099, was: 1799, photos: 2, about: 'Textured weave with wooden buttons.' },
  { id: 'blue-tee', name: 'Washed Blue T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'all', price: 349, was: 699, photos: 1, about: 'Soft cotton with a round neck.' },
  { id: 'green-tee', name: 'Leaf Green T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'all', price: 349, was: 699, photos: 1, about: 'Soft cotton with a round neck.' },
  { id: 'beige-tee', name: 'Sand Everyday T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'men', price: 399, was: 799, photos: 1, about: 'A plain tee in a warm sand shade.' },
  { id: 'stripe-tee', name: 'Black and White Striped Tee', kind: 't-shirt', group: 'clothing', gender: 'women', price: 449, was: 899, photos: 1, about: 'Bold stripes in stretchy cotton.' },
  { id: 'red-tee', name: 'Red Ringer Tee', kind: 't-shirt', group: 'clothing', gender: 'women', price: 499, was: 899, photos: 1, about: 'Contrast collar and cuffs with a small chest pocket.' },
  { id: 'slim-jeans', name: 'Slim Indigo Jeans', kind: 'jeans', group: 'clothing', gender: 'men', price: 1199, was: 1999, photos: 1, about: 'Slim fit in deep indigo with some stretch.' },
  { id: 'dark-jeans', name: 'Dark Straight Jeans', kind: 'jeans', group: 'clothing', gender: 'men', price: 1299, was: 2199, photos: 1, about: 'A straight leg in dark blue denim.' },
  { id: 'denim-shorts', name: 'Frayed Denim Shorts', kind: 'jeans', group: 'clothing', gender: 'women', price: 799, was: 1399, photos: 1, about: 'High-waist shorts with a frayed hem.' },
  { id: 'wind-jacket', name: 'Blue Windbreaker', kind: 'jacket', group: 'clothing', gender: 'men', price: 1499, was: 2499, photos: 2, about: 'A light two-tone jacket with a hood and a chest zip.' },
  { id: 'leather-jacket', name: 'Black Biker Jacket', kind: 'jacket', group: 'clothing', gender: 'women', price: 2999, was: 4999, photos: 2, about: 'A cropped biker jacket with quilted shoulders.' },
  { id: 'denim-jacket', name: 'Classic Denim Jacket', kind: 'jacket', group: 'clothing', gender: 'women', price: 1699, was: 2799, photos: 2, about: 'A relaxed blue denim jacket with chest pockets.' },
  { id: 'polka-dress', name: 'White Polka Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 999, was: 1699, photos: 1, about: 'A strappy summer dress with small dots.' },
  { id: 'floral-dress', name: 'Floral Summer Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 1099, was: 1899, photos: 1, about: 'A gathered dress in a small floral print.' },
  { id: 'boho-dress', name: 'Boho Print Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 1399, was: 2299, photos: 1, about: 'Printed cotton with lace at the sleeves and hem.' },
  { id: 'green-dress', name: 'Emerald Maxi Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 2199, was: 3499, photos: 2, about: 'A floor-length dress that moves as you walk.' },
  { id: 'sequin-dress', name: 'Black Sequin Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 2499, was: 3999, photos: 1, about: 'A party dress covered in sequins.' },
  { id: 'run-shoe', name: 'Black Running Shoes', kind: 'sneaker', group: 'footwear', gender: 'all', price: 1499, was: 2499, photos: 2, about: 'Light knit running shoes with a soft white sole.' },
  { id: 'chunky-shoe', name: 'Monochrome Chunky Sneakers', kind: 'sneaker', group: 'footwear', gender: 'women', price: 1899, was: 2999, photos: 1, about: 'Black and white sneakers with a thick sole.' },
  { id: 'navy-shoe', name: 'Navy Canvas Sneakers', kind: 'sneaker', group: 'footwear', gender: 'men', price: 1299, was: 1999, photos: 2, about: 'Navy canvas with tan laces and trim.' },
  { id: 'loafers', name: 'Leather Penny Loafers', kind: 'formal-shoe', group: 'footwear', gender: 'women', price: 1599, was: 2599, photos: 1, about: 'Slip-on loafers for work or weekends. Sold as one pair.' },
  { id: 'dress-boots', name: 'Black Formal Boots', kind: 'formal-shoe', group: 'footwear', gender: 'men', price: 2499, was: 3999, photos: 1, about: 'Polished black boots for formal days.' },
  { id: 'brown-boots', name: 'Brown Lace-Up Boots', kind: 'formal-shoe', group: 'footwear', gender: 'men', price: 2299, was: 3799, photos: 1, about: 'Sturdy brown boots that look good with denim.' },
  { id: 'backpack', name: 'Black City Backpack', kind: 'bag', group: 'accessories', gender: 'all', price: 1399, was: 2299, photos: 2, about: 'Fits a laptop and a day of things.' },
  { id: 'tan-bag', name: 'Tan Shoulder Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1199, was: 1999, photos: 1, about: 'A slim everyday bag with a long strap.' },
  { id: 'red-bag', name: 'Red Chain Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1299, was: 2199, photos: 1, about: 'A small bag with a gold chain and clasp.' },
  { id: 'pink-bag', name: 'Blush Mini Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 899, was: 1499, photos: 1, about: 'A small bag with a tassel, just right for essentials.' },
  { id: 'black-tote', name: 'Black Carry-All Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 1799, was: 2999, photos: 1, about: 'A roomy bag with handles and a shoulder strap.' },
  { id: 'bamboo-watch', name: 'Bamboo Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1499, was: 2499, photos: 1, about: 'A bamboo case on a tan strap.' },
  { id: 'white-watch', name: 'White Dial Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1799, was: 2999, photos: 1, about: 'A slim watch with a clean white dial.' },
  { id: 'black-watch', name: 'Black Marble Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1899, was: 3199, photos: 1, about: 'A marble-pattern dial on a black strap.' },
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
export const sizesOf = ({ kind }: Pick<Product, 'kind'>): string[] => SIZES[kind] ?? [];

export const MAX_QTY = 5;
const COD_FEE = 15;
const FREE_SHIPPING_FROM = 999;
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

const KIND_WORDS: [Kind, RegExp][] = [
  ['t-shirt', /\b(t-? ?shirts?|tees?)\b/],
  ['shirt', /\bshirts?\b/],
  ['jeans', /\b(jeans?|pants?|shorts)\b/],
  ['jacket', /\b(jackets?|windbreakers?)\b/],
  ['dress', /\bdress(es)?\b/],
  ['formal-shoe', /\b(formal|loafers?|boots?)\b/],
  ['sneaker', /\b(sneakers?|running|sports?|trainers?)\b/],
  ['bag', /\b(bags?|backpacks?|totes?)\b/],
  ['watch', /\bwatch(es)?\b/],
];

/** Finds products for a sentence like "men's shirts under ₹600". */
export function searchProducts(sentence: string): Product[] {
  let text = sentence.toLowerCase();
  const kinds: Kind[] = [];
  for (const [kind, words] of KIND_WORDS) {
    if (!words.test(text)) continue;
    kinds.push(kind);
    text = text.replace(new RegExp(words, 'g'), ' '); // So "t-shirt" is not read as "shirt" too.
  }
  const women = /\b(women|woman|ladies|girls?|female)/.test(text);
  const men = !women && /\b(men|man|gents|boys?|male)/.test(text);
  const limit = Number(text.match(/(?:under|below|less than|within|upto|up to|max)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/)?.[1]?.replaceAll(',', '')) || Infinity;
  const footwear = /\b(shoes?|footwear)\b/.test(text) && !kinds.length;
  const known = kinds.length || women || men || limit < Infinity || footwear;
  const typed = sentence.toLowerCase().trim();
  return PRODUCTS.filter((product) => {
    if (!known) return typed.length > 1 && product.name.toLowerCase().includes(typed);
    return (!kinds.length || kinds.includes(product.kind)) && (!footwear || product.group === 'footwear')
      && (!women || product.gender !== 'men') && (!men || product.gender !== 'women') && product.price <= limit;
  }).sort((a, b) => a.price - b.price);
}
