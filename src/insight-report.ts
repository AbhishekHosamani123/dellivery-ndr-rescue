/**
 * The owner report: for the page, for paper, for email and for AI apps.
 * Each chapter is one function. It turns the same facts into figures, sentences, charts, tables and next steps.
 * To add a chapter, write its function and put it into CHAPTERS.
 */

import { daysStart, istDate, weekday } from './dates.ts';
import { buyer, count, DAY, dayTotals, dayWord, firstSales, grouped, isEnded, isSale, names, paid, rupees, share, sum, type StockedProduct } from './figures.ts';
import { GROUPS, RETURN_COST, type Group, type Person } from './growth.ts';
import type { ShopOrder } from './orders.ts';
import type { PayoutDay } from './payouts.ts';
import { statement, type Costs, type Statement } from './profit.ts';
import { WEEKDAYS } from './reports.ts';

export type Unit = 'rupees' | 'number' | 'percent' | 'hours' | 'stars';
export interface Figure { label: string; value: number; unit: Unit; before?: number; /** Which way is good news. */ good?: 'up' | 'down'; note?: string }
export type Chart =
  | { kind: 'days'; title: string; points: { date: string; value: number; before: number }[] }
  | { kind: 'bars' | 'columns' | 'split'; title: string; unit: Unit; rows: { label: string; value: number; /** Set for an estimate. */ low?: number; high?: number }[] };
export interface Table { title: string; columns: { label: string; unit?: Unit }[]; rows: (string | number | null)[][] }
export interface Step { id: string; text: string; why: string; link: string; /** What it may bring in rupees, and how that is worked out. */ rupees?: number; how?: string; /** Someone waits for it. */ urgent?: boolean }
interface News { text: string; /** How much money it is about. The report starts with the biggest. */ rupees: number; tone: 'good' | 'warn' | 'bad' }
export interface Chapter { id: string; title: string; text: string[]; figures?: Figure[]; charts?: Chart[]; tables?: Table[] }
type Draft = Omit<Chapter, 'id'> & { steps?: Step[]; news?: News };

export interface Facts {
  now: number;
  days: number;
  /** Every order, oldest first. */
  orders: ShopOrder[];
  products: StockedProduct[];
  /** How many products still have the cost that the shop assumed for them. */
  assumed: number;
  costs: Costs;
  people: Person[];
  campaigns: { id: number; group: Group; percent: number; status: string; starts: number; ends: number; people: number; samples: number; /** Real people who got no offer, so that the result can be compared. */ held: number; seen: number }[];
  /** Which campaign a coupon code belongs to. */
  codes: Map<string, number>;
  reviews: { name: string; stars: number; at: number }[];
  /** What the courier collected at the door in the last weeks, up to today. `wait` is how many days it takes to pay. */
  cash: { wait: number; days: PayoutDay[]; totals: { waiting: number; late: number; missing: number } };
  /** What the rescue agent did in this time. */
  rescue: { reason: string; chats: number; rescued: number; waiting: number }[];
}
interface Period extends Facts {
  start: number;
  current: ShopOrder[];
  before: ShopOrder[];
  made: Statement;
  madeBefore: Statement;
  /** Pieces sold in the last 30 days, by product. They say how long the stock lasts. */
  month: Record<string, number>;
}

const MOST_STEPS = 7;
const RUNS_OUT = 14;
const SLOW_STOCK = 15;
const FORECAST_WEEKS = 8;
export const REASONS: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Customer was not reachable', ADDRESS_ISSUE: 'Problem with the address', COD_NOT_READY: 'Cash was not ready', CUSTOMER_REFUSED: 'Customer refused it', FUTURE_DELIVERY_REQUESTED: 'Customer wants a later day',
};

/** The same words for a figure on the page, in the email and for an AI app. */
export function show(value: number, unit: Unit): string {
  switch (unit) {
    case 'rupees': return rupees(value);
    case 'percent': return `${Math.round(value)}%`;
    case 'hours': return value < 1 ? 'Under 1 hour' : value < 48 ? count(Math.round(value), 'hour') : count(Math.round(value / 24), 'day');
    case 'stars': return `${value.toFixed(1)} of 5`;
    default: return Math.round(value).toLocaleString('en-IN');
  }
}

function against(now: number, before: number, days: number): string {
  if (!before) return `There is nothing in the ${days} days before to compare it with.`;
  const change = Math.round(share(now - before, before));
  return change ? `That is ${rupees(Math.abs(now - before))} (${Math.abs(change)}%) ${change > 0 ? 'more' : 'less'} than in the ${days} days before.` : `That is about the same as in the ${days} days before (${rupees(before)}).`;
}

