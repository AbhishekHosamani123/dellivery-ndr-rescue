/** The visitor's cart and saved products stay in this browser. Orders, prices and stock are on the server. */

import { useSyncExternalStore } from 'react';
import { MAX_QTY, PRODUCTS, productById, type CartLine, type Product } from '../../src/catalogue';
import type { ShopOrder } from '../../src/orders';

/** `orders` is a copy of this visitor's orders, newest first. */
interface Shop { cart: CartLine[]; saved: string[]; orders: ShopOrder[] }

const KEY = 'shopi-shop';
const EMPTY: Shop = { cart: [], saved: [], orders: [] };
const listeners = new Set<() => void>();
let shop = load();

function load(): Shop {
  try {
    const old: Shop = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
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
}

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

/** Puts the merchant's current prices and stock into the catalogue. */
export async function loadPrices() {
  const live = await call<Pick<Product, 'id' | 'price' | 'was' | 'stock' | 'hidden'>[]>('products');
  for (const one of live) Object.assign(productById(one.id) ?? {}, one);
  save({});
}

export const onSale = () => PRODUCTS.filter((product) => !product.hidden);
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
  const order = keep(await call<ShopOrder>('orders', { lines }));
  if (lines === shop.cart) save({ cart: [] });
  loadPrices().catch(() => {});
  return order;
}
export const refreshOrder = async (id: string) => keep(await call<ShopOrder>(`orders/${id}`));
/** Fails the delivery in the TMS sandbox. The agent then starts a chat. */
export const failOrder = async (id: string, reason: string, language: string) => keep(await call<ShopOrder>(`orders/${id}/fail`, { reason, language }));
