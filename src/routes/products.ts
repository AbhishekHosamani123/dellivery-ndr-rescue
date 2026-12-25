/** The merchant's products with their photos, reviews, health and texts, and ideas for stock and prices. */

import { Hono, type Context } from 'hono';
import { body, loadProducts, shop, whole, type App, type Ops, type Words } from '../http.ts';
import { productById } from '../catalogue.ts';
import { MOST, PHOTO_SIZES, photoProblem, photoType, readProduct } from '../product-input.ts';
import { LANGUAGES, TONES, type ManyChange, type Tone, type WriterLanguage } from '../product-rules.ts';
import type { NewPhoto } from '../products.ts';
import { may } from '../roles.ts';
import type { ProductChange } from '../shop.ts';
import { writeCopy } from '../writer.ts';

export const products = new Hono<Ops>();
export const productsPublic = new Hono<App>();

const idOf = (c: Context) => c.req.param('id')!;
/** The order team packs orders. It sees no cost, and nothing that is calculated from it. */
const seesProfit = (c: Context<Ops>) => may(c.get('actor').role, 'GET', '/money');
const numbers = (value: unknown) => (Array.isArray(value) ? value.filter((one): one is number => Number.isInteger(one)).slice(0, 1000) : []);

// Products

products.get('/products', async (c) => {
  const [list, sold, ratings] = await Promise.all([shop(c.env).products(), shop(c.env).sold(), shop(c.env).ratings()]);
  return c.json(list.map(({ cost, ...product }) => ({ ...product, cost: seesProfit(c) ? cost : undefined, sold: sold[product.id] ?? 0, rating: ratings[product.id]?.average ?? null, reviews: ratings[product.id]?.count ?? 0 })));
});

products.get('/products/:id', async (c) => {
  const page = await shop(c.env).productPage(idOf(c));
  if (!page) return c.json({ error: 'No such product.' }, 404);
  return c.json(seesProfit(c) ? page : { ...page, product: { ...page.product, cost: undefined }, health: null });
});