function sales({ days, start, orders, current, before, products, made }: Period): Draft {
  const read = (orders: ShopOrder[]) => {
    const sold = orders.filter(isSale);
    const total = sum(sold.map(paid));
    return { orders: sold.length, total, average: total / (sold.length || 1) };
  };
  const [now, then] = [read(current), read(before)];
  const headline = now.orders ? `${rupees(now.total)} in sales from ${count(now.orders, 'order')}. ${against(now.total, then.total, days)}` : `Nobody bought anything in these ${days} days.${then.total ? ` In the ${days} days before, sales were ${rupees(then.total)}.` : ''}`;
  const left = made.total.profit;
  const news: News = { text: `${headline} ${now.orders ? `After all costs you ${left >= 0 ? 'kept' : 'lost'} ${rupees(Math.abs(left))}.` : ''}`.trim(), rupees: Infinity, tone: now.total >= then.total ? 'good' : 'bad' };
  if (!now.orders) return { title: 'Sales', text: [headline], news };

  const text = [headline];
  const first = orders[0].at;
  if (then.orders && first > start - (days - 1) * DAY) text.push(`Your first order came on ${dayWord(istDate(first))}, so the ${days} days before are not complete.`);
  const added = (amount: number) => `${amount < 0 ? 'took away' : 'added'} ${rupees(Math.abs(amount))}`;
  const more = now.orders - then.orders;
  const bigger = now.average - then.average;
  // The two amounts add up to the whole change.
  if (then.orders) text.push(`${more ? `${count(Math.abs(more), `${more > 0 ? 'more' : 'fewer'} order`)} ${added(more * then.average)}.` : 'The number of orders stayed the same.'} ${Math.round(bigger) ? `A ${bigger > 0 ? 'bigger' : 'smaller'} average order (${rupees(now.average)} instead of ${rupees(then.average)}) ${added(bigger * now.orders)}.` : 'The average order stayed the same.'}`);

  const totals = dayTotals(current, start, days);
  const totalsBefore = dayTotals(before, start - days * DAY, days);
  const dates = totals.map((_, index) => istDate(start, index));
  const best = totals.indexOf(Math.max(...totals));
  const fullDays = totals.slice(0, -1); // Today is not over yet.
  const quiet = fullDays.filter((total) => !total).length;
  text.push(`The best day was ${WEEKDAYS[weekday(dates[best])]}, ${dayWord(dates[best])}, with ${rupees(totals[best])}.${quiet ? ` On ${count(quiet, 'day')} nobody ordered.` : ''}`);

  const charts: Chart[] = [{ kind: 'days', title: 'Sales per day', points: dates.map((date, index) => ({ date, value: Math.round(totals[index]), before: Math.round(totalsBefore[index]) })) }];
  if (days >= 28) {
    const rows = [1, 2, 3, 4, 5, 6, 0].map((day) => {
      const same = fullDays.filter((_, index) => weekday(dates[index]) === day);
      return { label: WEEKDAYS[day], value: Math.round(sum(same) / same.length) };
    });
    const sorted = [...rows].sort((a, b) => b.value - a.value);
    text.push(`${sorted[0].label} is your strongest day, with ${rupees(sorted[0].value)} on average. ${sorted[6].label} is the weakest, with ${rupees(sorted[6].value)}.`);
    charts.push({ kind: 'columns', title: 'Average sales by day of the week', unit: 'rupees', rows: rows.map(({ label, value }) => ({ label: label.slice(0, 3), value })) });
  }
  const kinds = grouped(made.products, ({ id }) => products.find((product) => product.id === id)!.group).map(([group, rows]) => ({ label: group[0].toUpperCase() + group.slice(1), value: Math.round(sum(rows.map((row) => row.sales))) })).filter(({ value }) => value).sort((a, b) => b.value - a.value);
  if (kinds.length > 1) charts.push({ kind: 'bars', title: 'Sales by kind of product', unit: 'rupees', rows: kinds });

  return {
    title: 'Sales', text, charts, news,
    figures: [
      { label: 'Sales', value: now.total, unit: 'rupees', before: then.total }, { label: 'Orders', value: now.orders, unit: 'number', before: then.orders },
      { label: 'Average order', value: now.average, unit: 'rupees', before: then.average }, { label: 'Best day', value: totals[best], unit: 'rupees', note: dayWord(dates[best]) },
    ],
  };
}

