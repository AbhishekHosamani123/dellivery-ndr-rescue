/** Tools for stock, restocking, returns, cities, and why sales changed. */

import { z } from 'zod';
import type { Cause, Step } from '../dip.ts';
import { cityName, REASONS } from '../parcels.ts';
import type { Advice } from '../restock.ts';
import { at, DAYS, type Row, type Toolbox, query, TO } from './kit.ts';

/** A big shop would fill the whole answer. The rows that matter most come first. */
const MOST_ROWS = 35;
const MOST_PIECES = 10_000;

const nextStep = (advice: Advice): string => {
  switch (advice.do) {
    case 'order': return `Order ${advice.pieces} by ${advice.by}`;
    case 'wait': return `${advice.pieces} are on the way, due ${advice.due}`;
    case 'cheaper': return `Sells slowly. Try ₹${advice.price}`;
    case 'stop': return 'Sells slowly. Do not order more';
    case 'fine': return 'Nothing to do';
  }
};
const reason = (id: string) => REASONS[id]?.name ?? 'No reason known';

const SHOW: Record<'runs_out' | 'sold_out' | 'too_much', (row: Row) => boolean> = {
  runs_out: ({ hidden, stock, days }) => !hidden && stock > 0 && days !== null && days <= 14, sold_out: ({ hidden, stock }) => !hidden && !stock, too_much: ({ need }) => need === 'much',
};
const PARTS: Record<Step, string> = { orders: 'Number of orders', size: 'Size of an order', discounts: 'Discounts', cancelled: 'Cancelled orders', returned: 'Returned orders' };
const CAUSES: Record<Cause, (was: number, is: number) => string> = {
  out: (was, is) => `Sold out on ${is} days, ${was} before`, price: (was, is) => `Average price ₹${is}, ₹${was} before`, returns: (was, is) => `${is} ${is === 1 ? 'piece' : 'pieces'} came back, ${was} before`, views: (was, is) => `Looked at ${is} times, ${was} before`,
};

