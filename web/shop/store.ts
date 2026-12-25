/** What this browser remembers: the cart, saved products and the shopper's details. Orders, prices and stock are on the server. */

import { useSyncExternalStore } from 'react';
import { allProducts, MAX_QTY, PRODUCTS, productById, setProducts, type CartLine, type Product } from '../../src/catalogue';
import type { Details } from '../../src/contacts';
import type { ShopOrder } from '../../src/orders';
import type { ReturnReason } from '../../src/returns';
import { pieces, withQty, withSize } from './cart';
import { canSend } from './details';
import { find, type Shown } from './find';
import { keepPlace, type Place } from './places';

/** An order as the shop shows it. Only the browser that made it knows the name and address. */
export type MyOrder = Omit<ShopOrder, 'customer' | 'to' | 'name' | 'city'> & { returning?: boolean; to?: Details };

interface Shop {
  cart: CartLine[];
  saved: string[];
  /** A copy of this shopper's orders, newest first. */
  orders: MyOrder[];
  /** The coupon in use. */
  code: string;
  /** A random number for this browser. It opens the shopper's details on the server, so it is never shown and never part of an address. */
  who: string;
  /** `confirmed` means that they opened the link in our first email. */
  details: (Details & { confirmed?: boolean }) | null;
  places: Place[];
  pincode: string;
  /** Products they opened and words they searched, newest first. */
  viewed: string[];
  searches: string[];
  /** They asked for news about their orders on WhatsApp. */
  news: boolean;
}

const KEY = 'shopi-shop';
const PRODUCTS_KEY = 'shopi-products';
const EMPTY: Shop = { cart: [], saved: [], orders: [], code: '', who: crypto.randomUUID(), details: null, places: [], pincode: '', viewed: [], searches: [], news: false };
const listeners = new Set<() => void>();
let shop = load();
let tellCart = 0;
/** Goes with the order of this cart. A second try after a lost answer sends the same key, so the server does not make the order twice. */
let orderKey = crypto.randomUUID();
let loaded = false;

/** The merchant can take a product out of the shop while it is in someone's cart. */
function tidy(old: Shop): Shop {
  const forSale = (id: string) => {
    const product = productById(id);
    return !!product && !product.hidden;
  };
  return { ...old, cart: old.cart.filter(({ id }) => forSale(id)), saved: old.saved.filter(forSale), viewed: old.viewed.filter(forSale) };
}

function load(): Shop {
  try {
    setProducts(JSON.parse(localStorage.getItem(PRODUCTS_KEY) ?? '[]')); // As they were last time, until the server answers.
    return tidy({ ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });
  } catch {
    return EMPTY;
  }
}

function set(next: Shop) {
  shop = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(shop));
  } catch { /* Private windows can refuse storage. The shop still works until the page closes. */ }
  listeners.forEach((listener) => listener());
}

function save(change: Partial<Shop>) {
  set({ ...shop, ...change });
  if (change.cart) { // The shop can then offer a discount on a cart that was left.
    orderKey = crypto.randomUUID();
    clearTimeout(tellCart);
    tellCart = window.setTimeout(() => visit({ lines: shop.cart }), 1500);
  }
}

addEventListener('storage', ({ key }) => { // Changed in another tab.
  if (key !== KEY) return;
  shop = load();
  listeners.forEach((listener) => listener());
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useShop = () => useSyncExternalStore(subscribe, () => shop);

export async function call<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const response = await fetch(`/api/shop/${path}`, body === undefined ? undefined : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => { throw new Error('We cannot reach the shop right now. Please check your internet and try again.'); });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'That did not work. Please try again.');
  return data;
}

// What the shop notices, so that the merchant can help

export const visit = (seen: { lines?: CartLine[]; checkout?: boolean; product?: string; search?: string; found?: number; opened?: boolean }) => { call('visit', { who: shop.who, ...seen }).catch(() => {}); };
export function reachCheckout() {
  clearTimeout(tellCart); // A late message about the cart alone would say that they are not at the checkout.
  visit({ lines: shop.cart, checkout: true });
}

/** Counts a visit once, not for every page. */
export function openShop() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, 'open');
  } catch { /* Then every reload counts. */ }
  visit({ opened: true });
}

const newest = (list: string[], one: string, most: number) => [one, ...list.filter((other) => other !== one)].slice(0, most);
export function openProduct(id: string) {
  visit({ product: id });
  save({ viewed: newest(shop.viewed, id, 12) });
}

let lastSearch = '';
export function noteSearch(text: string) {
  if (text === lastSearch) return;
  lastSearch = text;
  visit({ search: text, found: find(text, onSale()).length });
}
export const keepSearch = (text: string) => save({ searches: newest(shop.searches, text, 5) });
export const forgetSearches = () => save({ searches: [] });

export interface Offer { text: string; product: string; code: string; percent: number }
export const loadOffer = () => call<{ offer: Offer | null; whatsapp: string | null }>('offer', { who: shop.who });

/** `sample` marks a made-up review, and `answer` is what the merchant wrote back. */
export interface Review { stars: number; text: string; at: number; mine: boolean; sample?: boolean; answer?: string | null }
export interface Reviews { list: Review[]; average: number; may: boolean }
export const loadReviews = (product: string) => call<Reviews>('reviews', { who: shop.who, product });
/** No stars deletes your review. */
export const sendReview = (product: string, stars: number, text = '') => call('review', { who: shop.who, product, stars, text });