function profit({ days, products, assumed, made: { total, products: rows }, madeBefore: { total: earlier } }: Period): Draft {
  const title = 'Profit, and where the money goes';
  if (!total.sales && !total.returns) return { title, text: ['Without sales there is no profit to show.'] };
  const kept = share(total.profit, total.sales);
  const keptBefore = share(earlier.profit, earlier.sales);
  const text = [total.profit >= 0
    ? `You kept ${rupees(total.profit)} after all costs. That is ${rupees(kept)} of every ₹100 in sales${!earlier.sales ? '' : Math.round(kept) === Math.round(keptBefore) ? `, the same as in the ${days} days before` : `. In the ${days} days before it was ${rupees(keptBefore)}`}.`
    : `You lost ${rupees(-total.profit)}. Your costs were higher than what came in.`];
  const parcels = total.courier + total.cash + total.packing;
  text.push(`Your products cost ${rupees(total.cost)}. Courier, cash handling and packing cost ${rupees(parcels)}.${total.fixed ? ` Your monthly costs took ${rupees(total.fixed)}.` : ''} ${total.lost ? `Returned parcels cost ${rupees(total.lost)}` : 'No parcel came back'}, and ${total.discounts ? `discounts took ${rupees(total.discounts)}` : 'you gave no discounts'}.`);
  const sold = rows.filter(({ units }) => units).map((row) => ({ ...row, kept: share(row.profit, row.sales) }));
  if (sold.length) text.push(`${sold[0].name} earned the most: ${rupees(sold[0].profit)}.`);
  const thin = sold.filter((row) => row.kept < 25).sort((a, b) => a.kept - b.kept);
  if (thin.length) text.push(`${count(thin.length, 'product keeps', 'products keep')} less than ₹25 of every ₹100: ${names(thin.map((row) => `${row.name} (${rupees(row.kept)})`))}.`);
  if (assumed) text.push(`${assumed} of ${products.length} products still cost exactly 55% of their price. The shop assumes that until you type the real cost, so this profit is an estimate.`);
  if (total.fees) text.push(`Your customers also paid ${rupees(total.fees)} for delivery and cash handling. That is part of your profit.`);
  text.push('Tax and ads are not in it, unless you type them as monthly costs on the page “Profit”. The costs of the courier and of packing are there too.');
  const steps: Step[] = [];
  if (thin.length) steps.push({ id: 'thin', text: `Raise the price of ${thin[0].name}, or find a cheaper supplier`, why: `It keeps only ${rupees(thin[0].kept)} of every ₹100.`, link: 'products' });
  if (assumed) steps.push({ id: 'costs', text: 'Type what your products really cost you', why: `${assumed} of ${products.length} products use an assumed cost, so your profit is only an estimate.`, link: 'products' });
  return {
    title, text, steps,
    figures: [
      { label: 'Profit', value: total.profit, unit: 'rupees', before: earlier.profit }, { label: 'Left of ₹100 in sales', value: kept, unit: 'rupees', note: earlier.sales ? `${rupees(keptBefore)} in the ${days} days before` : undefined },
      { label: 'Discounts', value: total.discounts, unit: 'rupees', before: earlier.discounts, good: 'down' }, { label: 'Cost of returned parcels', value: total.lost, unit: 'rupees', before: earlier.lost, good: 'down' },
    ],
    charts: [{ kind: 'split', title: 'Where the money goes', unit: 'rupees', rows: [{ label: 'Product costs', value: total.cost }, { label: 'Discounts', value: total.discounts }, { label: 'Courier, cash handling and packing', value: parcels }, { label: 'Returned parcels', value: total.lost }, { label: 'Monthly costs', value: total.fixed }, { label: 'You keep', value: Math.max(0, total.profit) }].filter(({ value }) => value).map(({ label, value }) => ({ label, value: Math.round(value) })) }],
    tables: [{ title: 'Products that earned the most', columns: [{ label: 'Product' }, { label: 'Pieces', unit: 'number' }, { label: 'Sales', unit: 'rupees' }, { label: 'Profit', unit: 'rupees' }, { label: 'Left of ₹100', unit: 'rupees' }], rows: sold.slice(0, 8).map((row) => [row.name, row.units, Math.round(row.sales), Math.round(row.profit), Math.round(row.kept)]) }],
    news: total.profit < 0 ? { text: text[0], rupees: -total.profit, tone: 'bad' } : undefined,
  };
}

function cash({ cash: { wait, days: list, totals: { waiting, late, missing } } }: Period): Draft {
  const title = 'Cash from the courier';
  if (!list.length) return { title, text: ['No parcel that was paid at the door has arrived lately, so the courier owes you nothing.'] };
  const open = late + missing;
  const wrong = list.filter(({ state }) => state === 'late' || state === 'short');
  const samples = (some: PayoutDay[]) => (some.every(({ sample }) => sample) ? ' All of these parcels are made-up samples.' : '');
  const text = [waiting ? `The courier still has ${rupees(waiting)} that your customers paid at the door. ${late ? `${rupees(late)} of it is late.` : 'None of it is late.'}` : 'The courier has paid you everything that is due.'].map((one) => one + samples(list));
  const since = dayWord(list.at(-1)!.day);
  text.push(missing ? `On ${count(wrong.filter(({ state }) => state === 'short').length, 'day')} since ${since} you got less than the customers had paid. ${rupees(missing)} is missing.` : `No payment since ${since} was too small.`);
  text.push(`A payment counts as late when it takes more than two days longer than the usual ${count(wait, 'day')}.`);
  return {
    title, text,
    figures: [{ label: 'Still with the courier', value: waiting, unit: 'rupees' }, { label: 'Late', value: late, unit: 'rupees' }, { label: 'Missing', value: missing, unit: 'rupees' }],
    tables: wrong.length ? [{ title: 'Late or too small, newest first', columns: [{ label: 'Delivered on' }, { label: 'Parcels', unit: 'number' }, { label: 'Paid at the door', unit: 'rupees' }, { label: 'You got', unit: 'rupees' }, { label: 'Still open', unit: 'rupees' }], rows: wrong.slice(0, 8).map((day) => [dayWord(day.day), day.orders, day.collected, day.received, day.collected - (day.received ?? 0)]) }] : [],
    steps: open ? [{ id: 'cash', text: `Ask the courier for ${rupees(open)}`, why: [late && `${rupees(late)} is late`, missing && `${rupees(missing)} is missing`].filter(Boolean).join(', and ') + `.${samples(wrong)}`, rupees: open, how: 'Money that is yours already.', link: 'cash' }] : [],
    news: open ? { text: `The courier owes you ${rupees(open)} that is late or missing. Your customers paid it at the door.${samples(wrong)}`, rupees: open, tone: 'bad' } : undefined,
  };
}

