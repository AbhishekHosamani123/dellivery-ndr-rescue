/** What the shop page and the server say to each other while a shopper talks with the assistant. */

import type { CartLine } from './catalogue.ts';
import type { Language } from './understand.ts';

/** What the last answer asked for: a size, or which product. */
export interface Waiting { do: 'add' | 'remove'; id?: string; qty: number; /** The size that we suggested. */ size?: string }

/** One message of the conversation, as the browser keeps it and sends it back. */
export interface Turn {
  mine: boolean;
  text: string;
  /** The page that was open, such as "p/linen-shirt". */
  page: string;
  /** The products that the answer showed, in their order. */
  ids: string[];
  /** The product that the answer was about. */
  about?: string;
  /** Everything that the shopper is looking for so far, in plain words. */
  wish?: string;
  waiting?: Waiting;
}
export interface Question { text: string; page: string; cart: CartLine[]; chat: Turn[] }

/** At most one for each answer. The browser does it, because the cart is in the browser. */
export type Action =
  | { do: 'add' | 'quantity'; id: string; size?: string; qty: number }
  | { do: 'remove'; id: string; size?: string }
  | { do: 'clear' }
  | { do: 'coupon'; code: string }
  | { do: 'open'; page: string };
export interface Card { id: string; why?: string; stars?: number; reviews?: number }
export interface Table { ids: string[]; rows: { label: string; cells: string[]; best?: number }[] }
/** A `sample` was written by the shop to show how reviews look. */
export interface Review { stars: number; text: string; sample?: boolean }
export interface Answer {
  text: string;
  language: Language;
  cards: Card[];
  next: string[];
  about?: string;
  wish?: string;
  waiting?: Waiting;
  action?: Action;
  table?: Table;
  quotes?: Review[];
  link?: { text: string; page: string };
  /** What was read for this answer, and whether the model wrote it. */
  products: number;
  reviews: number;
  model: boolean;
}