// Products

/** The merchant's products with their current prices, stock and stars. */
export async function loadProducts() {
  const live = await call<Shown[]>('products');
  for (const product of PRODUCTS) Object.assign(product, live.find(({ id }) => id === product.id)); // The search reads the catalogue itself.
  setProducts(live);
  loaded = true;
  try {
    localStorage.setItem(PRODUCTS_KEY, JSON.stringify(live));
  } catch { /* Then they are loaded again next time. */ }
  set(tidy(shop));
}
export const productsLoaded = () => loaded;
export const onSale = (): Shown[] => allProducts().filter((product) => !product.hidden);
export const loadPartners = (id: string) => call<{ ids: string[] }>(`together/${encodeURIComponent(id)}`);
export const toggleSaved = (id: string) => save({ saved: shop.saved.includes(id) ? shop.saved.filter((saved) => saved !== id) : [...shop.saved, id] });

// Cart

/** `qty` is the number of pieces in all sizes together, because the stock is counted for the whole product. */
export const canAdd = (product: Product, qty = 1) => !product.hidden && qty <= Math.min(MAX_QTY, product.stock ?? MAX_QTY);
/** Without a size it counts all of them. */
export const inCart = (id: string, size?: string) => pieces(shop.cart, id, size);
/** 0 takes the product out, in every size when none is given. */
export const setQty = (id: string, qty: number, size?: string) => save({ cart: withQty(shop.cart, id, qty, size) });
export const setSize = (line: CartLine, size: string) => save({ cart: withSize(shop.cart, line, size) });
export const clearCart = () => save({ cart: [] });

/** Returns false when there are no more to add. */
export function addToCart(id: string, size?: string): boolean {
  if (!canAdd(productById(id)!, inCart(id) + 1)) return false;
  const line = shop.cart.find((one) => one.id === id && (!size || one.size === size));
  setQty(id, (line?.qty ?? 0) + 1, size ?? line?.size);
  return true;
}

export const setCode = (code: string) => save({ code });
export interface Coupon { code: string; percent: number; discount: number; without: string[] }
export const tryCode = (code: string) => call<Coupon>('coupon', { code, lines: shop.cart, who: shop.who });

// The shopper's details

/** People who gave their address before go straight to the last step. */
export const checkoutPath = () => (canSend(shop.details) ? 'checkout/pay' : 'checkout');
export const setNews = (news: boolean) => save({ news });
export const setPincode = (pincode: string) => save({ pincode });

export async function saveDetails(typed: Details) {
  const { details } = await call<{ details: Details }>('contact', { who: shop.who, details: typed });
  const { address, city, pincode } = details;
  save({ details, ...(address && pincode && { pincode, places: keepPlace(shop.places, { address, city, pincode }) }) });
}
export const dropPlace = (place: Place) => save({ places: shop.places.filter((one) => one !== place) });
export const loadDetails = async () => save(await call<Pick<Shop, 'details'>>('contact', { who: shop.who }));

/** On the server and in this browser. Orders stay in the shop's books, because parcels are sent with them. */
export async function forgetDetails() {
  await call('contact', { who: shop.who }, 'DELETE');
  save({ details: null, places: [], pincode: '', news: false, orders: shop.orders.map(({ to, ...order }) => order) });
}
/** This browser becomes a new, unknown visitor. */
export async function forgetEverything() {
  await call('contact', { who: shop.who }, 'DELETE');
  await call('visit', { who: shop.who, lines: [] });
  clearTimeout(tellCart);
  set({ ...EMPTY, who: crypto.randomUUID() });
}

// Orders

export const mayPayCash = async (city: string) => (await call<{ allowed: boolean }>('cash', { city })).allowed;

const keep = (order: MyOrder) => {
  save({ orders: shop.orders.map((one) => (one.id === order.id ? { ...one, ...order } : one)) });
  return order;
};

/** With details this is the whole cart, which is empty afterwards. Without them it is a demo order. */
export async function placeOrder(lines: CartLine[], details?: Details, paid = false): Promise<MyOrder> {
  const order = await call<MyOrder>('orders', { lines, who: shop.who, code: shop.code || undefined, details, key: orderKey, paid });
  save({ orders: [{ ...order, to: details }, ...shop.orders].slice(0, 20), ...(details && { cart: [], code: '' }) });
  if (details) clearTimeout(tellCart); // The server has emptied this cart already.
  loadProducts().catch(() => {});
  return order;
}
export const refreshOrder = async (id: string) => keep(await call<MyOrder>(`orders/${encodeURIComponent(id)}`));
export const cancelOrder = async (id: string) => keep(await call<MyOrder>(`orders/${id}/cancel`, { who: shop.who }));
export const askReturn = async (id: string, reason: ReturnReason) => keep(await call<MyOrder>(`orders/${id}/return`, { who: shop.who, reason }));
/** Fails the delivery in the TMS sandbox. The agent then starts a chat. */
export const failOrder = async (id: string, reason: string, language: string) => keep(await call<MyOrder>(`orders/${id}/fail`, { reason, language }));