function products({ products: all, month, made, madeBefore }: Period): Draft {
  const read = (rows: { id: string; units: number; sales: number }[]) => new Map(rows.map((row) => [row.id, row]));
  const [now, then] = [read(made.products), read(madeBefore.products)];
  const rows = all.filter(({ hidden }) => !hidden).map(({ id, name, stock, price, cost }) => {
    const { units, sales: value } = now.get(id) ?? { units: 0, sales: 0 };
    const before = then.get(id) ?? { units: 0, sales: 0 };
    const sold = month[id] ?? 0;
    return { name, stock, price, cost, units, sales: value, unitsBefore: before.units, before: before.sales, change: value - before.sales, sold, left: sold ? Math.floor((stock * 30) / sold) : null, missed: Math.max(0, sold - stock) };
  });
  const best = rows.filter(({ units }) => units).sort((a, b) => b.sales - a.sales);
  const grew = rows.filter(({ units, change }) => units >= 3 && change > 0).sort((a, b) => b.change - a.change).slice(0, 3);
  const fell = rows.filter(({ unitsBefore, change }) => unitsBefore >= 3 && change < 0).sort((a, b) => a.change - b.change).slice(0, 3);
  const ending = rows.filter(({ left }) => left !== null && left < RUNS_OUT).sort((a, b) => b.missed * b.price - a.missed * a.price);
  const slow = rows.filter(({ sold, stock }) => sold <= 1 && stock >= SLOW_STOCK).sort((a, b) => b.stock * b.cost - a.stock * a.cost);

  const text = [best.length ? `${best[0].name} sold best: ${count(best[0].units, 'piece')} for ${rupees(best[0].sales)}. Your three best products brought ${Math.round(share(sum(best.slice(0, 3).map((row) => row.sales)), sum(best.map((row) => row.sales))))}% of all sales.` : 'No product was sold in this time.'];
  if (grew.length) text.push(`Grew the most: ${names(grew.map(({ name, change }) => `${name} (${rupees(change)} more)`))}.`);
  if (fell.length) text.push(`Fell the most: ${names(fell.map(({ name, change }) => `${name} (${rupees(-change)} less)`))}.`);
  const missed = sum(ending.map((row) => row.missed));
  const lost = sum(ending.map((row) => row.missed * row.price));
  const out = `${ending.length === 1 ? 'One product runs' : `${ending.length} products run`} out within ${RUNS_OUT} days, at the speed of the last 30 days: ${names(ending.map(({ name, stock, left }) => `${name} (${stock ? `${count(left!, 'day')} left` : 'sold out'})`))}.${missed ? ` In the next 30 days you could miss sales of ${rupees(lost)}.` : ''}`;
  text.push(ending.length ? out : `No product that sells runs out within ${RUNS_OUT} days.`);
  if (slow.length) text.push(`${count(slow.length, 'product')} sold one piece or none in 30 days, with ${SLOW_STOCK} or more in stock: ${names(slow.map(({ name }) => name))}. ${rupees(sum(slow.map(({ stock, cost }) => stock * cost)))} of your money is in them.`);

  const steps: Step[] = [];
  if (ending.length) steps.push({ id: 'restock', text: `Restock ${names(ending.map(({ name }) => name))}`, why: `${ending.length === 1 ? 'It lasts' : 'They last'} less than ${RUNS_OUT} days.`, link: 'stock/plan', ...(missed && { rupees: Math.round(sum(ending.map((row) => row.missed * (row.price - row.cost)))), how: `What ${count(missed, 'piece')} would bring in the next 30 days, after their product costs.` }) });
  if (slow.length) steps.push({ id: 'slow', text: `Lower the price of ${slow[0].name}, or sell it together with a favourite`, why: `${slow[0].sold ? 'Only one piece' : 'No piece'} was sold in 30 days, and ${slow[0].stock} are in stock.`, link: 'ideas' });
  return {
    title: 'Products', text, steps,
    charts: best.length ? [{ kind: 'bars', title: 'Best sellers', unit: 'rupees', rows: best.slice(0, 6).map((row) => ({ label: row.name, value: Math.round(row.sales) })) }] : [],
    tables: best.length ? [{ title: 'What sold, and how long the stock lasts', columns: [{ label: 'Product' }, { label: 'Pieces', unit: 'number' }, { label: 'Sales', unit: 'rupees' }, { label: 'Sales before', unit: 'rupees' }, { label: 'In stock', unit: 'number' }, { label: 'Days left', unit: 'number' }], rows: best.slice(0, 12).map((row) => [row.name, row.units, Math.round(row.sales), Math.round(row.before), row.stock, row.left]) }] : [],
    news: missed ? { text: out, rupees: lost, tone: 'warn' } : undefined,
  };
}

