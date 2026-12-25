/** Names and small rules that several pages of the shop share. */

import type { Kind, Product } from '../../src/catalogue';
import type { OrderStatus } from '../../src/orders';

export const REPO = 'https://github.com/AbhishekHosamani123/dellivery-ndr-rescue';
export const NAV = [['Home', ''], ["Men's", 'men'], ["Women's", 'women'], ['Clothing', 'clothing'], ['Footwear', 'footwear'], ['Accessories', 'accessories']];

/** `cover` is the product whose photo stands for the kind. `words` are what people also type when they look for it. */
export const KINDS: { kind: Kind; label: string; group: Product['group']; cover: string; words: string }[] = [
  { kind: 'shirt', label: 'Shirts', group: 'clothing', cover: 'linen-shirt', words: 'shirt' },
  { kind: 't-shirt', label: 'T-Shirts', group: 'clothing', cover: 'stripe-tee', words: 'tshirt tee top' },
  { kind: 'jeans', label: 'Denim', group: 'clothing', cover: 'slim-jeans', words: 'jeans pants trousers shorts' },
  { kind: 'jacket', label: 'Jackets', group: 'clothing', cover: 'denim-jacket', words: 'coat windbreaker' },
  { kind: 'dress', label: 'Dresses', group: 'clothing', cover: 'floral-dress', words: 'gown frock' },
  { kind: 'sneaker', label: 'Sneakers', group: 'footwear', cover: 'chunky-shoe', words: 'shoes trainers running sports footwear' },
  { kind: 'formal-shoe', label: 'Loafers & Boots', group: 'footwear', cover: 'loafers', words: 'shoes formal footwear' },
  { kind: 'bag', label: 'Bags', group: 'accessories', cover: 'tan-bag', words: 'backpack handbag tote purse' },
  { kind: 'watch', label: 'Watches', group: 'accessories', cover: 'bamboo-watch', words: 'watch' },
];
export const GROUPS = ['clothing', 'footwear', 'accessories'];
export const kindName = (kind: string) => KINDS.find((one) => one.kind === kind)?.label ?? kind;

/** The same limit as in priceCart(). A test compares the two. */
export const FREE_FROM = 999;
export const LANGUAGES = [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்']];

export const STEP: Record<OrderStatus, string> = {
  new: 'Order placed', packed: 'Packed', shipped: 'Out for delivery', delivered: 'Delivered',
  failed: 'Delivery attempt failed', returned: 'Returned to the shop', cancelled: 'Cancelled',
};
export const BAD: OrderStatus[] = ['failed', 'cancelled'];

export const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
export const percentOff = ({ price, was }: Pick<Product, 'price' | 'was'>) => Math.max(0, Math.round((1 - price / was) * 100));
/** `place` is a kind, a group or a gender, as in the address of a list. */
export const belongs = (product: Product, place: string) =>
  product.kind === place || product.group === place || product.gender === place || (product.gender === 'all' && /^(wo)?men$/.test(place));
export const plural = (count: number, one: string) => `${count.toLocaleString('en-IN')} ${one}${count === 1 ? '' : 's'}`;
export const dayAndTime = (at: number) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const day = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
