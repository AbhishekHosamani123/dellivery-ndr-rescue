/** Stock, restocking, profit, returns, orders by city, and why sales changed. This file only reads and writes. The rules are in restock.ts, stocklog.ts, parcels.ts, profit.ts and dip.ts. */

import { productById, type CartLine } from './catalogue.ts';
import { daysStart, istDate, type Span } from './dates.ts';
import type { Env } from './desk.ts';
import { averagePrices, movers, salesChange, verdict } from './dip.ts';
import { Inbox } from './inbox.ts';
import type { ShopOrder } from './orders.ts';
import { cityDetail, cityName, cityRows, returnsReport } from './parcels.ts';
import { COSTS, everyHundred, helps, returnLoss, statement, type Costs } from './profit.ts';
import { addDays, advice, bandOf, demand, HALF, lookBack, plan, RULE, SEEN_DAYS, weekPattern, type Rule, type StockRow } from './restock.ts';
import { DAY, LOW_STOCK, type Checkout, type Discount, type LiveProduct } from './shop.ts';
import { shelves, type HistoryRow, type Move, type ShelfDay } from './stocklog.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS stock_rules (product TEXT PRIMARY KEY, lead INTEGER, safety INTEGER);
CREATE TABLE IF NOT EXISTS stock_orders (id INTEGER PRIMARY KEY, at INTEGER, product TEXT, pieces INTEGER, due TEXT, arrived INTEGER);
CREATE TABLE IF NOT EXISTS no_cash (city TEXT PRIMARY KEY);
`;
/** For how many days an order should last, until the merchant chooses. */
const COVER = 45;
const LOG_ROWS = 300;
const ON_THE_WAY = ['new', 'packed', 'shipped', 'failed'];

/** How many days have passed since the last day of a report. */
const daysAfter = (end: number) => Math.round((daysStart(1) - daysStart(1, end)) / DAY);

export class Stock extends Inbox {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    if (!this.get('stock_log')) this.set('stock_log', String(this.rows('SELECT MIN(at) AS at FROM stock_moves')[0].at ?? Date.now()));
  }

  // Stock

  /** What each product sold and had in stock on each of the last days. A product's days begin when it was added, or with the shop's first order. */
  private shelves(days: number, products: LiveProduct[]): Record<string, ShelfDay[]> {
    const orders = this.ordersSince(daysStart(days));
    const moves = this.rows('SELECT * FROM stock_moves WHERE at >= ? ORDER BY id', daysStart(days)) as unknown as Move[];
    const began = this.ordersSince(0)[0]?.at ?? Date.now();
    const added = new Map(this.rows('SELECT id, at FROM own_products').map((row) => [row.id as string, row.at as number]));
    const first = (id: string) => Math.min(added.get(id)!, ...moves.filter(({ product }) => product === id).map(({ at }) => at), ...orders.filter(({ lines }) => lines.some((line) => line.id === id)).map(({ at }) => at));
    const today = istDate(Date.now());
    return shelves(
      products.map(({ id, stock, own }) => ({ id, stock, from: istDate(own ? first(id) : began) })), orders,
      { since: Number(this.get('stock_log')), moves }, Array.from({ length: days }, (_, index) => addDays(today, index - days + 1)), LOW_STOCK,
    );
  }

  /** Tells every open dashboard when someone bought the last piece. Demo orders take nothing from the stock. */
  protected override placed(order: ShopOrder): void {
    super.placed(order);
    if (!order.to) return;
    for (const { id, name, stock } of this.products()) if (!stock && order.lines.some((line) => line.id === id)) this.tell({ title: `${name} is sold out`, detail: 'See how many to order.', link: `stock/plan/${id}`, tone: 'bad' });
  }

  /** Every product with its pace, the day it runs out, and one next step. */
  private plans(cover: number, days = SEEN_DAYS + HALF) {
    const products = this.products();
    const shelf = this.shelves(days, products);
    const today = istDate(Date.now());
    const perDate = new Map<string, number>();
    for (const { date, sold } of Object.values(shelf).flatMap((list) => list.slice(-SEEN_DAYS))) perDate.set(date, (perDate.get(date) ?? 0) + sold);
    const week = weekPattern([...perDate].map(([date, sold]) => ({ date, sold })));
    const rules = new Map(this.rows('SELECT * FROM stock_rules').map((row) => [row.product as string, { lead: row.lead as number, safety: row.safety as number }]));
    const coming = this.coming();
    const rows = products.map(({ id, name, kind, price, cost, stock, hidden }): StockRow => {
      const item = { stock, price, cost, coming: coming.filter(({ product }) => product === id), ...demand(shelf[id]), ...(rules.get(id) ?? RULE) };
      const { left, ...steps } = plan(item, week, today, cover);
      const sold = (last: number) => shelf[id].slice(-last).reduce((sum, day) => sum + day.sold, 0);
      return { id, name, kind, hidden, ...item, ...steps, known: rules.has(id), sold7: sold(7), sold30: sold(30), band: bandOf(stock, steps.days), advice: advice(item, steps) };
    });
    return { today, week, shelf, rows };
  }

  stock() {
    const { rows } = this.plans(COVER);
    const worth = (list: typeof rows, by: 'cost' | 'price') => list.reduce((sum, row) => sum + row.stock * row[by], 0);
    const slow = rows.filter(({ need }) => need === 'much');
    const onSale = rows.filter(({ hidden }) => !hidden);
    return {
      samples: this.samplesOn(), rows,
      totals: {
        pieces: rows.reduce((sum, row) => sum + row.stock, 0), cost: worth(rows, 'cost'), price: worth(rows, 'price'),
        soon: onSale.filter(({ stock, days }) => stock && days !== null && days <= 14).length, out: onSale.filter(({ stock }) => !stock).length,
        slow: slow.length, stuck: worth(slow, 'cost'),
      },
    };
  }

  /** `cover` is for how many days new stock should last. */
  stockPlan(cover: number) {
    const { today, week, shelf, rows } = this.plans(cover);
    const complete = Object.values(shelf).filter((days) => days.length === SEEN_DAYS + HALF);
    return { samples: this.samplesOn(), today, cover, week, rows: rows.filter(({ hidden }) => !hidden), check: complete.length ? lookBack(complete) : null, coming: this.coming().map((one) => ({ ...one, name: productById(one.product)!.name })) };
  }

  /** The supplier's days and the safety days, for one product or for all. */
  setStockRule(product: string, { lead, safety }: Rule, all: boolean): boolean {
    const ids = this.products().map(({ id }) => id);
    if (!ids.includes(product)) return false;
    for (const id of all ? ids : [product]) this.sql.exec('INSERT OR REPLACE INTO stock_rules VALUES (?, ?, ?)', id, lead, safety);
    return true;
  }

  /** What was ordered and has not arrived yet. A product can be deleted while its pieces are on the way. */
  private coming = () => this.rows('SELECT id, at, product, pieces, due FROM stock_orders WHERE arrived IS NULL AND product IN (SELECT id FROM products) ORDER BY due, id')
    .map((row) => ({ id: row.id as number, at: row.at as number, product: row.product as string, pieces: row.pieces as number, due: row.due as string }));

  orderStock(lines: { id: string; pieces: number }[], due: string): boolean {
    const ids = this.products().map(({ id }) => id);
    if (lines.some(({ id }) => !ids.includes(id))) return false;
    for (const { id, pieces } of lines) this.sql.exec('INSERT INTO stock_orders (at, product, pieces, due) VALUES (?, ?, ?, ?)', Date.now(), id, pieces, due);
    return true;
  }

  /** Adds the pieces to the stock. `pieces` is set when not as many came as were ordered. */
  stockArrived(id: number, pieces?: number): boolean {
    const order = this.coming().find((one) => one.id === id);
    if (!order) return false;
    const { stock } = this.products().find((product) => product.id === order.product)!;
    this.changeProduct(order.product, { stock: stock + (pieces ?? order.pieces) });
    this.sql.exec(`UPDATE stock_moves SET why = 'arrived' WHERE id = (SELECT MAX(id) FROM stock_moves)`);
    this.sql.exec('UPDATE stock_orders SET arrived = ?, pieces = ? WHERE id = ?', Date.now(), pieces ?? order.pieces, id);
    return true;
  }

  cancelStock(id: number): boolean {
    return this.sql.exec('DELETE FROM stock_orders WHERE id = ? AND arrived IS NULL', id).rowsWritten > 0;
  }

  stockHistory({ days, now }: Span) {
    const later = daysAfter(now);
    const { rows, shelf } = this.plans(COVER, Math.max(days + later, SEEN_DAYS + HALF));
    return {
      samples: this.samplesOn(), today: istDate(now), since: istDate(Number(this.get('stock_log'))),
      rows: rows.map(({ id, name, hidden, price, stock, perDay }): HistoryRow => {
        const list = shelf[id].slice(0, shelf[id].length - later).slice(-days);
        const out = list.filter((day) => day.out).length;
        return {
          id, name, hidden, stock, out, low: list.filter((day) => day.low && !day.out).length, lostPieces: out * perDay, lost: Math.round(out * perDay * price),
          levels: list.map((day) => (day.out ? 'o' : day.low ? 'l' : 'i')).join(''), left: list.map((day) => day.stock), sold: list.map((day) => day.sold),
        };
      }),
      log: (this.rows('SELECT * FROM stock_moves WHERE at >= ? AND at <= ? ORDER BY id DESC LIMIT ?', daysStart(days, now), now, LOG_ROWS) as unknown as Move[]).map((move) => ({ ...move, name: productById(move.product)?.name ?? '' })),
    };
  }

  // Money

  /** This time, and the same number of days before it. Both end at the same time of day, so a day that is not over does not look like a fall. */
  private periods({ days, now }: Span): [ShopOrder[], ShopOrder[]] {
    const start = daysStart(days, now);
    const orders = this.ordersSince(start - days * DAY).map((order) => ({ ...order, city: cityName(order.city) }));
    return [orders.filter(({ at }) => at >= start && at <= now), orders.filter(({ at }) => at < now - days * DAY)];
  }

  protected costs = (): Costs => JSON.parse(this.get('costs') ?? JSON.stringify(COSTS)) as Costs;

  setCosts(costs: Costs): void {
    this.set('costs', JSON.stringify(costs));
  }

  money(span: Span) {
    const { days } = span;
    const [now, old] = this.periods(span);
    const [products, costs] = [this.products(), this.costs()];
    const [current, before] = [statement(now, products, costs, days), statement(old, products, costs, days)];
    const was = <Row extends { profit: number }>(row: Row, rows: Row[], same: (one: Row) => boolean) => ({ ...row, profitBefore: rows.find(same)?.profit ?? 0 });
    return {
      total: current.total, before: before.total, cities: current.cities,
      products: current.products.map((row) => was(row, before.products, ({ id }) => id === row.id)), kinds: current.kinds.map((row) => was(row, before.kinds, ({ id }) => id === row.id)),
      hundred: everyHundred(current.total), helps: helps(now, products, costs, current), costs, /** The merchant has not typed the costs yet. */ guessed: !this.get('costs'), samples: this.samplesOn(),
    };
  }

  // Cities and returns

  cities(span: Span) {
    const off = new Set(this.rows('SELECT city FROM no_cash').map(({ city }) => city));
    return { samples: this.samplesOn(), rows: cityRows(...this.periods(span)).map((row) => ({ ...row, noCash: off.has(row.city) })) };
  }

  /** `reasons` says why deliveries failed, by tracking number. */
  city(name: string, span: Span, reasons: Record<string, string>) {
    const city = cityName(name);
    const { products, ...rest } = cityDetail(this.periods(span)[0].filter((order) => order.city === city), reasons);
    return { city, ...rest, products: products.map((row) => ({ ...row, name: productById(row.id)!.name })) };
  }

  /** True when shoppers in this city should pay before the parcel is sent. */
  noCash(city: string): boolean {
    return this.rows('SELECT 1 FROM no_cash WHERE city = ?', cityName(city)).length > 0;
  }

  /** The shop's page hides the cash choice too, but only this check counts. */
  override placeOrder(lines: CartLine[], who?: string, coupon?: Discount, details?: Checkout, visitor?: string): ShopOrder | string {
    if (details && !details.paid && this.noCash(details.city)) return `Cash on delivery is not possible in ${cityName(details.city)}. Please choose “Pay now”.`;
    return super.placeOrder(lines, who, coupon, details, visitor);
  }

  setNoCash(city: string, on: boolean): void {
    this.sql.exec(on ? 'INSERT OR IGNORE INTO no_cash VALUES (?)' : 'DELETE FROM no_cash WHERE city = ?', cityName(city));
  }

  returns(span: Span, reasons: Record<string, string>) {
    const [now, old] = this.periods(span);
    const [cost, costs] = [new Map(this.products().map((product) => [product.id, product.cost])), this.costs()];
    const lossOf = (order: ShopOrder) => returnLoss(order, (id) => cost.get(id)!, costs);
    const { products, savings, ...report } = returnsReport(now, reasons, lossOf);
    const name = (id: string) => productById(id)!.name;
    return {
      ...report, products: products.map((row) => ({ ...row, name: name(row.id) })), savings: savings.map((one) => ({ ...one, name: one.kind === 'product' ? name(one.id) : one.id })),
      before: returnsReport(old, reasons, lossOf).total, noCash: this.rows('SELECT city FROM no_cash').map(({ city }) => city as string), samples: this.samplesOn(),
    };
  }

  // Why sales changed

  dip(span: Span) {
    const { days, now: end } = span;
    const later = daysAfter(end);
    const [now, before] = this.periods(span);
    const [products, costs] = [this.products(), this.costs()];
    const shelf = Object.fromEntries(Object.entries(this.shelves(days * 2 + later, products)).map(([id, list]) => [id, list.slice(0, list.length - later)]));
    const [prices, pricesBefore] = [averagePrices(now), averagePrices(before)];
    const views = this.events(days * 2 + later).filter(({ kind, at }) => kind === 'view' && at <= end);
    /** Both times can only be compared when views were already counted at the start of the first one. */
    const counted = views.length > 0 && views[0].at < end - days * 1.8 * DAY;
    const seen = (id: string, from: number, to: number) => views.filter(({ product, at }) => product === id && at >= from && at < to).length;
    const middle = end - days * DAY;
    const change = salesChange(now, before);
    const rows = movers(statement(now, products, costs, days).products, statement(before, products, costs, days).products, Object.fromEntries(products.map(({ id }) => [id, {
      price: [pricesBefore[id] ?? 0, prices[id] ?? 0], out: [shelf[id].slice(0, -days), shelf[id].slice(-days)].map((list) => list.filter(({ out }) => out).length) as [number, number],
      views: counted ? [seen(id, 0, middle), seen(id, middle, Infinity)] : null,
    }])), days);
    return {
      ...change, verdict: verdict(change, days), movers: rows, daily: this.overview(span).days, samples: this.samplesOn(),
      onTheWay: now.filter(({ status }) => ON_THE_WAY.includes(status)).length, /** Set while views cannot be compared yet. */ viewsSince: counted ? null : istDate(views[0]?.at ?? Date.now()),
    };
  }
}