function customers({ days, start, orders, current, people, products: all }: Period): Draft {
  const title = 'Customers';
  const known = new Map<string, { orders: number; spent: number }>();
  for (const order of orders.filter(isSale)) {
    const one = known.get(buyer(order)) ?? { orders: 0, spent: 0 };
    known.set(buyer(order), { orders: one.orders + 1, spent: one.spent + paid(order) });
  }
  if (!known.size) return { title, text: ['Nobody has bought anything yet.'] };
  const first = firstSales(orders);
  const sold = current.filter(isSale);
  const total = sum(sold.map(paid));
  const repeat = sum(sold.filter((order) => order.at > first.get(buyer(order))!).map(paid));
  const buyers = [...new Set(sold.map(buyer))];
  const fresh = buyers.filter((id) => first.get(id)! >= start).length;
  const again = [...known.values()].filter((one) => one.orders > 1).length;
  const spent = [...known.values()].map((one) => one.spent).sort((a, b) => b - a);
  const average = sum(spent) / known.size;

  const text = [buyers.length ? `${count(buyers.length, 'person', 'people')} bought in these ${days} days: ${fresh} for the first time, and ${buyers.length - fresh} who had bought before. Repeat orders brought ${rupees(repeat)}, or ${Math.round(share(repeat, total))}% of sales.` : `Nobody bought in these ${days} days.`];
  text.push(`Of all ${count(known.size, 'customer')} so far, ${Math.round(share(again, known.size))}% ordered more than once. A customer has spent ${rupees(average)} on average, in ${(orders.filter(isSale).length / known.size).toFixed(1)} orders.`);
  if (known.size >= 20) text.push(`The best tenth of your customers brought ${Math.round(share(sum(spent.slice(0, Math.ceil(known.size / 10))), sum(spent)))}% of all sales so far.`);

  const members = (...groups: Group[]) => people.filter(({ group }) => group && groups.includes(group));
  const samples = (list: Person[]) => (list.every(({ sample }) => sample) ? ' All of them are made-up samples.' : '');
  const left = members('checkout', 'cart');
  const inCarts = left.flatMap(({ cart }) => cart!.lines.flatMap(({ id, qty }) => { const product = all.find((one) => one.id === id); return product ? [{ value: product.price * qty, profit: (product.price - product.cost) * qty }] : []; }));
  const waiting = sum(inCarts.map(({ value }) => value));
  const quiet = members('sleeping');
  const quietSpent = sum(quiet.map(({ id }) => known.get(id)?.spent ?? 0));
  if (waiting) text.push(`${count(left.length, 'person', 'people')} left something in the cart. It is worth ${rupees(waiting)}.${samples(left)}`);
  if (quiet.length) text.push(`${count(quiet.length, 'customer')} went quiet: no order for more than 60 days. Before that they spent ${rupees(quietSpent)} with you.${samples(quiet)}`);
  const steps: Step[] = [];
  if (waiting) steps.push({ id: 'carts', text: `Remind the ${count(left.length, 'person', 'people')} who left a cart`, why: `Their carts hold ${rupees(waiting)}.${samples(left)}`, rupees: Math.round(sum(inCarts.map(({ profit: one }) => one))), how: 'At most: what is left after product costs if all of them finish their order.', link: 'campaigns/cart' });
  if (quiet.length) steps.push({ id: 'quiet', text: `Win back the ${count(quiet.length, 'customer')} who went quiet`, why: `They spent ${rupees(quietSpent)} with you, but nothing for more than 60 days.${samples(quiet)}`, link: 'campaigns/sleeping' });
  return {
    title, text, steps,
    figures: [
      { label: 'People who bought', value: buyers.length, unit: 'number' }, { label: 'New customers', value: fresh, unit: 'number' },
      { label: 'Ordered more than once', value: share(again, known.size), unit: 'percent', note: 'of all customers so far' }, { label: 'Value of a customer', value: average, unit: 'rupees', note: 'spent so far, on average' },
    ],
    charts: total ? [{ kind: 'split', title: 'Who brought the sales', unit: 'rupees', rows: [{ label: 'Repeat orders', value: Math.round(repeat) }, { label: 'First orders', value: Math.round(total - repeat) }].filter(({ value }) => value) }] : [],
    tables: [{ title: 'Your customer groups today', columns: [{ label: 'Group' }, { label: 'What it means' }, { label: 'People', unit: 'number' }, { label: 'Spent so far', unit: 'rupees' }], rows: (Object.keys(GROUPS) as Group[]).map((group) => [GROUPS[group].name, GROUPS[group].about, members(group).length, Math.round(sum(members(group).map(({ id }) => known.get(id)?.spent ?? 0)))]) }],
    news: waiting ? { text: `${rupees(waiting)} waits in the carts of ${count(left.length, 'person', 'people')} who did not finish their order.${samples(left)}`, rupees: waiting, tone: 'warn' } : undefined,
  };
}

function campaigns({ days, now, start, orders, current, campaigns: all, codes, products: list, costs }: Period): Draft {
  const title = 'Campaigns, and what they brought';
  const ran = all.filter(({ status, starts, ends }) => status !== 'planned' && starts <= now && ends >= start);
  const { total: coupons } = statement(current.filter(({ coupon }) => coupon && !codes.has(coupon)), list, costs, 0);
  const others = coupons.sales ? [`Coupons outside of campaigns brought ${rupees(coupons.sales)} in sales and took off ${rupees(coupons.discounts)}.`] : [];
  if (!ran.length) return { title, text: [`No campaign ran in these ${days} days.`, ...others] };
  const rows = ran.map((one) => {
    const { total } = statement(orders.filter(({ coupon }) => coupon && codes.get(coupon) === one.id), list, costs, 0);
    return { ...one, real: one.people - one.samples - one.held, orders: total.orders - total.cancelled - total.returns, sales: total.sales, discounts: total.discounts, profit: total.profit };
  });
  const add = (key: 'real' | 'samples' | 'held' | 'seen' | 'orders' | 'sales' | 'discounts' | 'profit') => sum(rows.map((row) => row[key]));
  const text = [`${count(ran.length, 'campaign')} ran, and ${count(add('seen'), 'real shopper')} saw an offer. ${add('orders') ? `${count(add('orders'), 'order')} used a code and brought ${rupees(add('sales'))}. The discounts took ${rupees(add('discounts'))}, and ${rupees(add('profit'))} was left after their costs.` : 'No order used one of the codes yet.'}`];
  if (add('orders')) text.push(`Some of these shoppers may have bought without an offer too. ${add('held') ? `So ${count(add('held'), 'person', 'people')} got no offer on purpose. The page “Campaigns” compares them with the others.` : 'That is not known, because everyone in the group got it.'}`);
  if (add('samples')) text.push(`${count(add('samples'), 'made-up customer')} in these groups can never see an offer, so ${add('samples') === 1 ? 'it is' : 'they are'} not counted.`);
  text.push(...others);
  return {
    title, text,
    tables: [{ title: 'Each campaign, from its start to today', columns: [{ label: 'Campaign' }, { label: 'Got the offer', unit: 'number' }, { label: 'Saw it', unit: 'number' }, { label: 'Orders', unit: 'number' }, { label: 'Sales', unit: 'rupees' }, { label: 'Discounts', unit: 'rupees' }, { label: 'Profit', unit: 'rupees' }], rows: rows.map((row) => [`${row.percent}% off for “${GROUPS[row.group].name}”`, row.real, row.seen, row.orders, Math.round(row.sales), row.discounts, Math.round(row.profit)]) }],
    news: add('sales') ? { text: `Your campaigns brought ${count(add('orders'), 'order')} and ${rupees(add('sales'))}.`, rupees: add('sales'), tone: 'good' } : undefined,
  };
}

