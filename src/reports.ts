/** Counts orders in any grouping, for the report page and for AI apps. */

import { productById, type Product } from './catalogue.ts';
import { buyer, firstSales, paid } from './figures.ts';
import { RETURN_COST } from './growth.ts';
import type { ShopOrder } from './orders.ts';

export const GROUPINGS = {
  day: 'Day', week: 'Week', month: 'Month', weekday: 'Day of the week', hour: 'Hour of the day', city: 'City', category: 'Category', product: 'Product', status: 'Status', coupon: 'Coupon',
  customer: 'New or returning customer', size: 'Size of the order',
} as const;
export type Grouping = keyof typeof GROUPINGS;
export const isGrouping = (value: unknown): value is Grouping => typeof value === 'string' && Object.hasOwn(GROUPINGS, value);

export interface ReportRow { key: string; orders: number; units: number; sales: number; average: number; profit: number; returned: number; returnRate: number }

const IST = 5.5 * 3_600_000;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Each size with the amount it stays below. */
const SIZES: [string, number][] = [['Under ₹1,000', 1000], ['₹1,000 to ₹1,999', 2000], ['₹2,000 to ₹2,999', 3000], ['₹3,000 to ₹4,999', 5000], ['₹5,000 and more', Infinity]];

function keyOf(order: ShopOrder, by: Grouping, first: Map<string, number>): string {
  const local = new Date(order.at + IST); // Read with the UTC methods, so it shows Indian time everywhere.
  const date = local.toISOString();
  switch (by) {
    case 'day': return date.slice(0, 10);
    case 'week': return new Date(+local - ((local.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
    case 'month': return date.slice(0, 7);
    case 'weekday': return WEEKDAYS[local.getUTCDay()];
    case 'hour': return `${date.slice(11, 13)}:00`;
    case 'city': return order.city;
    case 'status': return order.status;
    case 'coupon': return order.coupon ?? 'No coupon';
    case 'customer': return order.at > (first.get(buyer(order)) ?? Infinity) ? 'Returning customer' : 'New customer';
    case 'size': return SIZES.find(([, below]) => paid(order) < below)![0];
    default: return '';
  }
}

/**
 * Sales are what shoppers paid for the products. Returned and cancelled orders bring none, and a return costs `RETURN_COST`.
 * `all` are the orders of all time. They tell who had bought before.
 */
export function report(orders: ShopOrder[], products: Pick<Product & { cost: number }, 'id' | 'cost'>[], by: Grouping, all = orders): ReportRow[] {
  const first = firstSales(all);
  const costs = new Map(products.map(({ id, cost }) => [id, cost]));
  const rows = new Map<string, ReportRow & { kept: number }>();
  const row = (key: string) => {
    if (!rows.has(key)) rows.set(key, { key, orders: 0, units: 0, sales: 0, average: 0, profit: 0, returned: 0, returnRate: 0, kept: 0 });
    return rows.get(key)!;
  };
  for (const order of orders) {
    const back = order.status === 'returned';
    const sold = !back && order.status !== 'cancelled';
    const rate = 1 - (order.subtotal ? (order.discount ?? 0) / order.subtotal : 0);
    const seen = new Set<object>();
    for (const { id, qty, price } of order.lines) {
      const one = row(by === 'product' ? productById(id)?.name ?? id : by === 'category' ? productById(id)?.kind ?? '' : keyOf(order, by, first));
      if (!seen.has(one)) {
        seen.add(one);
        one.orders++;
        if (sold) one.kept++;
        if (back) { one.returned++; one.profit -= RETURN_COST; }
      }
      if (!sold) continue;
      one.units += qty;
      one.sales += price * qty * rate;
      one.profit += price * qty * rate - (costs.get(id) ?? 0) * qty;
    }
  }
  const list = [...rows.values()].map(({ kept, ...one }) => ({ ...one, sales: Math.round(one.sales), profit: Math.round(one.profit), average: Math.round(one.sales / (kept || 1)), returnRate: one.returned / (one.orders || 1) }));
  if (by === 'weekday') return list.sort((a, b) => ((WEEKDAYS.indexOf(a.key) + 6) % 7) - ((WEEKDAYS.indexOf(b.key) + 6) % 7));
  const sizes = SIZES.map(([size]) => size);
  if (by === 'size') return list.sort((a, b) => sizes.indexOf(a.key) - sizes.indexOf(b.key));
  if (['day', 'week', 'month', 'hour'].includes(by)) return list.sort((a, b) => a.key.localeCompare(b.key));
  return list.sort((a, b) => b.sales - a.sales);
}
