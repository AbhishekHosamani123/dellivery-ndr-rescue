/** The visitor's cart, saved products and orders. They stay in this browser. */

import { useSyncExternalStore } from 'react';
import { productById, type CartLine } from '../../src/catalogue';

export interface Order {
  id: string;
  lines: CartLine[];
  total: number;
  placedAt: number;
  /** Set once the delivery has failed: the rescue chat and its tracking number. */
  chat?: string;
  awb?: string;
}

interface Shop { cart: CartLine[]; saved: string[]; orders: Order[] }

const KEY = 'shopi-demo';
const EMPTY: Shop = { cart: [], saved: [], orders: [] };
const listeners = new Set<() => void>();
let shop = load();

function load(): Shop {
  try {
    const old: Shop = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    const sold = (lines: CartLine[]) => lines.filter(({ id }) => productById(id));
    return { // Products that have left the catalogue are dropped.
      cart: sold(old.cart),
      saved: old.saved.filter(productById),
      orders: old.orders.map((order) => ({ ...order, lines: sold(order.lines) })).filter((order) => order.lines.length),
    };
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

export function setQty(id: string, qty: number) {
  const others = shop.cart.filter((line) => line.id !== id);
  save({ cart: qty > 0 ? [...others, { id, qty }] : others });
}
export const addToCart = (id: string) => setQty(id, Math.min(5, (shop.cart.find((line) => line.id === id)?.qty ?? 0) + 1));
export const toggleSaved = (id: string) =>
  save({ saved: shop.saved.includes(id) ? shop.saved.filter((saved) => saved !== id) : [...shop.saved, id] });

export function placeOrder(total: number): string {
  const id = `SH${Date.now().toString().slice(-8)}`;
  save({ orders: [{ id, lines: shop.cart, total, placedAt: Date.now() }, ...shop.orders].slice(0, 20), cart: [] });
  return id;
}

export const addOrder = (order: Order) => save({ orders: [order, ...shop.orders].slice(0, 20) });
export const updateOrder = (id: string, change: Partial<Order>) =>
  save({ orders: shop.orders.map((order) => (order.id === id ? { ...order, ...change } : order)) });