function deliveries({ days, current, before, rescue }: Period): Draft {
    const read = (orders: ShopOrder[]) => ({ ended: orders.filter(isEnded).length, arrived: orders.filter(({ status }) => status === 'delivered').length, back: orders.filter(({ status }) => status === 'returned').length });
  const [now, then] = [read(current), read(before)];
  const chats = sum(rescue.map((one) => one.chats));
  const rescued = sum(rescue.map((one) => one.rescued));
  const waiting = sum(rescue.map((one) => one.waiting));
  const text: string[] = [];
  const steps: Step[] = [];
  let news: News | undefined;
  const cities = grouped(current, ({ city }) => city).map(([city, orders]) => ({ city, orders: orders.length, sales: sum(orders.filter(isSale).map(paid)), ...read(orders) })).sort((a, b) => b.orders - a.orders);

  if (now.ended) {
    const lost = sum(current.filter(({ status }) => status === 'returned').map(paid));
    text.push(`${now.arrived} of ${count(now.ended, 'finished parcel')} arrived, or ${Math.round(share(now.arrived, now.ended))}%.${then.ended ? ` In the ${days} days before it was ${Math.round(share(then.arrived, then.ended))}%.` : ''}`);
    text.push(now.back ? `${count(now.back, 'parcel')} came back. That cost you about ${rupees(now.back * RETURN_COST)}, at ₹${RETURN_COST} each, and ${rupees(lost)} of sales that did not happen.` : 'No parcel came back.');
    if (now.back) news = { text: text[1], rupees: lost + now.back * RETURN_COST, tone: 'bad' };
    const others = (city: string) => { const rest = cities.filter((one) => one.city !== city); return sum(rest.map(({ back }) => back)) / (sum(rest.map(({ ended }) => ended)) || Infinity); };
    /** Far enough from the others that luck alone would hardly explain it. */
    const clear = ({ city, ended, back }: (typeof cities)[number]) => { const usual = ended * others(city); return back >= 3 && back - usual >= 2 * Math.sqrt(usual * (1 - others(city))); };
    const worst = cities.filter(clear).sort((a, b) => b.back / b.ended - a.back / a.ended)[0];
    if (worst) {
      const rate = others(worst.city);
      text.push(`${worst.city} sends the most back: ${worst.back} of ${worst.ended} parcels, or ${Math.round(share(worst.back, worst.ended))}%. In your other cities it is ${Math.round(rate * 100)}%.`);
      steps.push({ id: 'city', text: `Call customers in ${worst.city} before you send their parcel`, why: `${worst.back} of ${worst.ended} parcels came back from there.`, rupees: Math.round((worst.back - worst.ended * rate) * RETURN_COST), how: `Saved in ${days} days if ${worst.city} sent back as few parcels as your other cities.`, link: 'cities' });
    } else if (now.back) text.push('No city sends back clearly more parcels than the others. The differences are small enough to be chance.');
  } else text.push('No parcel has reached its end yet, so there is nothing to say about deliveries.');

  text.push(chats ? `The AI agent chatted with ${count(chats, 'customer')} whose delivery had failed, and rescued ${rescued} of these parcels (${Math.round(share(rescued, chats))}%). The most common reason was “${REASONS[rescue[0].reason] ?? rescue[0].reason}”, ${rescue[0].chats} times.` : 'The AI agent had no failed delivery to rescue in this time.');
  if (waiting) steps.push({ id: 'chats', text: `Answer ${count(waiting, 'customer')} whose delivery failed`, why: 'The AI agent could not finish these chats alone.', link: 'deliveries', urgent: true });

  const times = current.flatMap(({ at, history }) => { const end = history.find(({ status }) => status === 'delivered'); return end ? [end.at - at] : []; }).sort((a, b) => a - b);
  const tables: Table[] = [];
  if (now.ended) tables.push({ title: 'By city', columns: [{ label: 'City' }, { label: 'Orders', unit: 'number' }, { label: 'Sales', unit: 'rupees' }, { label: 'Arrived', unit: 'number' }, { label: 'Came back', unit: 'number' }, { label: 'Return rate', unit: 'percent' }], rows: cities.slice(0, 10).map((one) => [one.city, one.orders, Math.round(one.sales), one.arrived, one.back, one.ended ? Math.round(share(one.back, one.ended)) : null]) });
  if (chats) tables.push({ title: 'Why deliveries failed', columns: [{ label: 'Reason' }, { label: 'Chats', unit: 'number' }, { label: 'Rescued', unit: 'number' }], rows: rescue.map((one) => [REASONS[one.reason] ?? one.reason, one.chats, one.rescued]) });
  return {
    title: 'Deliveries and returns', text, steps, tables, news,
    figures: now.ended ? [
      { label: 'Arrived', value: share(now.arrived, now.ended), unit: 'percent', before: then.ended ? share(then.arrived, then.ended) : undefined }, { label: 'Came back', value: now.back, unit: 'number', before: then.back, good: 'down' },
      ...(times.length ? [{ label: 'Time to the door', value: times[Math.floor(times.length / 2)] / 3_600_000, unit: 'hours' as const, note: 'half of the parcels were faster' }] : []), { label: 'Rescued by the AI agent', value: rescued, unit: 'number' },
    ] : [],
  };
}

