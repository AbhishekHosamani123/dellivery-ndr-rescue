/** From sales down to what is left, with every cost of an order. All amounts are whole rupees that add up exactly. */

import type { Kind } from './catalogue.ts';
import { isSale } from './figures.ts';
import { RETURN_COST } from './growth.ts';
import type { ShopOrder } from './orders.ts';

/** `courier` and `packing` are for each parcel, `cash` for each parcel paid in cash, and `fixed` for each month. */
export interface Costs { courier: number; cash: number; packing: number; fixed: number }
/** Our guesses, until the merchant types the real costs. */
export const COSTS: Costs = { courier: 70, cash: 35, packing: 0, fixed: 0 };

interface Bought { id: string; name: string; kind: Kind; cost: number }
/** One order's money. Sales are `gross` minus `discounts`. `lost` is what a returned parcel costs. */
type Parts = Record<'gross' | 'discounts' | 'fees' | 'cost' | 'courier' | 'cash' | 'packing' | 'lost', number>;
const NOTHING: Parts = { gross: 0, discounts: 0, fees: 0, cost: 0, courier: 0, cash: 0, packing: 0, lost: 0 };

/** Shares a whole amount by weight. Each share is taken from what is left, so together they make the amount. */
export function split(amount: number, weights: number[]): number[] {
  let weight = weights.reduce((sum, one) => sum + one, 0);
  return weights.map((one) => {
    const share = weight ? Math.round((amount * one) / weight) : 0;
    amount -= share;
    weight -= one;
    return share;
  });
}

/** An order that was paid online says so. For all others the courier collects cash. */
type Order = ShopOrder & { paid?: string };

/** A parcel that came back paid for both ways, and its products can be sold again. Orders on their way count as if they arrive. */
function partsOf({ status, lines, subtotal, discount = 0, shipping, codFee, paid }: Order, costOf: (id: string) => number, costs: Costs): Parts {
  if (status === 'cancelled') return NOTHING;
  if (status === 'returned') return { ...NOTHING, packing: costs.packing, lost: RETURN_COST };
  return { gross: subtotal, discounts: discount, fees: shipping + codFee, cost: lines.reduce((sum, { id, qty }) => sum + costOf(id) * qty, 0), courier: costs.courier, cash: paid ? 0 : costs.cash, packing: costs.packing, lost: 0 };
}
const left = ({ gross, discounts, fees, cost, courier, cash, packing, lost }: Parts) => gross - discounts + fees - cost - courier - cash - packing - lost;

/** What each line of an order brings. What belongs to the whole parcel is shared between its products by their price. */
export function linesOf(order: Order, costOf: (id: string) => number, costs: Costs): { sales: number; profit: number }[] {
  const parts = partsOf(order, costOf, costs);
  const prices = order.lines.map(({ price, qty }) => price * qty);
  const discounts = split(parts.discounts, prices);
  const rest = split(left(parts) - parts.gross + parts.cost, prices);
  return order.lines.map(({ id, qty }, index) => (isSale(order)
    ? { sales: prices[index] - discounts[index], profit: rest[index] + prices[index] - costOf(id) * qty }
    : { sales: 0, profit: rest[index] }));
}

/** How much more would be left if this parcel had not come back. */
export const returnLoss = (order: Order, costOf: (id: string) => number, costs: Costs) =>
  left(partsOf({ ...order, status: 'delivered' }, costOf, costs)) - left(partsOf(order, costOf, costs));

/** The monthly costs for so many days. */
const fixedFor = ({ fixed }: Costs, days: number) => Math.round((fixed * days) / 30);

export interface Part { id: string; name: string; units: number; sales: number; profit: number; returned: number }

