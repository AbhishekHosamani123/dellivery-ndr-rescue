/** Where parcels go, which ones come back, and what that costs. */

import { RETURN_COST } from './growth.ts';
import type { ShopOrder } from './orders.ts';
import { split } from './profit.ts';
import { usualGap } from './restock.ts';

/** Shoppers type their city by hand, so "new delhi " and "New Delhi" must be one place. */
export const cityName = (city: string) => city.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(?<=^|[ -])\p{L}/gu, (letter) => letter.toUpperCase());

/** The courier's codes for a failed delivery, and what helps against each. */
export const REASONS: Record<string, { name: string; help: string }> = {
  CUSTOMER_NOT_REACHABLE: { name: 'Customer was not reachable', help: 'Write to the customer on the day before the delivery.' },
  ADDRESS_ISSUE: { name: 'Problem with the address', help: 'Ask for the pincode and a landmark at the checkout.' },
  COD_NOT_READY: { name: 'Cash was not ready', help: 'Tell the customer the exact amount one day before.' },
  CUSTOMER_REFUSED: { name: 'Customer refused the parcel', help: 'Confirm cash orders before you pack them.' },
  FUTURE_DELIVERY_REQUESTED: { name: 'Customer wanted another day', help: 'Let the customer choose the day.' },
};

const paid = ({ subtotal, discount = 0 }: ShopOrder) => subtotal - discount;
const ended = ({ status }: ShopOrder) => ['delivered', 'returned', 'failed'].includes(status);
const hadTrouble = ({ history }: ShopOrder) => history.some(({ status }) => status === 'failed');
const total = <Row>(rows: Row[], of: (row: Row) => number) => rows.reduce((sum, row) => sum + of(row), 0);

/** With fewer returns than this, or fewer other parcels to compare with, a share says nothing. */
const LEAST_RETURNS = 3;
const LEAST_OTHERS = 10;
/** A smaller difference is not worth a step. */
const LEAST_EXTRA = 0.2;
/** Which part of its returns a city or product would not have if its parcels came back as rarely as all others. From 0 to 1, and 0 when the difference can be chance. */
export function extraReturns(one: { returned: number; ended: number }, all: { returned: number; ended: number }): number {
  const others = { returned: all.returned - one.returned, ended: all.ended - one.ended };
  if (one.returned < LEAST_RETURNS || others.ended < LEAST_OTHERS) return 0;
  const usual = (one.ended * others.returned) / others.ended;
  const extra = one.returned - usual;
  return extra > usualGap(usual, 0) && extra >= one.returned * LEAST_EXTRA ? extra / one.returned : 0;
}

// Cities

function countCities(orders: ShopOrder[]) {
  const cities = new Map<string, { city: string; orders: number; sales: number; ended: number; firstTry: number; failed: number; returned: number; cancelled: number }>();
  for (const order of orders) {
    const one = cities.get(order.city) ?? { city: order.city, orders: 0, sales: 0, ended: 0, firstTry: 0, failed: 0, returned: 0, cancelled: 0 };
    cities.set(order.city, one);
    one.orders++;
    if (order.status === 'cancelled') one.cancelled++;
    else if (order.status === 'returned') one.returned++;
    else one.sales += paid(order);
    if (ended(order)) one.ended++;
    if (hadTrouble(order)) one.failed++;
    else if (order.status === 'delivered') one.firstTry++;
  }
  return cities;
}

/** One row for each city, next to the same time before. `risky` marks a city that sends clearly more parcels back than the others. */
export function cityRows(orders: ShopOrder[], before: ShopOrder[]) {
  const [now, old] = [countCities(orders), countCities(before)];
  const all = { returned: total([...now.values()], (one) => one.returned), ended: total([...now.values()], (one) => one.ended) };
  const sales = total([...now.values()], (one) => one.sales);
  return [...new Set([...now.keys(), ...old.keys()])].map((city) => {
    const one = now.get(city) ?? { city, orders: 0, sales: 0, ended: 0, firstTry: 0, failed: 0, returned: 0, cancelled: 0 };
    return { ...one, share: sales ? one.sales / sales : 0, ordersBefore: old.get(city)?.orders ?? 0, salesBefore: old.get(city)?.sales ?? 0, risky: extraReturns(one, all) > 0 };
  }).sort((a, b) => b.sales - a.sales);
}
export type CityRow = ReturnType<typeof cityRows>[number];