function reviews({ days, start, reviews: all }: Period): Draft {
  const title = 'Reviews';
  const recent = all.filter(({ at }) => at >= start);
  if (!recent.length) return { title, text: [`Nobody wrote a review in these ${days} days. Only customers whose order arrived can write one.`] };
  const average = (list: typeof all) => sum(list.map(({ stars }) => stars)) / list.length;
  const unhappy = recent.filter(({ stars }) => stars <= 2);
  const byProduct = grouped(recent, ({ name }) => name).map(([name, list]) => ({ name, reviews: list.length, average: average(list) })).sort((a, b) => a.average - b.average);
  return {
    title,
    text: [`${count(recent.length, 'review')} with ${average(recent).toFixed(1)} of 5 stars on average.${recent.length < 5 ? ' That is too few to judge by.' : ''}`, unhappy.length ? `${count(unhappy.length, 'shopper')} gave only one or two stars, for ${names([...new Set(unhappy.map(({ name }) => name))])}.` : 'Nobody gave only one or two stars.'],
    figures: [{ label: 'Reviews', value: recent.length, unit: 'number' }, { label: 'Average', value: average(recent), unit: 'stars' }, { label: 'One or two stars', value: unhappy.length, unit: 'number' }],
    tables: [{ title: 'By product, lowest first', columns: [{ label: 'Product' }, { label: 'Reviews', unit: 'number' }, { label: 'Average', unit: 'stars' }], rows: byProduct.slice(0, 8).map((one) => [one.name, one.reviews, one.average]) }],
    steps: unhappy.length ? [{ id: 'unhappy', text: `Read the ${unhappy.length === 1 ? 'review' : `${unhappy.length} reviews`} with one or two stars`, why: `Shoppers were not happy with ${names([...new Set(unhappy.map(({ name }) => name))])}.`, link: 'reviews' }] : [],
  };
}

/**
 * What the next 30 days may bring: the average of each weekday over the last full weeks, added up.
 * The low and the high value come from how much the weeks went up and down. About 8 of 10 results should fall between them.
 * Returns null with fewer than 4 full weeks of sales.
 */
export function forecast(orders: ShopOrder[], now: number) {
  const today = daysStart(1, now);
  const first = orders.find(isSale);
  const count = Math.min(FORECAST_WEEKS, first ? Math.floor((today - daysStart(1, first.at)) / (7 * DAY)) : 0);
  if (count < 4) return null;
  const start = today - count * 7 * DAY;
  const totals = dayTotals(orders, start, count * 7);
  const weeks = Array.from({ length: count }, (_, week) => ({ from: istDate(start, week * 7), sales: sum(totals.slice(week * 7, week * 7 + 7)) }));
  const usual = Array.from({ length: 7 }, (_, day) => sum(totals.filter((_, index) => index % 7 === day)) / count); // The first is today's weekday.
  const likely = sum(Array.from({ length: 30 }, (_, ahead) => usual[(ahead + 1) % 7]));
  const week = sum(usual);
  const swing = Math.sqrt(sum(weeks.map(({ sales: value }) => (value - week) ** 2)) / (count - 1));
  /** 1.28 is the width that holds 8 of 10 results. The second part is there because the average itself is not exact. */
  const range = (value: number, length: number) => { const wide = 1.28 * swing * Math.sqrt(length + length ** 2 / count); return { low: Math.max(0, value - wide), high: value + wide }; };
  return { weeks, week: { sales: week, ...range(week, 1) }, likely, ...range(likely, 30 / 7) };
}

