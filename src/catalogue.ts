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
  colour: string;
  about: string;
}

export const PRODUCTS: Product[] = [
  { id: 'linen-shirt', name: 'Linen Summer Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 599, was: 999, colour: '#7fb2e5', about: 'Light, breathable linen for hot days.' },
  { id: 'oxford-shirt', name: 'Classic Oxford Shirt', kind: 'shirt', group: 'clothing', gender: 'men', price: 799, was: 1299, colour: '#e9eef6', about: 'A button-down shirt that suits office and evenings.' },
  { id: 'check-shirt', name: 'Checked Casual Shirt', kind: 'shirt', group: 'clothing', gender: 'women', price: 549, was: 899, colour: '#e58f7f', about: 'Soft brushed cotton with a relaxed cut.' },
  { id: 'plain-tee', name: 'Everyday Cotton T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'men', price: 349, was: 599, colour: '#3f4a5f', about: 'Heavy cotton that keeps its shape.' },
  { id: 'crop-tee', name: 'Relaxed Fit T-Shirt', kind: 't-shirt', group: 'clothing', gender: 'women', price: 399, was: 699, colour: '#f1b6c8', about: 'A loose fit in soft jersey cotton.' },
  { id: 'slim-jeans', name: 'Slim Fit Jeans', kind: 'jeans', group: 'clothing', gender: 'men', price: 1199, was: 1999, colour: '#3d5f94', about: 'Stretch denim that moves with you.' },
  { id: 'wide-jeans', name: 'Wide Leg Jeans', kind: 'jeans', group: 'clothing', gender: 'women', price: 1299, was: 2199, colour: '#86a8d3', about: 'High waist with a wide, easy leg.' },
  { id: 'bomber', name: 'Light Bomber Jacket', kind: 'jacket', group: 'clothing', gender: 'men', price: 1899, was: 2999, colour: '#5d6b45', about: 'A thin layer for cool evenings.' },
  { id: 'wrap-dress', name: 'Floral Wrap Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 1099, was: 1899, colour: '#c4588a', about: 'A knee-length dress with a tie waist.' },
  { id: 'day-dress', name: 'Cotton Day Dress', kind: 'dress', group: 'clothing', gender: 'women', price: 899, was: 1499, colour: '#5fae9d', about: 'Easy cotton with side pockets.' },
  { id: 'run-shoe', name: 'Feather Running Shoes', kind: 'sneaker', group: 'footwear', gender: 'all', price: 1499, was: 2499, colour: '#e0463b', about: 'Light shoes with a cushioned sole.' },
  { id: 'court-shoe', name: 'White Court Sneakers', kind: 'sneaker', group: 'footwear', gender: 'all', price: 1299, was: 2199, colour: '#e6e9ef', about: 'A clean everyday sneaker.' },
  { id: 'derby', name: 'Leather Derby Shoes', kind: 'formal-shoe', group: 'footwear', gender: 'men', price: 1999, was: 3299, colour: '#6b4128', about: 'Polished leather for work and weddings.' },
  { id: 'tote', name: 'Canvas Tote Bag', kind: 'bag', group: 'accessories', gender: 'women', price: 499, was: 899, colour: '#d9a441', about: 'Strong canvas with an inside pocket.' },
  { id: 'backpack', name: 'City Backpack', kind: 'bag', group: 'accessories', gender: 'all', price: 1399, was: 2299, colour: '#39506e', about: 'Fits a 15-inch laptop and a day of things.' },
  { id: 'steel-watch', name: 'Steel Minimal Watch', kind: 'watch', group: 'accessories', gender: 'all', price: 1799, was: 2999, colour: '#59616e', about: 'A slim watch with a steel case.' },
];

export const productById = (id: string) => PRODUCTS.find((product) => product.id === id);

export interface CartLine { id: string; qty: number }

export const MAX_QTY = 5;
const COD_FEE = 15;
const FREE_SHIPPING_FROM = 999;
const SHIPPING = 99;

/** Adds up a cart. Unknown products are ignored. */
export function priceCart(lines: CartLine[]) {
  const items = lines.flatMap(({ id, qty }) => {
    const product = productById(id);
    return product && Number.isInteger(qty) && qty > 0 ? [{ product, qty: Math.min(qty, MAX_QTY) }] : [];
  });
  const subtotal = items.reduce((sum, { product, qty }) => sum + product.price * qty, 0);
  const shipping = !subtotal || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING;
  const codFee = subtotal ? COD_FEE : 0;
  return { items, subtotal, shipping, codFee, total: subtotal + shipping + codFee };
}

const KIND_WORDS: [Kind, RegExp][] = [
  ['t-shirt', /\b(t-? ?shirts?|tees?)\b/],
  ['shirt', /\bshirts?\b/],
  ['jeans', /\b(jeans?|pants?|denims?)\b/],
  ['jacket', /\b(jackets?|bombers?)\b/],
  ['dress', /\bdress(es)?\b/],
  ['formal-shoe', /\b(formal|leather|derby)\b/],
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
