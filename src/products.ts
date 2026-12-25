/** Products that the merchant adds, their photos and texts, what shoppers wrote about them, and ideas for stock and prices. */

import { productById } from './catalogue.ts';
import type { Env } from './desk.ts';
import { ideas, type Idea } from './growth.ts';
import type { ShopOrder } from './orders.ts';
import { Stock } from './stock.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, product TEXT, who TEXT, stars INTEGER, text TEXT, at INTEGER, hidden INTEGER DEFAULT 0, UNIQUE (product, who));
CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY, at INTEGER, kind TEXT, product TEXT, was INTEGER, became INTEGER, undone INTEGER DEFAULT 0);
`;

export class Products extends Stock {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
  }

  // Reviews

  /** Only someone whose order arrived may review a product, once. Sending it again changes it, and no stars deletes it. Returns the problem as text, or null. */
  review(who: string, product: string, stars: number, text: string): string | null {
    if (!this.mayReview(who, product)) return 'You can review a product after it was delivered to you.';
    if (!this.allow('visit')) return 'Too many visitors right now. Please try later.';
    if (!stars) this.sql.exec('DELETE FROM reviews WHERE product = ? AND who = ?', product, who);
    else this.sql.exec('INSERT INTO reviews (product, who, stars, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (product, who) DO UPDATE SET stars = excluded.stars, text = excluded.text, at = excluded.at', product, who, stars, text, Date.now());
    return null;
  }

  private mayReview = (who: string, product: string) => this.rows(`SELECT data FROM orders WHERE sample = 0 AND status = 'delivered'`)
    .map((row) => JSON.parse(row.data as string) as ShopOrder).some((order) => order.customer === who && order.lines.some(({ id }) => id === product));

  reviews(product: string, who: string) {
    const list = this.rows('SELECT * FROM reviews WHERE product = ? AND hidden = 0 ORDER BY at DESC LIMIT 50', product)
      .map((row) => ({ stars: row.stars as number, text: row.text as string, at: row.at as number, mine: row.who === who }));
    return { list, average: list.length ? list.reduce((sum, { stars }) => sum + stars, 0) / list.length : 0, may: this.mayReview(who, product) };
  }

  allReviews() {
    return this.rows('SELECT * FROM reviews ORDER BY at DESC LIMIT 100').map((row) => ({ id: row.id as number, product: row.product as string, name: productById(row.product as string)?.name ?? '', stars: row.stars as number, text: row.text as string, at: row.at as number, hidden: !!row.hidden }));
  }

  hideReview(id: number, hidden: boolean): void {
    this.sql.exec('UPDATE reviews SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
  }

  // Ideas for stock and prices, with undo

  ideas() {
    return {
      ideas: ideas(this.products(), this.sold()),
      done: this.rows('SELECT * FROM changes ORDER BY id DESC LIMIT 20').map((row) => ({ id: row.id as number, at: row.at as number, kind: row.kind as Idea['kind'], name: productById(row.product as string)?.name ?? '', product: row.product as string, was: row.was as number, became: row.became as number, undone: !!row.undone })),
    };
  }

  useIdea(kind: string, product: string): boolean {
    const idea = ideas(this.products(), this.sold()).find((one) => one.kind === kind && one.product === product);
    if (!idea) return false;
    this.changeProduct(product, { [idea.kind]: idea.then });
    this.sql.exec('INSERT INTO changes (at, kind, product, was, became) VALUES (?, ?, ?, ?, ?)', Date.now(), kind, product, idea.now, idea.then);
    return true;
  }

  /** Returns the problem as text, or null. */
  undo(id: number): string | null {
    const change = this.rows('SELECT * FROM changes WHERE id = ? AND undone = 0', id)[0];
    if (!change) return 'This change was undone already.';
    const product = this.products().find((one) => one.id === change.product)!;
    if (change.kind === 'price') {
      if (product.price !== change.became) return 'The price was changed again after this. Please set it on the Products page.';
      this.changeProduct(product.id, { price: change.was as number });
    } else this.changeProduct(product.id, { stock: Math.max(0, product.stock - ((change.became as number) - (change.was as number))) }); // Pieces sold since then stay sold.
    this.sql.exec('UPDATE changes SET undone = 1 WHERE id = ?', id);
    return null;
  }
}