function next({ now, orders, products: all, costs }: Period): Draft {
  const title = 'What the next 30 days may bring';
  const found = forecast(orders, now);
  if (!found) return { title, text: ['There are fewer than four full weeks of sales. That is too little to look ahead. This chapter fills in by itself.'] };
  const { weeks, week, likely, low, high } = found;
  const past = orders.filter(({ at }) => at >= Date.parse(`${weeks[0].from}T00:00:00+05:30`) && at < daysStart(1, now));
  const { total } = statement(past, all, costs, weeks.length * 7);
  const average = total.sales / past.filter(isSale).length;
  const [older, newer] = [weeks.slice(0, weeks.length / 2), weeks.slice(-weeks.length / 2)].map((list) => sum(list.map((one) => one.sales)));
  const trend = Math.round(share(newer - older, older));
  const text = [`Likely ${rupees(likely)} in sales. A weak month would bring about ${rupees(low)}, and a strong one about ${rupees(high)}.`];
  text.push(`That is about ${count(Math.round(likely / average), 'order')}. If you keep ${rupees(share(total.profit, total.sales))} of every ₹100 as in the last ${weeks.length} weeks, about ${rupees((likely * total.profit) / total.sales)} is left as profit.`);
  if (older && Math.abs(trend) >= 5) text.push(`The newer half of these weeks was ${Math.abs(trend)}% ${trend > 0 ? 'stronger' : 'weaker'} than the older half. If that goes on, expect a result nearer to the ${trend > 0 ? 'high' : 'low'} value.`);
  text.push(`How this is made: the average of each weekday over the last ${weeks.length} full weeks, added up for the next 30 days. The low and the high value show how much your weeks went up and down, and about 8 of 10 results should fall between them. Festivals and new campaigns are not in it.`);
  const today = daysStart(1, now);
  return {
    title, text,
    figures: [{ label: 'Low', value: low, unit: 'rupees' }, { label: 'Likely', value: likely, unit: 'rupees' }, { label: 'High', value: high, unit: 'rupees' }],
    charts: [{
      kind: 'columns', title: `Sales per week: the last ${weeks.length} weeks, and the next 4 as an estimate`, unit: 'rupees',
      rows: [...weeks.map(({ from, sales: value }) => ({ label: dayWord(from, { day: 'numeric', month: 'short' }), value: Math.round(value) })), ...[0, 1, 2, 3].map((ahead) => ({ label: dayWord(istDate(today, ahead * 7), { day: 'numeric', month: 'short' }), value: Math.round(week.sales), low: Math.round(week.low), high: Math.round(week.high) }))],
    }],
  };
}

/** In the order of the report. Each name is also the chapter's id. */
const CHAPTERS: Record<string, (period: Period) => Draft> = { sales, profit, cash, products, customers, campaigns, deliveries, reviews, next };
export const CHAPTER_IDS = Object.keys(CHAPTERS);

export function ownerReport(facts: Facts) {
  const { now, days, orders, products: all, costs } = facts;
  const start = daysStart(days, now);
  const earlier = daysStart(days * 2, now);
  const current = orders.filter(({ at }) => at >= start);
  const before = orders.filter(({ at }) => at >= earlier && at < start);
  const month: Record<string, number> = {};
  for (const order of orders) if (order.at >= now - 30 * DAY && isSale(order)) for (const { id, qty } of order.lines) month[id] = (month[id] ?? 0) + qty;
  const period = { ...facts, start, current, before, month, made: statement(current, all, costs, days), madeBefore: statement(before, all, costs, days) };
  const drafts = Object.entries(CHAPTERS).map(([id, write]) => ({ id, ...write(period) }));
  const samples = current.filter(({ sample }) => sample).length;
  const note = [
    samples ? `${samples === current.length ? 'All' : `${samples} of the`} ${current.length} orders in this report are made up, so that it has something to show.` : '',
    !current.length ? 'There are no orders in this time.' : current.length < 10 ? `There ${current.length === 1 ? 'is only 1 order' : `are only ${current.length} orders`} in this time. Be careful with every percentage.` : '',
  ].filter(Boolean).join(' ');
  return {
    shop: 'Shopi', made: now, days, from: istDate(start), to: istDate(now), before: { from: istDate(earlier), to: istDate(start, -1) }, note,
    top: drafts.flatMap(({ id, news }) => (news ? [{ ...news, chapter: id }] : [])).sort((a, b) => b.rupees - a.rupees).slice(0, 3).map(({ rupees: _, ...one }) => one),
    chapters: drafts.map(({ news: _, steps: _steps, ...chapter }): Chapter => chapter),
    steps: drafts.flatMap(({ steps = [] }) => steps).sort((a, b) => Number(b.urgent ?? 0) - Number(a.urgent ?? 0) || (b.rupees ?? 0) - (a.rupees ?? 0)).slice(0, MOST_STEPS),
  };
}
export type OwnerReport = ReturnType<typeof ownerReport>;

/** The next Monday, or the next first of a month, at 8 in the morning. */
export function nextReport(every: 'week' | 'month', now: number): number {
  for (let ahead = 0; ; ahead++) {
    const date = istDate(now, ahead);
    const time = Date.parse(`${date}T08:00:00+05:30`);
    if (time > now && (every === 'week' ? weekday(date) === 1 : date.endsWith('-01'))) return time;
  }
}

/** The report as plain words, for an email. */
export function asText({ from, to, note, top, chapters, steps }: OwnerReport): string {
  const list = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
  return [
    `Your shop from ${dayWord(from)} to ${dayWord(to, { day: 'numeric', month: 'long', year: 'numeric' })}. ${note}`.trim(),
    `The most important\n${list(top.map(({ text }) => text))}`,
    ...chapters.map(({ title, text }) => `${title}\n${list(text)}`),
    `What to do next\n${steps.map(({ text, why, rupees: value, how }, index) => `${index + 1}. ${text}. ${why}${value ? ` About ${rupees(value)}. ${how}` : ''}`).join('\n')}`,
  ].join('\n\n');
}