/** What one city buys, why its deliveries fail, and its pincodes. `reasons` are by tracking number. */
export function cityDetail(orders: ShopOrder[], reasons: Record<string, string>) {
  const products = new Map<string, { units: number; sales: number }>();
  const problems = new Map<string, number>();
  const pincodes = new Map<string, { orders: number; returned: number }>();
  const add = <Row extends object>(map: Map<string, Row>, key: string, start: Row, change: (row: Row) => Row) => map.set(key, change(map.get(key) ?? start));
  for (const order of orders) {
    const reason = reasons[order.awb ?? ''] ?? '';
    if (hadTrouble(order)) problems.set(reason, (problems.get(reason) ?? 0) + 1);
    if (order.to?.pincode) add(pincodes, order.to.pincode, { orders: 0, returned: 0 }, (row) => ({ orders: row.orders + 1, returned: row.returned + (order.status === 'returned' ? 1 : 0) }));
    if (['cancelled', 'returned'].includes(order.status)) continue;
    const shares = split(paid(order), order.lines.map(({ price, qty }) => price * qty));
    order.lines.forEach(({ id, qty }, index) => add(products, id, { units: 0, sales: 0 }, (row) => ({ units: row.units + qty, sales: row.sales + shares[index] })));
  }
  return {
    products: [...products].map(([id, row]) => ({ id, ...row })).sort((a, b) => b.sales - a.sales).slice(0, 6),
    problems: [...problems].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    pincodes: [...pincodes].map(([pincode, row]) => ({ pincode, ...row })).sort((a, b) => b.orders - a.orders).slice(0, 10),
  };
}

// Returns

interface Tally { id: string; ended: number; returned: number; loss: number }
/** Counts finished and returned parcels by city, product or reason. When a parcel has several products, they share its loss by their price. */
function tally(orders: ShopOrder[], weightsOf: (order: ShopOrder) => [string, number][], lossOf: (order: ShopOrder) => number): Tally[] {
  const rows = new Map<string, Tally>();
  for (const order of orders.filter(ended)) {
    const weights = new Map<string, number>();
    for (const [id, weight] of weightsOf(order)) weights.set(id, (weights.get(id) ?? 0) + weight);
    const losses = split(order.status === 'returned' ? lossOf(order) : 0, [...weights.values()]);
    [...weights.keys()].forEach((id, index) => {
      const row = rows.get(id) ?? { id, ended: 0, returned: 0, loss: 0 };
      rows.set(id, { id, ended: row.ended + 1, returned: row.returned + (order.status === 'returned' ? 1 : 0), loss: row.loss + losses[index] });
    });
  }
  return [...rows.values()].filter(({ returned }) => returned).sort((a, b) => b.loss - a.loss);
}

/** `lossOf` says how much more would be left if a parcel had not come back. `reasons` are by tracking number. */
export function returnsReport(orders: ShopOrder[], reasons: Record<string, string>, lossOf: (order: ShopOrder) => number) {
  const back = orders.filter(({ status }) => status === 'returned');
  const all = { ended: orders.filter(ended).length, returned: back.length };
  const cities = tally(orders, ({ city }) => [[city, 1]], lossOf);
  const products = tally(orders, ({ lines }) => lines.map(({ id, price, qty }) => [id, price * qty]), lossOf);
  const why = tally(back, ({ awb }) => [[reasons[awb ?? ''] ?? '', 1]], lossOf);
  const saving = (kind: 'city' | 'product') => (one: Tally) => ({ kind, id: one.id, returned: one.returned, ended: one.ended, others: (all.returned - one.returned) / (all.ended - one.ended || 1), rupees: Math.round(one.loss * extraReturns(one, all)) });
  return {
    total: { ...all, courier: back.length * RETURN_COST, sales: total(back, paid), loss: total(back, lossOf) },
    cities, products, reasons: why,
    /** The three steps that would have saved most. The same parcel can count in two of them. */
    savings: [
      ...cities.map(saving('city')), ...products.map(saving('product')),
      ...why.filter(({ id }) => id).map(({ id, returned, loss }) => ({ kind: 'reason' as const, id, returned, ended: returned, others: 0, rupees: loss })),
    ].filter(({ rupees }) => rupees > 0).sort((a, b) => b.rupees - a.rupees).slice(0, 3),
  };
}