export function stockTools({ tool, send }: Toolbox): void {
  tool('look', 'get_stock', 'How long the stock lasts', 'How many days each product still lasts, what to do about it, and what the stock is worth. What runs out first comes first. The days are an estimate from the sales of the last 8 weeks.',
    { show: z.enum(['runs_out', 'sold_out', 'too_much']).optional().describe('Only products that last 14 days or less, are sold out, or are too many. Leave it out for all') },
    async ({ show }) => {
      const { samples, totals, rows } = await send('/stock');
      const found = rows.filter(show ? SHOW[show] : () => true).sort((a: Row, b: Row) => (a.days ?? 999) - (b.days ?? 999));
      return {
        samples, pieces: totals.pieces, value_at_cost: totals.cost, value_at_price: totals.price, sold_out: totals.out, run_out_within_14_days: totals.soon, too_much: totals.slow, value_of_too_much_at_cost: totals.stuck, found: found.length,
        products: found.slice(0, MOST_ROWS).map(({ id, name, hidden, stock, days, sold30, advice }: Row) => ({ id, name, stock, days_left: days ?? 'over a year', sold_30_days: sold30, step: nextStep(advice), on_sale: hidden ? false : undefined })),
      };
    });

  tool('look', 'plan_restock', 'What to order, and by when', 'What to order from suppliers now: how many pieces, the last day to order and the cost, most urgent first, and what is already on the way. It is an estimate from the sales of the last 8 weeks.',
    { days: z.number().int().min(7).max(180).optional().describe('For how many days the new pieces should last. The default is 45') },
    async ({ days = 45 }) => {
      const { samples, today, rows, coming } = await send(`/stock/plan?days=${days}`);
      const byDay = (a: Row, b: Row) => a.by.localeCompare(b.by);
      const order = rows.filter(({ pieces }: Row) => pieces).sort(byDay);
      const costs = order.every(({ cost }: Row) => cost !== undefined); // The order team does not see them.
      return {
        samples, today, lasts_days: days, pieces: order.reduce((sum: number, row: Row) => sum + row.pieces, 0), cost: costs ? order.reduce((sum: number, row: Row) => sum + row.pieces * row.cost, 0) : undefined,
        supplier_days_are_our_guess: order.some(({ known }: Row) => !known),
        order: order.slice(0, MOST_ROWS).map(({ id, name, stock, days: left, by, pieces, cost, sells, lead }: Row) => ({ product_id: id, name, stock, days_left: left, order_by: by, pieces, cost: costs ? pieces * cost : undefined, will_sell: `${sells.expected}, between ${sells.low} and ${sells.high}`, supplier_days: lead })),
        later: rows.filter(({ need, by }: Row) => need === 'enough' && by).sort(byDay).slice(0, 5).map(({ name, by }: Row) => ({ name, order_by: by })),
        on_the_way: coming.map(({ id, name, pieces, due }: Row) => ({ stock_order_id: id, name, pieces, arrives: due })),
      };
    });

  tool('change', 'mark_ordered', 'Mark as ordered', 'Writes down that the merchant ordered pieces from a supplier, so the plan counts them as on the way. It does not contact the supplier.',
    { product_id: z.string().describe('product_id from plan_restock'), pieces: z.number().int().min(1).max(MOST_PIECES), arrives: z.iso.date().describe('The day the pieces should arrive, for example 2027-01-05') },
    ({ product_id, pieces, arrives }) => send('/stock/orders', 'POST', { lines: [{ id: product_id, pieces }], due: arrives }));

  tool('change', 'mark_arrived', 'Mark as arrived', 'Adds the pieces of an order that arrived from the supplier to the stock.',
    { stock_order_id: z.number().int().describe('From on_the_way in plan_restock'), pieces: z.number().int().min(1).max(MOST_PIECES).optional().describe('Only when more or fewer came than were ordered') },
    ({ stock_order_id, pieces }) => send(`/stock/orders/${stock_order_id}/arrived`, 'POST', { pieces }));

  tool('look', 'get_returns', 'Parcels that came back', 'How many parcels came back and what they cost, by product, city and reason, compared with the period before. "would_save" is what you would have kept if this product or city sent back as few parcels as the others.',
    { days: DAYS, to: TO },
    async ({ days = 30, to }) => {
      const { samples, total, before, products, cities, reasons, savings, noCash } = await send(`/returns?${query({ days, to })}`);
      const sums = ({ returned, ended, courier, sales, loss }: Row) => ({ came_back: returned, finished_parcels: ended, courier_cost: courier, sales_lost: sales, profit_lost: loss });
      const list = (rows: Row[]) => rows.slice(0, 12).map(({ id, name, returned, ended, loss }) => ({ name: name ?? id, came_back: returned, finished_parcels: ended, profit_lost: loss }));
      return {
        samples, now: sums(total), before: sums(before), by_product: list(products), by_city: list(cities),
        by_reason: reasons.map(({ id, returned }: Row) => ({ reason: reason(id), came_back: returned, what_helps: REASONS[id]?.help })),
        would_save: savings.map(({ kind, id, name, rupees }: Row) => ({ [kind]: kind === 'reason' ? reason(id) : name, rupees })), payment_first_in: noCash,
      };
    });

  tool('look', 'get_cities', 'Orders by city', 'Orders, sales, failed deliveries and returns of each city, compared with the period before. With a city it also says what people there buy and why deliveries fail.',
    { days: DAYS, to: TO, city: z.string().optional() },
    async ({ days = 30, to, city }) => {
      const { samples, rows } = await send(`/cities?${query({ days, to })}`);
      const show = (row: Row) => ({
        city: row.city, orders: row.orders, orders_before: row.ordersBefore, sales: row.sales, sales_before: row.salesBefore, finished_parcels: row.ended, arrived_on_first_try: row.firstTry, failed_once: row.failed, came_back: row.returned, cancelled: row.cancelled,
        clearly_more_returns_than_others: row.risky || undefined, payment_first: row.noCash || undefined,
      });
      if (!city) return { samples, found: rows.length, cities: rows.slice(0, MOST_ROWS).map(show) };
      const own = rows.find((row: Row) => row.city === cityName(city));
      if (!own) throw new Error(`No orders from ${cityName(city)} in the last ${days * 2} days.`);
      const { products, problems } = await send(`/cities/${at(own.city)}?${query({ days, to })}`);
      return {
        samples, ...show(own), best_products: products.map(({ name, units, sales }: Row) => ({ name, sold: units, sales })),
        failed_deliveries: problems.map(({ id, count }: Row) => ({ reason: reason(id), parcels: count })),
      };
    });

  tool('look', 'explain_sales_change', 'Why sales changed', 'Why sales went up or down against the period before: parts that add up to the change exactly, and the products that moved most with their evidence. "can_be_chance" marks products with too few pieces to judge.',
    { days: DAYS, to: TO },
    async ({ days = 30, to }) => {
      const { samples, verdict, now, before, change, steps, usual, movers, viewsSince } = await send(`/dip?${query({ days, to })}`);
      return {
        samples, summary: verdict, sales: now.sales, sales_before: before.sales, change, orders: now.orders, orders_before: before.orders, orders_differ_by_chance_up_to: usual,
        parts: steps.map(({ id, rupees }: Row) => ({ part: PARTS[id as Step], rupees })),
        products: movers.slice(0, 12).map(({ name, change, units, causes, chance }: Row) => ({ name, change, sold: units[1], sold_before: units[0], evidence: causes.map(({ id, was, is }: Row) => CAUSES[id as Cause](was, is)), can_be_chance: chance || undefined })),
        views_only_known_since: viewsSince ?? undefined,
      };
    });
}
