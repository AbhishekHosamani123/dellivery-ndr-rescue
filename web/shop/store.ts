/** The visitor's cart and saved products stay in this browser. Orders, prices and stock are on the server. */

import { useSyncExternalStore } from 'react';
import { allProducts, MAX_QTY, productById, setProducts, type CartLine, type Product } from '../../src/catalogue';
import type { ShopOrder } from '../../src/orders';

/** `orders` is a copy of this visitor's orders, newest first. `who` is a random number for this browser, `code` the coupon in use, and `added` the merchant's own products, because a cart can hold them. */
interface Shop { cart: CartLine[]; saved: string[]; orders: ShopOrder[]; code: string; who: string; added: Product[] }

const KEY = 'shopi-shop';
const EMPTY: Shop = { cart: [], saved: [], orders: [], code: '', who: crypto.randomUUID(), added: [] };
const listeners = new Set<() => void>();
let shop = load();
let tellCart = 0;

function load(): Shop {
  try {
    const old: Shop = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    setProducts(old.added);
    return { ...old, cart: old.cart.filter(({ id }) => productById(id)), saved: old.saved.filter(productById) };
  } catch {
    return EMPTY;
  }
}

function save(change: Partial<Shop>) {
  shop = { ...shop, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(shop));
  } catch { /* Private windows can refuse storage. The shop still works until the page closes. */ }
  listeners.forEach((listener) => listener());
  if (change.cart) { // The shop can then offer a discount on a cart that was left.
    clearTimeout(tellCart);
    tellCart = window.setTimeout(() => visit({ lines: shop.cart }), 1500);
  }
}

export const visit = (seen: { lines?: CartLine[]; checkout?: boolean; product?: string }) => { call('visit', { who: shop.who, ...seen }).catch(() => {}); };
export const reachCheckout = () => visit({ lines: shop.cart, checkout: true });
export interface Offer { text: string; product: string; code: string; percent: number }
export const loadOffer = () => call<{ offer: Offer | null; whatsapp: string | null }>('offer', { who: shop.who });
export interface Reviews { list: { stars: number; text: string; at: number; mine: boolean }[]; average: number; may: boolean }
export const loadReviews = (product: string) => call<Reviews>('reviews', { who: shop.who, product });
/** No stars deletes your review. */
export const sendReview = (product: string, stars: number, text = '') => call('review', { who: shop.who, product, stars, text });
export const setCode = (code: string) => save({ code });
export const tryCode = (code: string) => call<{ code: string; percent: number; discount: number; without: string[] }>('coupon', { code, lines: shop.cart, who: shop.who });
export const clearCart = () => save({ cart: [] });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useShop = () => useSyncExternalStore(subscribe, () => shop);

export async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/shop/${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'That did not work. Please try again.');
  return data;
}

/** Puts the merchant's current products, prices and stock into the catalogue. */
export async function loadPrices() {
  const live = await call<Product[]>('products');
  setProducts(live);
  save({ added: live.filter(({ id }) => id.startsWith('own-')) });
}

export const onSale = () => allProducts().filter((product) => !product.hidden);
export const canAdd = (product: Product, qty = 1) => !product.hidden && qty <= Math.min(MAX_QTY, product.stock ?? MAX_QTY);
export const inCart = (id: string) => shop.cart.find((line) => line.id === id)?.qty ?? 0;

export function setQty(id: string, qty: number) {
  if (qty > 0 && inCart(id)) return save({ cart: shop.cart.map((line) => (line.id === id ? { id, qty } : line)) });
  const others = shop.cart.filter((line) => line.id !== id);
  save({ cart: qty > 0 ? [...others, { id, qty }] : others });
}

/** Returns false when there are no more to add. */
export function addToCart(id: string): boolean {
  const qty = inCart(id) + 1;
  if (!canAdd(productById(id)!, qty)) return false;
  setQty(id, qty);
  return true;
}
export const toggleSaved = (id: string) =>
  save({ saved: shop.saved.includes(id) ? shop.saved.filter((saved) => saved !== id) : [...shop.saved, id] });

const keep = (order: ShopOrder) => {
  const known = shop.orders.some(({ id }) => id === order.id);
  save({ orders: known ? shop.orders.map((one) => (one.id === order.id ? order : one)) : [order, ...shop.orders].slice(0, 20) });
  return order;
};

export async function placeOrder(lines: CartLine[]): Promise<ShopOrder> {
  const order = keep(await call<ShopOrder>('orders', { lines, who: shop.who, code: shop.code || undefined }));
  clearTimeout(tellCart);
  if (lines === shop.cart) save({ cart: [], code: '' });
  clearTimeout(tellCart); // The server has emptied this cart already.
  loadPrices().catch(() => {});
  return order;
}
export const refreshOrder = async (id: string) => keep(await call<ShopOrder>(`orders/${id}`));
/** Fails the delivery in the TMS sandbox. The agent then starts a chat. */
export const failOrder = async (id: string, reason: string, language: string) => keep(await call<ShopOrder>(`orders/${id}/fail`, { reason, language }));
