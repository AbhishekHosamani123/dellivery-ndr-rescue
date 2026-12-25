/** Products that the merchant adds, their photos and texts, what shoppers wrote about them, and ideas for stock and prices. */

import { PRODUCTS, productById, type Product } from './catalogue.ts';
import { daysStart, istDate } from './dates.ts';
import type { Env } from './desk.ts';
import { groupOf, MOST, PHOTO_SIZES, readFile, type ProductInput } from './product-input.ts';
import { afterChange, complaintIn, healthOf, ideaFor, isSame, isStrong, outcomeOf, pageOf, pairsIn, partnersOf, usualOf, worthOf, type Choice, type Copy, type Facts, type ManyChange, type Pair, type Tone, type WriterLanguage } from './product-rules.ts';
import { sampleReviews } from './sample-reviews.ts';
import { DAY, type ProductChange } from './shop.ts';
import { Stock } from './stock.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, product TEXT, who TEXT, stars INTEGER, text TEXT, at INTEGER, hidden INTEGER DEFAULT 0, UNIQUE (product, who));
CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY, at INTEGER, kind TEXT, product TEXT, was INTEGER, became INTEGER, undone INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS photos (product TEXT, view INTEGER, size INTEGER, data BLOB, PRIMARY KEY (product, view, size));
CREATE TABLE IF NOT EXISTS texts (product TEXT PRIMARY KEY, name TEXT, about TEXT, tone TEXT, language TEXT, at INTEGER, old_name TEXT, old_about TEXT);
CREATE TABLE IF NOT EXISTS pairs (a TEXT, b TEXT, shown INTEGER, PRIMARY KEY (a, b));
`;
/** Columns that came later, so that a shop from before gets them too. */
const LATER = [['reviews', 'sample INTEGER DEFAULT 0'], ['reviews', 'answer TEXT'], ['changes', `source TEXT DEFAULT 'idea'`], ['changes', 'old_price INTEGER']];

/** Change this when the sample reviews change, so that old ones are made again. */
const SAMPLE_REVIEWS = '2';
export type NewPhoto = Record<(typeof PHOTO_SIZES)[number], ArrayBuffer>;
/** A sold-out product counts as often viewed from this many visitors in 30 days on. */
const OFTEN = 10;

type ChangeKind = 'price' | 'stock' | 'hidden';
/** Changes with one click on an idea are followed for 14 days. */
type Source = 'merchant' | 'idea';

export class Products extends Stock {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(SCHEMA);
    for (const [table, column] of LATER) {
      if (!this.rows(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = '${column.split(' ')[0]}'`).length) this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
    }
    this.products(); // Every part of the shop can now find the names of the merchant's own products.
  }

  // The merchant's own products

  addProduct({ price, was, cost, stock, ...words }: ProductInput, photos: NewPhoto[] = []): string {
    const id = `own-${crypto.randomUUID().slice(0, 8)}`;
    this.sql.exec('INSERT INTO products (id, price, was, stock, cost) VALUES (?, ?, ?, ?, ?)', id, price, was, stock, cost);
    this.saveProduct({ id, group: groupOf(words.kind), price, was, photos: 0, ...words }, photos);
    return id;
  }

  /** Changes everything but the stock, which moves while the form is open. A number in `photos` keeps the photo that had this place. */
  editProduct(id: string, { price, was, cost, stock: _, ...words }: ProductInput, photos: (number | NewPhoto)[]): boolean {
    if (!this.changeProduct(id, { price, cost })) return false;
    this.sql.exec('UPDATE products SET was = ? WHERE id = ?', was, id);
    this.saveProduct({ ...productById(id)!, ...words, group: groupOf(words.kind) }, photos);
    return true;
  }

  /** Without a photo a product is taken off sale. */
  private saveProduct(product: Product, photos: (number | NewPhoto)[]): void {
    const files = PRODUCTS.find(({ id }) => id === product.id)?.photos ?? 0; // Photos that came with the shop are files. They stay first.
    const old = new Map(this.rows('SELECT * FROM photos WHERE product = ?', product.id).map((row) => [`${row.view}-${row.size}`, row.data]));
    const kept = photos.filter((photo) => typeof photo !== 'number' || old.has(`${photo}-800`)).slice(0, MOST.photos - files);
    this.sql.exec('DELETE FROM photos WHERE product = ?', product.id);
    kept.forEach((photo, index) => {
      for (const size of PHOTO_SIZES) this.sql.exec('INSERT INTO photos VALUES (?, ?, ?, ?)', product.id, files + index + 1, size, typeof photo === 'number' ? old.get(`${photo}-${size}`)! : photo[size]);
    });
    if (!files && !kept.length) this.sql.exec('UPDATE products SET hidden = 1 WHERE id = ?', product.id);
    this.keepWords({ ...product, photos: files + kept.length });
  }

  /** `own_products` holds the whole product, because the catalogue reads it as one. */
  private keepWords(product: Product): void {
    this.sql.exec('INSERT INTO own_products VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data', product.id, JSON.stringify(product), Date.now());
    this.products();
  }

  /** Null means that there is no such product. `data` is missing while the product has no photo there. */
  photo(product: string, view: number, size: number): { data?: ArrayBuffer } | null {
    const data = this.rows('SELECT data FROM photos WHERE product = ? AND view = ? AND size = ?', product, view, size)[0]?.data as ArrayBuffer | undefined;
    return data || this.products().some(({ id }) => id === product) ? { data } : null;
  }

  /** Adds the good rows of a file. Returns the problem with the whole file as text. */
  importProducts(text: string): { added: number; refused: number } | string {
    const rows = readFile(text, this.products().map(({ name }) => name));
    if (typeof rows === 'string') return rows;
    const added = rows.flatMap(({ product }) => (product ? this.addProduct(product) : []));
    return { added: added.length, refused: rows.length - added.length };
  }

  /** Orders and offers need their product, so it can only be deleted before the first one. */
  private mayDelete = (id: string) => id.startsWith('own-') && !this.ordersSince(0).some(({ lines }) => lines.some((line) => line.id === id)) && !this.rows('SELECT 1 FROM offers WHERE product = ? LIMIT 1', id).length;

  deleteProduct(id: string): boolean {
    if (!this.mayDelete(id)) return false;
    for (const table of ['own_products', 'products']) this.sql.exec(`DELETE FROM ${table} WHERE id = ?`, id);
    for (const table of ['photos', 'texts', 'reviews', 'changes', 'stock_moves', 'views']) this.sql.exec(`DELETE FROM ${table} WHERE product = ?`, id);
    this.sql.exec('DELETE FROM pairs WHERE a = ? OR b = ?', id, id);
    this.products();
    return true;
  }

  // Changes to price, stock and sale, with undo

  /** Also writes down what it was before. */
  override changeProduct(id: string, change: ProductChange, source: Source = 'merchant'): boolean {
    const old = this.products().find((product) => product.id === id);
    if (!old) return false;
    for (const kind of ['price', 'stock', 'hidden'] as const) {
      const became = change[kind];
      if (became !== undefined && became !== old[kind]) this.sql.exec('INSERT INTO changes (at, kind, product, was, became, source, old_price) VALUES (?, ?, ?, ?, ?, ?, ?)', Date.now(), kind, id, Number(old[kind]), Number(became), source, old.was);
    }
    return super.changeProduct(id, change);
  }

  /** Returns the numbers of the changes, so that all of them can be taken back together. */
  changeMany(ids: string[], change: ManyChange): { products: number; changes: number[] } {
    const last = this.rows('SELECT COALESCE(MAX(id), 0) AS id FROM changes')[0].id as number;
    for (const product of this.products().filter(({ id }) => ids.includes(id))) {
      const { hidden, ...rest } = afterChange(product, change);
      this.changeProduct(product.id, { ...rest, hidden: hidden || !product.photos }); // Nothing goes on sale without a photo.
    }
    const made = this.rows('SELECT id, product FROM changes WHERE id > ?', last);
    return { products: new Set(made.map(({ product }) => product)).size, changes: made.map(({ id }) => id as number) };
  }

  /** Returns the problem as text, or null. */
  undo(id: number): string | null {
    const change = this.rows('SELECT * FROM changes WHERE id = ? AND undone = 0', id)[0];
    if (!change) return 'This change was undone already.';
    const [kind, was, became] = [change.kind as ChangeKind, change.was as number, change.became as number];
    const product = this.products().find((one) => one.id === change.product)!;
    if (kind !== 'stock' && Number(product[kind]) !== became) return `${product.name} was changed again after this. Please set it on its own page.`;
    super.changeProduct(product.id, kind === 'price' ? { price: was } : kind === 'hidden' ? { hidden: !!was } : { stock: Math.max(0, product.stock - (became - was)) }); // Pieces sold since then stay sold.
    // A higher price also raised the old price. If it stayed, the shop would show a discount that never was.
    if (kind === 'price') this.sql.exec('UPDATE products SET was = COALESCE(?, was) WHERE id = ? AND was = ?', change.old_price, product.id, became);
    this.sql.exec('UPDATE changes SET undone = 1 WHERE id = ?', id);
    return null;
  }

  /** Takes back every change that still can be. Returns the first problem as text, or null. */
  undoAll(ids: number[]): string | null {
    return ids.map((id) => this.undo(id)).find(Boolean) ?? null;
  }

  // Reviews

  /** Only someone whose order arrived may review a product, once. Sending it again changes it, and no stars deletes it. Returns the problem as text, or null. */
  review(who: string, product: string, stars: number, text: string): string | null {
    if (!this.mayReview(who, product)) return 'You can review a product after it was delivered to you.';
    if (!this.allow('visit')) return 'Too many visitors right now. Please try later.';
    const isNew = !this.rows('SELECT 1 FROM reviews WHERE product = ? AND who = ?', product, who).length;
    if (!stars) this.sql.exec('DELETE FROM reviews WHERE product = ? AND who = ?', product, who);
    else this.sql.exec('INSERT INTO reviews (product, who, stars, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (product, who) DO UPDATE SET stars = excluded.stars, text = excluded.text, at = excluded.at', product, who, stars, text, Date.now());
    if (isNew && stars) this.tell({ title: `New review: ${stars} ${stars === 1 ? 'star' : 'stars'}`, detail: productById(product)!.name, link: 'reviews', tone: stars <= 3 ? 'warn' : 'good' });
    return null;
  }

  private mayReview = (who: string, product: string) => this.ordersSince(0).some(({ sample, status, customer, lines }) => !sample && status === 'delivered' && customer === who && lines.some(({ id }) => id === product));

  /** Every review, newest first. The first call writes the sample reviews. */
  allReviews() {
    if (this.samplesOn() && this.get('reviews_made') !== SAMPLE_REVIEWS) {
      this.sql.exec('DELETE FROM reviews WHERE sample = 1');
      for (const { product, who, stars, text, at } of sampleReviews(this.ordersSince(0), PRODUCTS, Date.now())) this.sql.exec('INSERT OR IGNORE INTO reviews (product, who, stars, text, at, sample) VALUES (?, ?, ?, ?, ?, 1)', product, who, stars, text, at);
      this.set('reviews_made', SAMPLE_REVIEWS);
    }
    return this.rows('SELECT * FROM reviews WHERE sample <= ? ORDER BY at DESC', this.samplesOn() ? 1 : 0).map((row) => ({
      id: row.id as number, product: row.product as string, name: productById(row.product as string)?.name ?? '', stars: row.stars as number, text: row.text as string, at: row.at as number,
      hidden: !!row.hidden, sample: !!row.sample, answer: row.answer as string | null, who: row.who as string,
    }));
  }

  /** What a shopper sees. `stars[0]` is how many gave 1 star, and `stars[4]` how many gave 5. */
  reviews(product: string, who: string) {
    const all = this.allReviews().filter((one) => one.product === product && !one.hidden);
    return {
      list: all.slice(0, 50).map(({ stars, text, at, sample, answer, who: writer }) => ({ stars, text, at, mine: writer === who, sample, answer })),
      average: averageOf(all), count: all.length, stars: [1, 2, 3, 4, 5].map((stars) => all.filter((one) => one.stars === stars).length), may: this.mayReview(who, product),
    };
  }

  /** The average and the number of reviews, for every product that has some. */
  ratings(): Record<string, { average: number; count: number }> {
    const lists: Record<string, { stars: number }[]> = {};
    for (const { hidden, product, stars } of this.allReviews()) if (!hidden) (lists[product] ??= []).push({ stars });
    return Object.fromEntries(Object.entries(lists).map(([product, list]) => [product, { average: averageOf(list), count: list.length }]));
  }

  hideReview(id: number, hidden: boolean): void {
    this.sql.exec('UPDATE reviews SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
  }

  /** The shop shows it below the review. An empty text takes it away. */
  answerReview(id: number, text: string): boolean {
    return this.sql.exec('UPDATE reviews SET answer = ? WHERE id = ? RETURNING id', text || null, id).toArray().length > 0;
  }

  // Health

  /** Sales, returns, reviews and visitors of every product. */
  private facts(): Facts[] {
    const now = Date.now();
    const orders = this.ordersSince(now - 90 * DAY);
    const events = this.events(30);
    const reviews = this.allReviews().filter(({ hidden }) => !hidden);
    const twoWeeks = now - 14 * DAY;
    const fresh = new Set(this.rows(`SELECT id FROM own_products WHERE id LIKE 'own-%' AND at > ? UNION SELECT product FROM changes WHERE kind = 'price' AND undone = 0 AND at > ?`, twoWeeks, twoWeeks).map(({ id }) => id));
    return this.products().map((product) => {
      const mine = orders.filter(({ lines }) => lines.some(({ id }) => id === product.id));
      const pieces = (from: number, to: number) => mine.filter(({ at, status }) => at >= now - from * DAY && at < now - to * DAY && status !== 'returned' && status !== 'cancelled')
        .reduce((sum, { lines }) => sum + lines.reduce((all, line) => all + (line.id === product.id ? line.qty : 0), 0), 0);
      const people = (kind: string) => new Set(events.filter((event) => event.kind === kind && event.product === product.id).map(({ who }) => who)).size;
      const written = reviews.filter((one) => one.product === product.id);
      const returned = mine.filter(({ status }) => status === 'returned').length;
      return {
        product, sold: pieces(30, 0), before: pieces(60, 30), quarter: pieces(90, 0), returned, ended: returned + mine.filter(({ status }) => status === 'delivered').length,
        rating: averageOf(written), reviews: written.length, complaint: complaintIn(written), viewers: people('view'), buyers: people('order'), fresh: fresh.has(product.id),
      };
    });
  }

  /** A score and the next step for every product on sale, and what is sold out but still gets attention. */
  productHealth() {
    const all = this.facts();
    const onSale = all.filter(({ product }) => !product.hidden);
    const usual = usualOf(onSale);
    const offers = new Map(this.rows(`SELECT o.product, COUNT(*) AS people FROM offers o JOIN campaigns c ON c.id = o.campaign WHERE c.status IN ('planned', 'running') AND c.ends > ? GROUP BY o.product`, Date.now()).map((row) => [row.product as string, row.people as number]));
    return {
      samples: this.samplesOn(),
      rows: onSale.map((one) => ({ id: one.product.id, name: one.product.name, kind: one.product.kind, stock: one.product.stock, ...healthOf(one, usual) })).sort((a, b) => (b.step?.gain ?? -1) - (a.step?.gain ?? -1) || a.score - b.score),
      missed: all.filter(({ product, viewers }) => (product.hidden || !product.stock) && (offers.has(product.id) || viewers >= OFTEN))
        .map(({ product: { id, name, hidden }, viewers, quarter }) => ({ id, name, hidden, viewers, offers: offers.get(id) ?? 0, add: Math.max(1, Math.ceil(quarter / 2)) })),
    };
  }

  /** Everything about one product, for its page in the dashboard. */
  productPage(id: string) {
    const all = this.facts();
    const facts = all.find(({ product }) => product.id === id);
    if (!facts) return null;
    const { complaint, product, ...figures } = facts;
    const start = daysStart(91);
    const weeks = Array.from({ length: 13 }, (_, index) => ({ from: istDate(start, index * 7), pieces: 0, sales: 0 }));
    for (const { at, status, lines, subtotal, discount = 0 } of this.ordersSince(start)) {
      if (status === 'returned' || status === 'cancelled') continue;
      const week = weeks[Math.floor((at - start) / (7 * DAY))];
      for (const line of lines.filter((one) => one.id === id)) {
        week.pieces += line.qty;
        week.sales += line.qty * line.price * (1 - discount / (subtotal || 1));
      }
    }
    return {
      product, ...figures, weeks, samples: this.samplesOn(), mayDelete: this.mayDelete(id),
      health: product.hidden ? null : healthOf(facts, usualOf(all.filter((one) => !one.product.hidden))),
      ownPhotos: this.rows('SELECT view FROM photos WHERE product = ? AND size = 400 ORDER BY view', id).map(({ view }) => view as number),
      written: this.allReviews().filter((one) => one.product === id).slice(0, 5).map(({ who, ...one }) => one),
      moves: this.rows('SELECT * FROM stock_moves WHERE product = ? ORDER BY id DESC LIMIT 12', id).map((row) => ({ id: row.id as number, at: row.at as number, change: row.change as number, stock: row.stock as number, why: row.why as string })),
      prices: this.rows(`SELECT * FROM changes WHERE product = ? AND kind = 'price' ORDER BY id DESC LIMIT 12`, id).map((row) => ({ id: row.id as number, at: row.at as number, was: row.was as number, became: row.became as number, undone: !!row.undone })),
    };
  }

  // Ideas for stock and prices

  /** Each idea with what it could bring, and what earlier ones brought. */
  ideas() {
    const facts = this.facts();
    const usual = usualOf(facts.filter(({ product }) => !product.hidden));
    const now = Date.now();
    const done = this.rows(`SELECT * FROM changes WHERE source = 'idea' ORDER BY id DESC LIMIT 20`);
    const orders = done.length ? this.ordersSince((done.at(-1)!.at as number) - 14 * DAY) : [];
    return {
      samples: this.samplesOn(),
      ideas: facts.flatMap((one) => {
        const idea = ideaFor(one);
        return idea ? { ...idea, ...worthOf(idea, one, usual), tied: one.product.stock * one.product.cost } : [];
      }).sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0)),
      done: done.map((row) => ({
        id: row.id as number, at: row.at as number, kind: row.kind as ChangeKind, name: productById(row.product as string)!.name, product: row.product as string, was: row.was as number, became: row.became as number,
        undone: !!row.undone, outcome: outcomeOf({ at: row.at as number, product: row.product as string }, orders, now),
      })),
    };
  }

  /** Works out the idea again, because stock and sales may have changed since it was shown. */
  useIdea(kind: string, product: string): boolean {
    const facts = this.facts().find((one) => one.product.id === product);
    const idea = facts && ideaFor(facts);
    return idea?.kind === kind && this.changeProduct(product, { [idea.kind]: idea.then }, 'idea');
  }

  // The AI writer

  /** Every product with its text, what the page lacks, and a suggestion that waits. `samples` says that some reviews are made up. */
  texts() {
    const saved = new Map(this.rows('SELECT * FROM texts').map((row) => [row.product as string, row]));
    const reviews = this.allReviews().filter(({ hidden }) => !hidden);
    const list = this.products().map((product) => {
      const { id, name, about, hidden } = product;
      const row = saved.get(id);
      return {
        id, name, about, hidden, page: pageOf(product), complaint: complaintIn(reviews.filter((one) => one.product === id)),
        suggestion: row?.name ? { name: row.name as string, about: row.about as string, tone: row.tone as Tone, language: row.language as WriterLanguage } : null,
        old: row?.old_name ? { name: row.old_name as string, about: row.old_about as string } : null,
      };
    });
    return { samples: reviews.some(({ sample }) => sample), list };
  }

  /** What the writer may know: the product, its reviews and the last suggestion. */
  writerFacts(id: string): { product: Product; reviews: { stars: number; text: string }[]; not: Copy | null } | null {
    if (!this.products().some((product) => product.id === id)) return null;
    const row = this.rows('SELECT name, about FROM texts WHERE product = ? AND name IS NOT NULL', id)[0];
    return { product: productById(id)!, reviews: this.reviews(id, '').list.map(({ stars, text }) => ({ stars, text })), not: row ? { name: row.name as string, about: row.about as string } : null };
  }

  suggestText(id: string, { name, about }: Copy, tone: Tone, language: WriterLanguage): void {
    this.sql.exec('INSERT INTO texts (product, name, about, tone, language, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (product) DO UPDATE SET name = excluded.name, about = excluded.about, tone = excluded.tone, language = excluded.language, at = excluded.at', id, name, about, tone, language, Date.now());
  }

  /** Puts a name and text in the shop, and keeps the old ones. */
  useText(id: string, { name, about }: Copy): boolean {
    if (!this.products().some((product) => product.id === id)) return false;
    const old = productById(id)!;
    this.sql.exec('INSERT INTO texts (product, old_name, old_about, at) VALUES (?, ?, ?, ?) ON CONFLICT (product) DO UPDATE SET name = NULL, about = NULL, old_name = excluded.old_name, old_about = excluded.old_about', id, old.name, old.about, Date.now());
    this.keepWords({ ...old, name, about });
    return true;
  }

  undoText(id: string): boolean {
    const row = this.rows('SELECT old_name, old_about FROM texts WHERE product = ? AND old_name IS NOT NULL', id)[0];
    if (!row || !this.products().some((product) => product.id === id)) return false;
    this.keepWords({ ...productById(id)!, name: row.old_name as string, about: row.old_about as string });
    this.sql.exec('UPDATE texts SET old_name = NULL, old_about = NULL WHERE product = ?', id);
    return true;
  }

  // Bought together

  private choices = (): Choice[] => this.rows('SELECT * FROM pairs').map((row) => ({ a: row.a as string, b: row.b as string, shown: !!row.shown }));

  /** Strong pairs, and the ones the merchant made. */
  together() {
    const { baskets, pairs } = pairsIn(this.ordersSince(0));
    const choices = this.choices();
    const strong = pairs.filter(isStrong);
    const own = choices.filter((choice) => choice.shown && !strong.some((pair) => isSame(pair, choice)));
    return {
      baskets, samples: this.samplesOn(), products: this.products().map(({ id, name, price, hidden, stock }) => ({ id, name, price, ready: !hidden && stock > 0 })),
      pairs: [
        ...own.map(({ a, b }) => ({ ...(pairs.find((pair) => isSame(pair, { a, b })) ?? { a, b, times: 0, lift: 0 }), shown: true, own: true })),
        ...strong.map((pair) => ({ ...pair, shown: choices.find((choice) => isSame(choice, pair))?.shown ?? true, own: false })),
      ],
    };
  }

  /** Shows a pair in the shop, or hides it. A pair that the merchant made himself is forgotten when he hides it. */
  choosePair(one: string, other: string, shown: boolean): boolean {
    const [a, b] = [one, other].sort();
    const known = new Set(this.products().map(({ id }) => id));
    if (a === b || !known.has(a) || !known.has(b)) return false;
    if (shown || pairsIn(this.ordersSince(0)).pairs.some((pair) => isStrong(pair) && isSame(pair, { a, b }))) this.sql.exec('INSERT OR REPLACE INTO pairs VALUES (?, ?, ?)', a, b, shown ? 1 : 0);
    else this.sql.exec('DELETE FROM pairs WHERE a = ? AND b = ?', a, b);
    return true;
  }

  /** What the shop shows beside a product. Counting the pairs reads every order, so the result is kept for ten minutes. */
  private counted = { at: 0, pairs: [] as Pair[] };
  partners(id: string): string[] {
    if (Date.now() - this.counted.at > 600_000) this.counted = { at: Date.now(), pairs: pairsIn(this.ordersSince(0)).pairs };
    return partnersOf(id, this.choices(), this.counted.pairs, new Set(this.products().filter(({ hidden, stock }) => !hidden && stock).map((product) => product.id)));
  }
}

const averageOf = (list: { stars: number }[]) => (list.length ? list.reduce((sum, { stars }) => sum + stars, 0) / list.length : 0);
