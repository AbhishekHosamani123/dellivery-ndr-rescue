/** What an order is, and the steps it can take. Shared by the server, the shop and the dashboard. */

import { productById, type CartLine } from './catalogue.ts';

export type OrderStatus = 'new' | 'packed' | 'shipped' | 'delivered' | 'failed' | 'returned' | 'cancelled';

export interface ShopOrder {
  id: string;
  at: number;
  name: string;
  city: string;
  /** The visitor who ordered. Orders from before campaigns existed have none. */
  customer?: string;
  /** Where to send it. Demo orders have none. Never show this to an AI app that may not see contact details. */
  to?: { phone: string | null; email: string | null; address: string | null; pincode: string | null };
  /** `name` is the product's name when it was bought. Older orders have none. */
  lines: (CartLine & { price: number; name?: string })[];
  subtotal: number;
  discount?: number;
  coupon?: string;
  shipping: number;
  codFee: number;
  total: number;
  /** Paid online, in test mode. Without it the courier collects cash. */
  paid?: 'test';
  status: OrderStatus;
  /** The rescue chat and tracking number, once a delivery has failed. */
  chat: string | null;
  awb: string | null;
  history: { status: OrderStatus; at: number }[];
  sample: boolean;
}

/** Older orders have no names in them. */
export const lineName = ({ id, name }: ShopOrder['lines'][number]) => name ?? productById(id)?.name ?? 'A product from before';

/** What the customer and the rescue agent agreed after a failed delivery. */
export interface Agreed { result: 'again' | 'return' | null; day: string | null; slot: string | null; online: boolean; address: string | null }

/** What the merchant may do next. A failed delivery goes through `beginFailure`, because it also starts a chat. */
export const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  failed: ['shipped', 'returned'],
  delivered: [],
  returned: [],
  cancelled: [],
};