const bytesOf = (text: unknown) => {
  try {
    return Uint8Array.from(atob(String(text)), (letter) => letter.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
};

/** Each one is the place of a photo to keep, or a new picture in both sizes. Returns the problem as text. */
function readPhotos(value: unknown): (number | NewPhoto)[] | string {
  if (!Array.isArray(value) || value.length > MOST.photos) return `A product can have ${MOST.photos} photos at most.`;
  const photos: (number | NewPhoto)[] = [];
  for (const photo of value) {
    if (Number.isInteger(photo)) {
      photos.push(photo);
      continue;
    }
    const [large, small] = PHOTO_SIZES.map((size) => bytesOf(photo?.[size]));
    const problem = photoProblem(large) ?? photoProblem(small);
    if (problem) return problem;
    photos.push({ 800: large.buffer, 400: small.buffer });
  }
  return photos;
}

products.post('/products', async (c) => {
  const sent = await body(c);
  const [product, photos] = [readProduct(sent), readPhotos(sent.photos)];
  if (typeof product === 'string') return c.json({ error: product }, 400);
  if (typeof photos === 'string') return c.json({ error: photos }, 400);
  return c.json({ id: await shop(c.env).addProduct(product, photos.filter((photo) => typeof photo !== 'number')) }, 201);
});

products.put('/products/:id/details', async (c) => {
  const sent = await body(c);
  const [product, photos] = [readProduct(sent), readPhotos(sent.photos)];
  if (typeof product === 'string') return c.json({ error: product }, 400);
  if (typeof photos === 'string') return c.json({ error: photos }, 400);
  return (await shop(c.env).editProduct(idOf(c), product, photos)) ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

/** `idea` is set when the merchant took a suggestion, so that we can show later what it brought. */
products.put('/products/:id', async (c) => {
  const { price, stock, cost, hidden, idea } = await c.req.json<ProductChange & { idea?: boolean }>().catch(() => ({}) as ProductChange & { idea?: boolean });
  if (price !== undefined && !whole(price, 1, 100_000)) return c.json({ error: 'The price must be a whole number from 1 to 1,00,000.' }, 400);
  if (cost !== undefined && !whole(cost, 0, 100_000)) return c.json({ error: 'The cost must be a whole number from 0 to 1,00,000.' }, 400);
  if (stock !== undefined && !whole(stock, 0, 10_000)) return c.json({ error: 'The stock must be a whole number from 0 to 10,000.' }, 400);
  if (hidden === false && (await loadProducts(c.env)).some(({ id, photos }) => id === idOf(c) && !photos)) return c.json({ error: 'Add a photo first. Then you can put it on sale.' }, 409);
  const saved = await shop(c.env).changeProduct(idOf(c), { price, stock, cost, hidden: hidden === undefined ? undefined : !!hidden }, idea ? 'idea' : 'merchant');
  return saved ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

products.delete('/products/:id', async (c) =>
  (await shop(c.env).deleteProduct(idOf(c))) ? c.json({ ok: true }) : c.json({ error: 'You can only delete a product that you added and that nobody ordered yet. Take it off sale instead.' }, 409));

products.post('/products/bulk', async (c) => {
  const { ids, percent, nine, add, stock, hidden } = await body(c);
  const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  if (!list.length) return c.json({ error: 'Choose at least one product.' }, 400);
  if (percent !== undefined && !whole(percent, -90, 100)) return c.json({ error: 'The price can change by a whole number from -90% to 100%.' }, 400);
  if (add !== undefined && !whole(add, -10_000, 10_000)) return c.json({ error: 'You can add 10,000 pieces at most.' }, 400);
  if (stock !== undefined && !whole(stock, 0, 10_000)) return c.json({ error: 'The stock must be a whole number from 0 to 10,000.' }, 400);
  const change = { percent, add, stock, nine: nine === true, hidden: typeof hidden === 'boolean' ? hidden : undefined } as ManyChange;
  return c.json(await shop(c.env).changeMany(list, change));
});

products.post('/products/undo', async (c) => {
  const problem = await shop(c.env).undoAll(numbers((await body(c)).ids));
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

products.post('/products/import', async (c) => {
  const { text } = await body(c);
  if (typeof text !== 'string' || text.length > 500_000) return c.json({ error: 'This file is too large. Please split it.' }, 400);
  const result = await shop(c.env).importProducts(text);
  return typeof result === 'string' ? c.json({ error: result }, 400) : c.json(result);
});

// Reviews

products.get('/reviews', async (c) => c.json((await shop(c.env).allReviews()).map(({ who, ...review }) => review)));

products.post('/reviews/:id', async (c) => {
  await shop(c.env).hideReview(Number(idOf(c)), (await body(c)).hidden === true);
  return c.json({ ok: true });
});

products.post('/reviews/:id/answer', async (c) => {
  const { text } = await body(c);
  if (typeof text !== 'string' || text.trim().length > 400) return c.json({ error: 'Write an answer of 400 letters at most.' }, 400);
  return (await shop(c.env).answerReview(Number(idOf(c)), text.trim())) ? c.json({ ok: true }) : c.json({ error: 'No such review.' }, 404);
});

// Health and ideas

products.get('/product-health', async (c) => c.json(await shop(c.env).productHealth()));

products.get('/ideas', async (c) => c.json(await shop(c.env).ideas()));

products.post('/ideas', async (c) => {
  const { kind, product } = await body(c);
  return (await shop(c.env).useIdea(String(kind), String(product))) ? c.json({ ok: true }) : c.json({ error: 'This idea no longer fits. The stock or sales have changed.' }, 409);
});

products.post('/ideas/:id/undo', async (c) => {
  const problem = await shop(c.env).undo(Number(idOf(c)));
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

// The AI writer

products.get('/product-texts', async (c) => c.json(await shop(c.env).texts()));

products.post('/product-texts/:id', async (c) => {
  const { tone, language } = (await body(c)) as { tone?: Tone; language?: WriterLanguage };
  if (!tone || !(tone in TONES) || !language || !(language in LANGUAGES)) return c.json({ error: 'Choose a tone and a language.' }, 400);
  const facts = await shop(c.env).writerFacts(idOf(c));
  if (!facts) return c.json({ error: 'No such product.' }, 404);
  const copy = await writeCopy(c.env.AI, facts.product, facts.reviews, { tone, language, not: facts.not }).catch(() => null);
  if (!copy) return c.json({ error: 'The AI is busy. Please try again in a minute.' }, 502);
  if (typeof copy === 'string') return c.json({ error: `We did not keep this text. ${copy} Please try again.` }, 502);
  await shop(c.env).suggestText(idOf(c), copy, tone, language);
  return c.json(copy);
});

products.put('/product-texts/:id', async (c) => {
  const sent = await body(c);
  const [name, about] = [sent.name, sent.about].map((value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''));
  if (name.length < 3 || name.length > MOST.name) return c.json({ error: `Give the product a name of 3 to ${MOST.name} letters.` }, 400);
  if (about.length < 10 || about.length > MOST.about) return c.json({ error: `Describe it in 10 to ${MOST.about} letters.` }, 400);
  return (await shop(c.env).useText(idOf(c), { name, about })) ? c.json({ ok: true }) : c.json({ error: 'No such product.' }, 404);
});

products.post('/product-texts/:id/undo', async (c) => ((await shop(c.env).undoText(idOf(c))) ? c.json({ ok: true }) : c.json({ error: 'There is no older text.' }, 409)));

// Bought together

products.get('/together', async (c) => c.json(await shop(c.env).together()));

products.put('/together', async (c) => {
  const { a, b, shown } = await body(c);
  return (await shop(c.env).choosePair(String(a), String(b), shown === true)) ? c.json({ ok: true }) : c.json({ error: 'Choose two different products.' }, 400);
});

// Open to everyone

productsPublic.get('/api/shop/together/:id', async (c) => c.json({ ids: await shop(c.env).partners(idOf(c)) }));

const NO_PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><path fill="#eef1f6" d="M0 0h80v80H0z"/><path fill="none" stroke="#9aa5b8" stroke-width="2.5" stroke-linejoin="round" d="M24 30h7l3-5h12l3 5h7v24H24z"/><circle cx="40" cy="41" r="6.5" fill="none" stroke="#9aa5b8" stroke-width="2.5"/></svg>';

/** Photos that the merchant added. The fixed products have files, and those are served before a request comes here. */
productsPublic.get('/photos/:file', async (c) => {
  const [, id, view = '1', size] = c.req.param('file').match(/^(.+?)(?:-([2-4]))?-(400|800)\.webp$/) ?? [];
  const photo = id && (await shop(c.env).photo(id, Number(view), Number(size)));
  if (!photo) return c.notFound();
  if (!photo.data) return c.body(NO_PHOTO, 200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
  return c.body(photo.data, 200, { 'Content-Type': photoType(new Uint8Array(photo.data))!, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' });
});

// The activity log

const nameOf = (id: unknown) => productById(String(id))?.name ?? 'a product';
const rupees = (amount: unknown) => `₹${Number(amount).toLocaleString('en-IN')}`;
export const productsWords: Words = {
  products: ({ method, id, what, body: { name, ids, price, cost, stock, hidden } }) => {
    if (id === 'bulk') return [`Changed ${(ids as string[]).length === 1 ? nameOf((ids as string[])[0]) : `${(ids as string[]).length} products at once`}`, 'products'];
    if (id === 'import') return ['Imported products from a file', 'products'];
    if (id === 'undo') return ['Undid a change of products', 'products'];
    if (method === 'POST') return [`Added the product ${String(name).trim()}`, 'products'];
    if (method === 'DELETE') return ['Deleted a product that nobody had ordered', 'products'];
    if (what === 'details') return [`Changed the page of ${String(name).trim()}`, `products/${id}`];
    const parts = [price !== undefined && `price ${rupees(price)}`, cost !== undefined && `cost ${rupees(cost)}`, stock !== undefined && `stock ${stock}`, hidden !== undefined && (hidden ? 'off sale' : 'on sale')].filter(Boolean);
    return [`Changed ${nameOf(id)}: ${parts.join(', ')}`, `products/${id}`];
  },
  reviews: ({ what, body: { hidden, text } }) => [what === 'answer' ? (text ? 'Answered a review' : 'Took back an answer to a review') : hidden ? 'Hid a review' : 'Showed a review again', 'reviews'],
  'product-texts': ({ method, id, what }) => (method === 'PUT' ? [`Changed the text of ${nameOf(id)}`, 'products/writer'] : what === 'undo' ? [`Brought back the old text of ${nameOf(id)}`, 'products/writer'] : null),
  together: ({ body: { a, b, shown } }) => [`${shown ? 'Shows' : 'No longer shows'} ${nameOf(a)} and ${nameOf(b)} together`, 'products/together'],
};