export function statement(orders: Order[], products: Bought[], costs: Costs, days: number) {
  const known = new Map(products.map((product) => [product.id, product]));
  const costOf = (id: string) => known.get(id)!.cost;
  const total = { ...NOTHING, sales: 0, orders: orders.length, cancelled: 0, returns: 0, fixed: fixedFor(costs, days), profit: 0 };
  const rows = new Map<string, Part & { kind: Kind }>();
  const cities = new Map<string, { city: string; orders: number; returned: number; sales: number; profit: number }>();
  for (const order of orders) {
    const parts = partsOf(order, costOf, costs);
    for (const key of Object.keys(NOTHING) as (keyof Parts)[]) total[key] += parts[key];
    if (order.status === 'cancelled') total.cancelled++;
    if (order.status === 'returned') total.returns++;
    const city = cities.get(order.city) ?? { city: order.city, orders: 0, returned: 0, sales: 0, profit: 0 };
    cities.set(order.city, city);
    city.orders++;
    city.sales += parts.gross - parts.discounts;
    city.profit += left(parts);
    if (order.status === 'returned') city.returned++;
    const brought = linesOf(order, costOf, costs);
    order.lines.forEach(({ id, qty }, index) => {
      const row = rows.get(id) ?? { id, name: known.get(id)!.name, kind: known.get(id)!.kind, units: 0, sales: 0, profit: 0, returned: 0 };
      rows.set(id, row);
      row.sales += brought[index].sales;
      row.profit += brought[index].profit;
      if (order.status === 'returned') row.returned += qty;
      else if (isSale(order)) row.units += qty;
    });
  }
  total.sales = total.gross - total.discounts;
  total.profit = left(total) - total.fixed;
  const kinds = new Map<Kind, Part>();
  for (const { kind, units, sales, profit, returned } of rows.values()) {
    const one = kinds.get(kind) ?? { id: kind, name: kind, units: 0, sales: 0, profit: 0, returned: 0 };
    kinds.set(kind, { ...one, units: one.units + units, sales: one.sales + sales, profit: one.profit + profit, returned: one.returned + returned });
  }
  const best = <Row extends { profit: number }>(list: Iterable<Row>) => [...list].sort((a, b) => b.profit - a.profit);
  return { total, products: best(rows.values()).filter(({ units, returned }) => units || returned), kinds: best(kinds.values()), cities: best(cities.values()) };
}
export type Statement = ReturnType<typeof statement>;

/** What is left on each day. Together it is the profit of the statement for all these days. */
export function profitPerDay(days: Order[][], products: Bought[], costs: Costs): number[] {
  const fixed = split(fixedFor(costs, days.length), days.map(() => 1));
  return days.map((orders, index) => statement(orders, products, costs, 0).total.profit - fixed[index]);
}

/** What happens to every ₹100 that comes in. With a loss, it is how every ₹100 of the costs is spent. */
export const everyHundred = ({ cost, courier, cash, packing, lost, fixed, profit }: Statement['total']) => {
  const amounts = { cost, courier, cash, packing, lost, fixed, profit: Math.max(0, profit) };
  const shares = split(100, Object.values(amounts));
  return Object.keys(amounts).map((id, index) => ({ id: id as keyof typeof amounts, rupees: shares[index] })).filter((_, index) => Object.values(amounts)[index]);
};

const CHEAPER_COURIER = 10;
const CHEAPER_BUYING = 0.05;
/** Four steps with what each would have left in this time, the biggest first. */
export function helps(orders: Order[], products: Bought[], costs: Costs, { total, products: rows }: Statement) {
  const costOf = (id: string) => products.find((product) => product.id === id)!.cost;
  const returned = orders.filter(({ status }) => status === 'returned');
  const losing = rows.filter(({ profit }) => profit < 0);
  const parcels = total.orders - total.cancelled - total.returns;
  return [
    { id: 'returns', count: returned.length, rupees: Math.round(returned.reduce((sum, order) => sum + returnLoss(order, costOf, costs), 0) / 2) },
    { id: 'losing', count: losing.length, rupees: -losing.reduce((sum, { profit }) => sum + profit, 0) },
    { id: 'buying', count: 0, rupees: Math.round(total.cost * CHEAPER_BUYING) },
    { id: 'courier', count: parcels, rupees: parcels * CHEAPER_COURIER },
  ].filter(({ rupees }) => rupees > 0).sort((a, b) => b.rupees - a.rupees);
}
