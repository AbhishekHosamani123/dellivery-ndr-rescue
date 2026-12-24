/** What an order is, and the steps it can take. Shared by the server, the shop and the dashboard. */

import type { CartLine } from './catalogue.ts';

export type OrderStatus = 'new' | 'packed' | 'shipped' | 'delivered' | 'failed' | 'returned' | 'cancelled';

export interface ShopOrder {
  id: string;
  at: number;
  name: string;
  city: string;
  lines: (CartLine & { price: number })[];
  subtotal: number;
  shipping: number;
  codFee: number;
  total: number;
  status: OrderStatus;
  /** The rescue chat and tracking number, once a delivery has failed. */
  chat: string | null;
  awb: string | null;
  history: { status: OrderStatus; at: number }[];
  sample: boolean;
}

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
