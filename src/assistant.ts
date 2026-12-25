/**
 * The shop's assistant. Rules hear the message (intent.ts), do easy commands at once and collect the facts. For what needs
 * thinking, the language model chooses and finds the words, and its answer is checked (salesperson.ts). When the model
 * fails or is slow, the shopper gets the answer by rule.
 */

import { findProducts, FREE_SHIPPING_FROM, MAX_QTY, priceCart, sizeFor, sizeGuide, sizesOf, type CartLine, type Kind, type Product } from './catalogue.ts';
import { languageOf, mentions, readCount, readIntent, readMeasure, readQuantity, readSize, type Intent, type Scene } from './intent.ts';
import { describeNeeds, fits, hasColour, isWish, readNeeds, remember, type Needs } from './needs.ts';
import type { OrderStatus } from './orders.ts';
import { maxTokens, percentOff, prompt, readAnswer, type Brief, type Rating, type Review } from './salesperson.ts';
import { PHRASES, rupees, type Phrases } from './sentences.ts';
import type { LiveProduct } from './shop.ts';
import type { Language } from './understand.ts';

/** What the last answer asked for: a size, or which product. */
export interface Waiting { do: 'add' | 'remove'; id?: string; qty: number; /** The size that we suggested. */ size?: string }

/** One message of the conversation, as the browser keeps it and sends it back. */
export interface Turn {
  mine: boolean;
  text: string;
  /** The page that was open, such as "p/linen-shirt". */
  page: string;
  /** The products that the answer showed, in their order. */
  ids: string[];
  /** The product that the answer was about. */
  about?: string;
  /** Everything that the shopper is looking for so far, in plain words. */
  wish?: string;
  waiting?: Waiting;
}
export interface Question { text: string; page: string; cart: CartLine[]; chat: Turn[] }

/** What the assistant may see and use of the shop. */
export interface Store {
  products: LiveProduct[];
  reviews: (id: string) => Promise<Review[]>;
  /** The shopper's own orders, the newest first. */
  orders: () => Promise<{ id: string; status: OrderStatus }[]>;
  offer: () => Promise<{ product: string; code: string; percent: number } | null>;
  /** The language model. Null when it fails or may not be used now. */
  ask: (system: string, user: string, maxTokens: number) => Promise<string | null>;
  /** Tells the shopper what is done right now, and with which products. */
  step: (text: string, ids?: string[]) => void;
}

/** At most one for each answer. The browser does it, because the cart is in the browser. */
export type Action =
  | { do: 'add' | 'quantity'; id: string; size?: string; qty: number }
  | { do: 'remove'; id: string; size?: string }
  | { do: 'clear' }
  | { do: 'coupon'; code: string }
  | { do: 'open'; page: string };
export interface Card { id: string; why?: string; stars?: number; reviews?: number }
export interface Table { ids: string[]; rows: { label: string; cells: string[]; best?: number }[] }
export interface Answer {
  text: string;
  language: Language;
  cards: Card[];
  next: string[];
  about?: string;
  wish?: string;
  waiting?: Waiting;
  action?: Action;
  table?: Table;
  quotes?: Review[];
  link?: { text: string; page: string };
  /** What was read for this answer, and whether the model wrote it. */
  products: number;
  reviews: number;
  model: boolean;
}

interface Talk extends Scene {
  text: string;
  language: Language;
  say: Phrases;
  page: string;
  chat: Turn[];
  store: Store;
  /** Everything on sale. */
  products: LiveProduct[];
  needs: Needs;
  here?: LiveProduct;
  /** What the last answer was about, or else the open page. */
  about?: LiveProduct;
  /** For each thing that the text names, the products it can mean. */
  meant: LiveProduct[][];
  /** The text names something to change that is not in the cart. */
  notInCart: boolean;
  /** The last list on the screen. */
  list: LiveProduct[];
  cart: { product: LiveProduct; qty: number; size?: string }[];
  asked?: Waiting;
  /** How many reviews were read for this answer. */
  read: number;
}

const KINDS: Kind[] = ['shirt', 't-shirt', 'jeans', 'jacket', 'dress', 'sneaker', 'formal-shoe', 'bag', 'watch'];
const GROUPS: Product['group'][] = ['clothing', 'footwear', 'accessories'];
/** A list page says what the shopper is looking at, before they typed anything. */
function needsOfPage(page: string): Needs {
  const [place, what = ''] = page.split(/\/(.*)/);
  if (place === 'search') return readNeeds(what);
  if (place !== 'c') return {};
  if (KINDS.includes(what as Kind)) return { kinds: [what as Kind] };
  if (GROUPS.includes(what as Product['group'])) return { group: what as Product['group'] };
  return what === 'men' || what === 'women' ? { gender: what } : {};
}

function listen({ text, page, cart, chat }: Question, store: Store): Talk {
  const products = store.products.filter(({ hidden }) => !hidden);
  const byId = (id?: string) => products.find((product) => product.id === id);
  const known = (ids: string[]) => ids.flatMap((id) => byId(id) ?? []);
  const last = chat.findLast(({ mine }) => !mine);
  const moved = last?.page !== page;
  const open = byId(page.replace(/^p\//, ''));
  const about = (moved ? open ?? byId(last?.about) : byId(last?.about) ?? open) ?? (last?.ids.length === 1 ? byId(last.ids[0]) : undefined);
  const lists = chat.filter(({ ids }) => ids.length);
  const list = known((lists.findLast(({ ids }) => ids.length > 1) ?? lists.at(-1))?.ids ?? []);
  const now = readNeeds(text);
  const lines = cart.flatMap(({ id, qty, size }) => { const product = byId(id); return product ? [{ product, qty, size }] : []; });

  const asked = last?.waiting;
  const changesCart = asked?.do === 'remove' || ['remove', 'quantity'].includes(readIntent(text, { now, named: 0, shown: 0 }));
  const pool = changesCart ? { shown: asked?.do === 'remove' ? list : lines.map(({ product }) => product), all: [] } : { shown: list, all: products };
  const meant = mentions(text, { ...pool, here: about });
  const notInCart = changesCart && !meant.length && mentions(text, { shown: [], all: products }).length > 0;
  const clear = meant.filter((one) => one.length === 1);
  const waitingFor = byId(asked?.id);
  const language = languageOf(text) ?? chat.filter(({ mine }) => mine).map((turn) => languageOf(turn.text)).findLast(Boolean) ?? 'en';
  return {
    text, language, say: PHRASES[language], page, chat, store, products, now, list, meant, notInCart, about, asked, read: 0, cart: lines,
    needs: [readNeeds(last?.wish ?? ''), moved ? needsOfPage(page) : {}, now].reduce(remember),
    here: clear[0]?.[0] ?? (notInCart ? undefined : about), named: clear.length, shown: list.length,
    waiting: asked && { do: asked.do, sizes: waitingFor && sizesOf(waitingFor), offered: !!asked.size },
  };
}

const answer = (talk: Talk, text: string, rest: Partial<Answer> = {}): Answer =>
  ({ text, language: talk.language, cards: [], next: [], wish: talk.chat.findLast(({ mine }) => !mine)?.wish, products: 0, reviews: talk.read, model: false, ...rest });

/** Short facts by rule */

const stars = (average: number) => String(Number(average.toFixed(1)));
const count = ({ list }: Rating) => list.length;
const card = ({ id }: Product, rating?: Rating, why?: string): Card => ({ id, why, ...(rating && count(rating) && { stars: Number(stars(rating.average)), reviews: count(rating) }) });
const suits = ({ occasions }: Product, needs: Needs) => needs.occasions?.filter((one) => occasions?.includes(one)) ?? [];

async function rate(talk: Talk, products: Product[]): Promise<Map<string, Rating>> {
  const lists = await Promise.all(products.map(({ id }) => talk.store.reviews(id)));
  talk.read = lists.flat().length;
  if (talk.read) talk.store.step(talk.say.read(talk.read), products.filter((_, i) => lists[i].length).map(({ id }) => id));
  return new Map(products.map(({ id }, i) => [id, { list: lists[i], average: lists[i].reduce((sum, one) => sum + one.stars, 0) / (lists[i].length || 1) }]));
}

function reasonsFor({ say, needs }: Talk, product: LiveProduct, list: LiveProduct[], rating?: Rating): string[] {
  const [occasion] = suits(product, needs);
  return [
    occasion && say.suits(say.occasions[occasion]),
    rating && count(rating) && rating.average >= 4 && say.stars(stars(rating.average), count(rating)),
    list.length > 1 && list.every(({ price }) => product.price <= price) && say.lowest,
    percentOff(product) >= 30 && say.off(percentOff(product)),
  ].filter((one) => typeof one === 'string');
}

function drawbackOf({ say }: Talk, product: LiveProduct, list: LiveProduct[], rating: Rating): string | undefined {
  const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
  if (cheapest.price < product.price) return say.dearer(cheapest.name, rupees(product.price - cheapest.price));
  if (product.stock <= 5) return say.few(product.stock);
  return count(rating) ? (product.material ? undefined : say.noMaterial) : say.noReview;
}

/** Takes one of each kind in turn, so that "something for a wedding" does not become five shirts. */
function varied(products: LiveProduct[], most: number): LiveProduct[] {
  const kinds = [...new Set(products.map(({ kind }) => kind))].map((kind) => products.filter((product) => product.kind === kind));
  return products.map((_, i) => kinds.flatMap((list) => list[i] ?? [])).flat().slice(0, most);
}

/** When nothing fits, gives up one wish after the other: first a little of the budget, then the colour, then the occasion. */
function closest(products: LiveProduct[], needs: Needs): LiveProduct[] {
  const anyLook = { colours: undefined, materials: undefined };
  const looser: Needs[] = [
    { ...needs, min: undefined, max: needs.max && needs.max * 1.5 }, { ...needs, ...anyLook }, { ...needs, occasions: undefined }, { ...needs, min: undefined, max: undefined },
    { ...needs, ...anyLook, occasions: undefined, min: undefined, max: undefined }, { kinds: needs.kinds, group: needs.group, without: needs.without },
  ];
  return looser.map((one) => findProducts(products, one)).find((found) => found.length) ?? [];
}

/** Asks the model to choose and to write. `byRule` is the answer when it fails, and gives what the model does not write. */
async function think(talk: Talk, ask: Pick<Brief, 'task' | 'products'> & Partial<Brief>, byRule: Answer): Promise<Answer> {
  const { store, language, needs, products } = talk;
  const cart = talk.cart.map(({ product, size, qty }) => `${product.name}${size ? ` ${size}` : ''} × ${qty}`).join(', ');
  const brief: Brief = { language, question: talk.text, earlier: talk.chat.slice(-4), needs, ratings: new Map(), cart, ...ask };
  const { system, user } = prompt(brief);
  const raw = await store.ask(system, user, maxTokens(language));
  const said = raw === null ? null : readAnswer(raw, brief);
  if (said?.action) return obey(talk, said.action, byRule);
  if (!said) return byRule;

  const cards = said.show.map(({ id, why }) => card(products.find((product) => product.id === id)!, brief.ratings.get(id), why ?? byRule.cards.find((one) => one.id === id)?.why));
  /** Only things that this assistant can answer. */
  const understood = (text: string) => {
    const now = readNeeds(text);
    const intent = readIntent(text, { now, here: talk.here ?? ask.products[0], named: 0, shown: cards.length });
    return intent !== 'other' && (intent !== 'find' || findProducts(products, now).length > 0);
  };
  const next = [...new Set([...said.next.filter(understood), ...byRule.next])];
  return { ...byRule, text: said.say, cards: byRule.table ? [] : cards.length ? cards : byRule.cards, next: next.slice(0, 4), model: true };
}

/** Finding and choosing */

async function find(talk: Talk): Promise<Answer> {
  const { store, say, needs, products } = talk;
  const inStock = products.filter(({ stock }) => stock > 0);
  store.step(say.look(products.length), inStock.filter((product) => fits(product, needs)).slice(0, 8).map(({ id }) => id));
  const known = needs.sort === 'rated' ? await rate(talk, inStock.filter((product) => fits(product, needs))) : null;
  const exact = findProducts(inStock, needs, known ? new Map([...known].map(([id, { average, list }]) => [id, list.length ? average : 0])) : undefined);
  const all = exact.length ? exact : closest(inStock, needs);
  const list = needs.sort ? all.slice(0, 8) : varied(all, 8);
  const wish = describeNeeds(needs);
  if (!list.length) return answer(talk, say.nothing(wish), { wish, products: products.length, next: [say.next.shirts, say.next.wedding, say.next.best] });

  const ratings = known ?? await rate(talk, list);
  const shown = list.slice(0, 4);
  const forBoth = !needs.gender && ['men', 'women'].every((gender) => list.some((product) => product.gender === gender));
  const { next } = say;
  const byRule = answer(talk, [exact.length ? say.found(shown.length, all.length) : `${say.nothing(wish)} ${say.closest}`, forBoth && say.whom].filter(Boolean).join(' '), {
    wish, products: products.length, cards: shown.map((product) => card(product, ratings.get(product.id), reasonsFor(talk, product, list, ratings.get(product.id))[0])),
    link: exact.length > 4 ? { text: say.seeAll(exact.length), page: `search/${wish}` } : undefined, about: list.length === 1 ? list[0].id : undefined,
    next: [forBoth && next.men, forBoth && next.women, list.length > 1 && next.best, list.length > 1 && next.compare, list.length === 1 && next.goes, !needs.max && list[0].price < 1000 && next.under(1000)].filter((one) => typeof one === 'string').slice(0, 4),
  });
  return think(talk, {
    products: list, ratings,
    task: `${exact.length ? 'Recommend the 2 to 4 of these products that suit the shopper best.' : `We have no ${wish}. Say so first, then offer the closest ones.`} Say why the first one is your choice.${forBoth ? ' Then ask if it is for a man or for a woman.' : ''}`,
  }, byRule);
}

async function best(talk: Talk): Promise<Answer> {
  const { store, say, now, needs, products, here } = talk;
  const inStock = (list: LiveProduct[]) => list.filter(({ stock }) => stock > 0);
  const asked = isWish(now) || !talk.list.length;
  const wanted = isWish(needs) ? findProducts(inStock(products), needs) : here ? inStock(products).filter(({ kind, gender }) => kind === here.kind && (gender === here.gender || gender === 'all')) : [];
  const list = (asked ? wanted : inStock(talk.list)).slice(0, 8);
  if (!list.length) return isWish(needs) ? find(talk) : answer(talk, say.hello, { next: [say.next.shirts, say.next.wedding, say.next.coupon] });
  if (list.length === 1) return aboutProduct(talk, list[0]);

  store.step(say.weigh(list.length), list.map(({ id }) => id));
  const ratings = await rate(talk, list);
  const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
  const points = (product: LiveProduct) => {
    const rating = ratings.get(product.id)!;
    return suits(product, needs).length * 3 + (count(rating) ? (rating.average - 3) * Math.min(count(rating), 4) : 0) + percentOff(product) / 20 + (2 * cheapest.price) / product.price;
  };
  const [pick, ...others] = list.toSorted((a, b) => points(b) - points(a));
  const reasons = reasonsFor(talk, pick, list, ratings.get(pick.id));
  const drawback = drawbackOf(talk, pick, list, ratings.get(pick.id)!);
  const second = cheapest === pick ? others[0] : cheapest;
  const thought = await think(talk, {
    products: list, ratings,
    task: 'Choose one product for this shopper. Give your reason from its purpose, price and reviews, and one honest drawback. If a cheaper one is almost as good, name it.',
  }, answer(talk, [say.best(pick.name), reasons.length && say.because(reasons.join(', ')), drawback && say.but(drawback)].filter(Boolean).join(' '), {
    wish: isWish(needs) ? describeNeeds(needs) : undefined, products: list.length, about: pick.id,
    cards: [card(pick, ratings.get(pick.id), reasons[0]), card(second, ratings.get(second.id), reasonsFor(talk, second, list, ratings.get(second.id)).at(-1))],
    next: [say.next.add, say.next.reviews, say.next.goes, say.next.compare],
  }));
  return { ...thought, about: thought.cards[0].id };
}

function tableOf({ say, needs }: Talk, list: LiveProduct[], ratings: Map<string, Rating>): Table {
  /** The place of the only best value. Equal values have no winner. */
  const winner = (values: number[]) => { const most = Math.max(...values); return most > 0 && values.filter((one) => one === most).length === 1 ? values.indexOf(most) : undefined; };
  const rated = list.map(({ id }) => ratings.get(id)!);
  const { label } = say;
  const rows: Table['rows'] = [
    { label: label.price, cells: list.map(({ price }) => rupees(price)), best: winner(list.map(({ price }) => 1 / price)) },
    { label: label.off, cells: list.map((product) => `${percentOff(product)}%`), best: winner(list.map(percentOff)) },
    { label: label.reviews, cells: rated.map((one) => (count(one) ? `★ ${stars(one.average)} (${count(one)})` : say.noneYet)), best: winner(rated.map((one) => (count(one) ? one.average : 0))) },
    { label: label.goodFor, cells: list.map(({ occasions = [] }) => occasions.slice(0, 3).map((one) => say.occasions[one]).join(', ') || say.notStated), best: winner(list.map((product) => suits(product, needs).length)) },
    { label: label.material, cells: list.map(({ material }) => material ?? say.notStated) },
    { label: label.colour, cells: list.map(({ colour }) => colour ?? say.notStated) },
    { label: label.stock, cells: list.map(({ stock }) => (stock > 5 ? say.inStock : say.few(stock))) },
  ];
  return { ids: list.map(({ id }) => id), rows };
}

async function compare(talk: Talk): Promise<Answer> {
  const { store, say, meant, here, products } = talk;
  const clear = meant.filter((one) => one.length === 1).flat();
  const near = here ? products.filter(({ kind }) => kind === here.kind).sort((a, b) => Math.abs(a.price - here.price) - Math.abs(b.price - here.price)) : [];
  const several = clear.length > 1 || (!clear.length && talk.list.length > 2);
  const list = [...new Set(clear.length > 1 ? clear : [...clear, ...(talk.about ? [talk.about] : []), ...talk.list, ...near])].slice(0, several ? 3 : 2);
  if (list.length < 2) return answer(talk, say.name, { next: [say.next.shirts, say.next.wedding] });
  store.step(say.weigh(list.length), list.map(({ id }) => id));
  const ratings = await rate(talk, list);
  const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
  return think(talk, {
    products: list, ratings,
    task: 'Compare these products in 2 sentences: say who should take which one, and why. The shopper also sees a table with all the facts, so do not list them.',
  }, answer(talk, `${say.sideBySide} ${say.costsLeast(cheapest.name)}`, {
    products: list.length, table: tableOf(talk, list, ratings), next: [...list.slice(0, 2).map(({ name }) => say.next.addName(name)), say.next.best, say.next.size],
  }));
}

/** About one product */

/** Runs a job for the product that is meant, or asks which one. */
const withProduct = (job: (talk: Talk, product: LiveProduct) => Answer | Promise<Answer>) => (talk: Talk): Answer | Promise<Answer> => {
  const unclear = talk.meant.find((one) => one.length > 1);
  if (talk.here && (talk.named || !unclear)) return job(talk, talk.here);
  const choice = unclear ?? talk.list;
  return choice.length ? answer(talk, talk.say.which, { cards: choice.slice(0, 4).map((product) => card(product)) }) : answer(talk, talk.say.name, { next: [talk.say.next.shirts, talk.say.next.wedding] });
};
/** The open product needs no card, because the page shows it already. */
const cardFor = ({ page }: Talk, product: LiveProduct, rating?: Rating): Card[] => (page === `p/${product.id}` ? [] : [card(product, rating)]);
const sizeOrAdd = ({ say }: Talk, product: Product) => (sizesOf(product).length ? say.next.size : say.next.add);

async function aboutProduct(talk: Talk, product: LiveProduct): Promise<Answer> {
  const { say } = talk;
  const ratings = await rate(talk, [product]);
  const { label } = say;
  const facts = [`${label.colour}: ${product.colour ?? say.notStated}`, `${label.material}: ${product.material ?? say.notStated}`, `${label.goodFor}: ${product.occasions?.map((one) => say.occasions[one]).join(', ') ?? say.notStated}`];
  return think(talk, {
    products: [product], ratings, reviewsOf: product.id, task: `Answer the question about the ${product.name}. If the facts and reviews do not say it, say that you do not know.`,
  }, answer(talk, `${product.name}, ${rupees(product.price)}. ${facts.join('. ')}.`, {
    products: 1, about: product.id, cards: cardFor(talk, product, ratings.get(product.id)), next: [sizeOrAdd(talk, product), say.next.goes, say.next.reviews, say.next.similar],
  }));
}
const about = withProduct(aboutProduct);

const reviews = withProduct(async (talk, product) => {
  const { say } = talk;
  const ratings = await rate(talk, [product]);
  const rating = ratings.get(product.id)!;
  const rest = { products: 1, about: product.id, cards: cardFor(talk, product, rating), next: [sizeOrAdd(talk, product), say.next.goes, say.next.similar] };
  if (!count(rating)) return answer(talk, say.noReviews(product.name), rest);
  const written = rating.list.filter(({ text }) => text).toSorted((a, b) => b.stars - a.stars);
  const quotes = written.length > 1 ? [written[0], written.at(-1)!] : written;
  return think(talk, {
    products: [product], ratings, reviewsOf: product.id, task: 'Sum up what the reviews say: first what people like, then what they do not like. Do not quote them, because the shopper sees two of them below.',
  }, answer(talk, say.reviews(product.name, count(rating), stars(rating.average)), { ...rest, quotes }));
});

function size(talk: Talk): Answer | Promise<Answer> {
  const { say, text, chat, here, products, needs } = talk;
  const now = readMeasure(text);
  /** Without a product, any one of the kind shows the same sizes. */
  const example = !here && !talk.meant.length ? talk.list[0] ?? products.find((one) => now?.part && sizeGuide(one)?.measure === now.part && (one.gender === (needs.gender ?? 'men') || one.gender === 'all')) : undefined;
  return withProduct((_, product) => {
    const guide = sizeGuide(product);
    const next = [say.next.goes, say.next.reviews];
    if (!guide) return answer(talk, say.noSizes(product.name), { about: product.id, products: 1, next: [say.next.add, ...next] });
    const earlier = chat.filter(({ mine }) => mine).map((turn) => readMeasure(turn.text)).findLast((one) => one?.part === guide.measure);
    const measure = now && (now.part ?? guide.measure) === guide.measure ? now : earlier;
    const [body, unit] = [say.body[guide.measure], say.unit[guide.unit]];
    const largest = guide.sizes.at(-1)!;
    if (example && measure) {
      const fit = sizeFor(guide, measure.value);
      return answer(talk, `${fit ? say.sizeFits(body, `${measure.value} ${unit}`, fit) : say.tooLarge(largest.size, `${largest.upTo} ${unit}`)} ${say.guide}`, { next: [say.next.best, say.next.shirts] });
    }
    const rest = { about: product.id, products: 1, cards: [card(product)] };
    const waiting: Waiting = { do: 'add', id: product.id, qty: 1 };
    if (!measure) return answer(talk, `${say.sizes(product.name, guide.sizes.map(({ size: one }) => one).join(', '))} ${say.measureFirst(body)}`, { ...rest, waiting, next });
    const fit = sizeFor(guide, measure.value);
    const words = fit ? say.sizeFits(body, `${measure.value} ${unit}`, fit) : say.tooLarge(largest.size, `${largest.upTo} ${unit}`);
    return answer(talk, `${words} ${say.guide}`, { ...rest, waiting: { ...waiting, size: fit }, next: [...(fit ? [say.next.addSize(fit)] : []), ...next] });
  })(example ? { ...talk, here: example } : talk);
}

const PAIRS: Record<Kind, Kind[]> = {
  shirt: ['jeans', 'formal-shoe', 'watch', 'sneaker', 'jacket'], 't-shirt': ['jeans', 'sneaker', 'jacket', 'bag', 'watch'], jeans: ['shirt', 'sneaker', 't-shirt', 'jacket', 'formal-shoe'],
  jacket: ['t-shirt', 'jeans', 'sneaker', 'formal-shoe', 'bag'], dress: ['bag', 'formal-shoe', 'watch', 'sneaker', 'jacket'], sneaker: ['jeans', 't-shirt', 'jacket', 'bag', 'shirt'],
  'formal-shoe': ['jeans', 'shirt', 'watch', 'bag', 'dress'], bag: ['dress', 'jeans', 'watch', 'formal-shoe', 'shirt'], watch: ['shirt', 'jacket', 'formal-shoe', 'jeans', 'dress'],
};
const goes = withProduct(async (talk, product) => {
  const { say, now, needs, products, store } = talk;
  store.step(say.look(products.length));
  const gender = product.gender === 'all' ? needs.gender : product.gender;
  const wanted = now.kinds?.filter((kind) => kind !== product.kind);
  const together = (other: LiveProduct) => other.occasions?.filter((one) => product.occasions?.includes(one)).length ?? 0;
  const fitting = products.filter((other) => other.stock > 0 && other.kind !== product.kind && fits(other, { gender, group: now.group === product.group ? undefined : now.group, kinds: wanted?.length ? wanted : undefined }))
    .sort((a, b) => PAIRS[product.kind].indexOf(a.kind) - PAIRS[product.kind].indexOf(b.kind) || together(b) - together(a));
  const list = varied(fitting.filter(({ kind }) => PAIRS[product.kind].includes(kind)), 8);
  if (!list.length) return others(false)(talk);
  const ratings = await rate(talk, list);
  return think(talk, {
    products: [product, ...list].slice(0, 8), ratings, task: `Choose 2 or 3 products that go well with the ${product.name} and say why, from their colours, materials and occasions. Do not show the ${product.name} itself.`,
  }, answer(talk, say.goes(product.name), { products: products.length, cards: list.slice(0, 3).map((one) => card(one, ratings.get(one.id))), next: [say.next.addName(list[0].name), say.next.cart, say.next.best] }));
});

/** Others like the one that is meant. `cheaper` keeps only those that cost less. */
const others = (cheaper: boolean) => async (talk: Talk): Promise<Answer> => {
  const { say, needs, products, store } = talk;
  const from = talk.here ?? talk.list.toSorted((a, b) => a.price - b.price)[0];
  const seen = new Set(talk.chat.flatMap(({ ids }) => ids));
  const { max, min } = talk.now;
  const near = (list: LiveProduct[]) => list.filter((one) => one.stock > 0 && one.id !== from.id && fits(one, { gender: needs.gender, without: needs.without, max, min }))
    .sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)) || suits(b, needs).length - suits(a, needs).length || Math.abs(a.price - from.price) - Math.abs(b.price - from.price));
  store.step(say.look(products.length));
  const same = products.filter(({ kind, gender }) => kind === from.kind && (from.gender === 'all' || gender === 'all' || gender === from.gender));
  const less = near(same.filter(({ price }) => price < from.price));
  const found = cheaper && less.length ? less : near(same);
  const list = (found.length ? found : near(products.filter(({ group }) => group === from.group))).slice(0, 6);
  const ratings = await rate(talk, list);
  const none = cheaper && !less.length;
  return think(talk, {
    products: [from, ...list], ratings,
    task: `${none ? `We have nothing like the ${from.name} for less. Say so, then offer the closest ones` : cheaper ? `The shopper finds the ${from.name} too expensive. Offer 2 or 3 that cost less` : `Offer 2 or 3 products that are similar to the ${from.name}`}, and say how they differ from it. Do not show the ${from.name} itself.`,
  }, answer(talk, none ? say.cheapest(from.name) : cheaper ? say.cheaper : say.similar(from.name), {
    wish: isWish(needs) ? describeNeeds(needs) : undefined, products: products.length, cards: list.slice(0, 3).map((one) => card(one, ratings.get(one.id), reasonsFor(talk, one, list, ratings.get(one.id))[0])), next: [say.next.best, say.next.compare, say.next.under(1000)],
  }));
};

/** "Do you have it in blue?" Each product has one colour, so this is always a question for another one. */
function colour(talk: Talk): Answer {
  const { say, now, needs, products } = talk;
  const from = talk.here!;
  const inColour = products.filter((one) => one.stock > 0 && one.id !== from.id && now.colours!.some((key) => hasColour(one, key)) && fits(one, { gender: from.gender === 'all' ? needs.gender : from.gender, max: needs.max }));
  const same = inColour.filter(({ kind }) => kind === from.kind);
  const list = (same.length ? same : inColour.filter(({ group }) => group === from.group)).slice(0, 3);
  return answer(talk, `${from.colour ? say.oneColour(from.name, from.colour) : say.noColourStated(from.name)} ${list.length ? say.inColour : say.noColour}`, {
    wish: describeNeeds({ ...needs, kinds: [from.kind], group: undefined }), products: products.length, cards: list.map((one) => card(one)), about: list.length === 1 ? list[0].id : from.id, next: [say.next.similar, say.next.goes, sizeOrAdd(talk, from)],
  });
}

/** The cart */

const inCart = ({ cart }: Talk, { id }: Product, size?: string) => cart.filter((line) => line.product.id === id && (!size || line.size === size)).reduce((sum, { qty }) => sum + qty, 0);
const totals = (lines: Talk['cart']) => priceCart(lines.map(({ product, qty, size: one }) => ({ id: product.id, qty, size: one })), lines.map(({ product }) => product));

function addProduct(talk: Talk, product: LiveProduct, size: string | undefined, qty: number): Answer {
  const { say, cart, products, chat } = talk;
  const { next } = say;
  if (!product.stock) {
    const like = products.filter(({ kind, stock, id }) => kind === product.kind && stock > 0 && id !== product.id).slice(0, 3);
    return answer(talk, `${say.soldOut(product.name)}${like.length ? ` ${say.similar(product.name)}` : ''}`, { cards: like.map((one) => card(one)), next: [next.similar, next.cart] });
  }
  const guide = sizeGuide(product);
  if (guide && !size) { // A size that they told us earlier is suggested, not taken.
    const measure = chat.filter(({ mine }) => mine).map((turn) => readMeasure(turn.text)).findLast((one) => one?.part === guide.measure);
    const known = measure ? sizeFor(guide, measure.value) : cart.find((line) => line.size && line.product.kind === product.kind)?.size;
    const words = measure && known ? ` ${say.sizeFits(say.body[guide.measure], `${measure.value} ${say.unit[guide.unit]}`, known)}` : '';
    return answer(talk, say.chooseSize(product.name) + words, { about: product.id, cards: [card(product)], waiting: { do: 'add', id: product.id, qty, size: known }, next: [...(known ? [next.addSize(known)] : []), next.size] });
  }
  const room = Math.min(product.stock - inCart(talk, product), MAX_QTY - inCart(talk, product, size));
  if (room < 1) return answer(talk, say.most(product.name, Math.min(product.stock, MAX_QTY)), { about: product.id, next: [next.cart, next.checkout] });
  const added = Math.min(qty, room);
  const before = totals(cart).subtotal;
  const left = Math.max(0, FREE_SHIPPING_FROM - before - product.price * added);
  const words = [say.added(product.name, size, added), added < qty && say.most(product.name, Math.min(product.stock, MAX_QTY)), before < FREE_SHIPPING_FROM && say.freeDelivery(left)];
  return answer(talk, words.filter(Boolean).join(' '), { about: product.id, action: { do: 'add', id: product.id, size, qty: added }, next: [next.goes, next.cart, next.checkout] });
}

function add(talk: Talk): Answer | Promise<Answer> {
  const { text, asked, meant, products, say } = talk;
  const waiting = asked?.do === 'add' ? products.find(({ id }) => id === asked.id) : undefined;
  const qty = Math.max(readCount(text), waiting ? asked!.qty : 1);
  const unclear = !talk.named && !waiting && meant.find((one) => one.length > 1);
  if (unclear) return answer(talk, say.which, { cards: unclear.slice(0, 4).map((product) => card(product)), waiting: { do: 'add', qty } });
  return withProduct((_, product) => {
    const sizes = sizesOf(product);
    const guide = sizeGuide(product);
    const measure = readMeasure(text);
    const size = readSize(text, sizes) ?? (guide && measure && (measure.part ?? guide.measure) === guide.measure ? sizeFor(guide, measure.value) : undefined) ?? (product === waiting ? asked!.size : undefined);
    const done = addProduct(talk, product, size, qty);
    const second = meant.filter((one) => one.length === 1)[1]?.[0];
    return second && second !== product ? { ...done, cards: [card(second)] } : done; // One action for each answer. The second product gets its own button.
  })(talk.named || !waiting ? talk : { ...talk, here: waiting, named: 1 });
}

/** The line of the cart that the text means. */
function lineFor(talk: Talk): Talk['cart'][number] | null {
  if (talk.notInCart) return null;
  const size = readSize(talk.text, ['S', 'M', 'L', 'XL', 'XXL', ...Array.from({ length: 40 }, (_, i) => String(i))]);
  const lines = talk.cart.filter(({ product }) => product === talk.here);
  return lines.find((line) => line.size === size) ?? lines.at(-1) ?? (talk.cart.length === 1 && !talk.meant.length ? talk.cart[0] : null);
}

function remove(talk: Talk): Answer {
  const { say, cart, meant } = talk;
  if (!cart.length) return answer(talk, say.empty);
  const unclear = !talk.named && meant.find((one) => one.length > 1);
  if (unclear) return answer(talk, say.which, { cards: unclear.map((product) => card(product)), waiting: { do: 'remove', qty: 1 } });
  const line = lineFor(talk);
  if (!line) return answer(talk, say.notInCart, { next: [say.next.cart] });
  return answer(talk, say.removed(line.product.name), { action: { do: 'remove', id: line.product.id, size: line.size }, next: [say.next.cart, say.next.similar, say.next.checkout] });
}

function quantity(talk: Talk): Answer | Promise<Answer> {
  const { say, text } = talk;
  const { to, more = 0 } = readQuantity(text)!;
  const line = lineFor(talk);
  if (!line) return talk.here ? addProduct(talk, talk.here, readSize(text, sizesOf(talk.here)), to ?? more) : answer(talk, talk.cart.length ? say.which : say.empty, { cards: talk.cart.slice(0, 4).map(({ product }) => card(product)) });
  const { product, size: one } = line;
  const wanted = to ?? line.qty + more;
  if (!wanted) return answer(talk, say.removed(product.name), { action: { do: 'remove', id: product.id, size: one }, next: [say.next.cart] });
  const most = Math.min(MAX_QTY, product.stock - (inCart(talk, product) - line.qty));
  const qty = Math.min(wanted, most);
  return answer(talk, `${qty < wanted ? `${say.most(product.name, most)} ` : ''}${say.changed(product.name, qty)}`, { about: product.id, action: { do: 'quantity', id: product.id, size: one, qty }, next: [say.next.cart, say.next.goes, say.next.checkout] });
}

const clear = (talk: Talk) => (talk.cart.length ? answer(talk, talk.say.cleared, { action: { do: 'clear' }, next: [talk.say.next.shirts, talk.say.next.wedding] }) : answer(talk, talk.say.empty));

function showCart(talk: Talk): Answer {
  const { say, cart } = talk;
  if (!cart.length) return answer(talk, say.empty, { next: [say.next.shirts, say.next.wedding, say.next.coupon] });
  const { subtotal, total } = totals(cart);
  const list = cart.map(({ product, size: one, qty }) => `${product.name}${one ? ` (${one})` : ''} × ${qty}`).join(', ');
  return answer(talk, `${say.cart(list, rupees(total))}${subtotal < FREE_SHIPPING_FROM ? ` ${say.freeDelivery(FREE_SHIPPING_FROM - subtotal)}` : ''}`, { link: { text: say.next.checkout, page: 'checkout' }, next: [say.next.coupon, say.next.checkout] });
}

const checkout = (talk: Talk) => (talk.cart.length ? answer(talk, talk.say.checkout(rupees(totals(talk.cart).total)), { action: { do: 'open', page: 'checkout' }, next: [talk.say.next.cart, talk.say.next.coupon, talk.say.next.delivery] }) : showCart(talk));

/** Orders, coupons and the rest */

async function order(talk: Talk): Promise<Answer> {
  const { say, text, store } = talk;
  store.step(say.check);
  const orders = await store.orders();
  const one = orders.find(({ id }) => text.toUpperCase().includes(id)) ?? orders[0];
  if (!one) return answer(talk, say.noOrders, { next: [say.next.shirts, say.next.delivery] });
  return answer(talk, `${say.order[one.status](one.id)}${one.status === 'failed' ? ` ${say.chatOnPage}` : ''}`, { link: { text: say.openOrder, page: `order/${one.id}` }, next: [say.next.shirts, say.next.coupon] });
}
const cancel = async (talk: Talk) => ({ ...(await order(talk)), text: talk.say.noCancel });

async function coupon(talk: Talk): Promise<Answer> {
  const { say, products, store } = talk;
  const offer = await store.offer();
  const product = products.find(({ id }) => id === offer?.product);
  if (!offer || !product) return answer(talk, say.noCoupon, { next: [say.next.cheaper, say.next.delivery] });
  return answer(talk, say.coupon(offer.percent, product.name, offer.code), { about: product.id, action: { do: 'coupon', code: offer.code }, cards: [card(product)], next: [say.next.add, say.next.checkout] });
}

function open(talk: Talk): Answer {
  const { say, here, named, needs } = talk;
  if (here && named) return answer(talk, say.opened(here.name), { about: here.id, action: { do: 'open', page: `p/${here.id}` }, next: [sizeOrAdd(talk, here), say.next.reviews, say.next.goes] });
  const wish = describeNeeds(needs);
  return answer(talk, say.onPage, { wish, action: { do: 'open', page: `search/${wish}` }, next: [say.next.best, say.next.cheaper] });
}

const starters = ({ next }: Phrases) => [next.shirts, next.wedding, next.coupon, next.order];
const simple = (text: (say: Phrases, talk: Talk) => string) => (talk: Talk) => answer(talk, text(talk.say, talk), { next: starters(talk.say) });

/** The rules did not understand it. The model may answer it, or tell us which command it was. */
function other(talk: Talk): Promise<Answer> {
  const { here, list, products, say, now } = talk;
  const named = findProducts(products, now);
  const some = [...new Set([...(here ? [here] : []), ...list, ...named, ...varied(products.filter(({ stock }) => stock > 0), 6)])].slice(0, 8);
  return think(talk, { products: some, mayAct: true, task: 'Answer kindly and lead back to the shop. If they look for something that we do not sell, say so and name what we have instead. Show products only when they help.' }, answer(talk, say.unknown, { next: starters(say) }));
}

/** Does what the model understood, with the same checks as a command that the rules understood. */
function obey(talk: Talk, { do: what, id, size: one, qty = 1 }: NonNullable<ReturnType<typeof readAnswer>>['action'] & object, byRule: Answer): Answer | Promise<Answer> {
  const product = talk.products.find((other) => other.id === id);
  const meantTalk: Talk = product ? { ...talk, here: product, named: 1 } : talk;
  if (what === 'checkout') return checkout(talk);
  if (what === 'order_status') return order(talk);
  if (what === 'compare') return compare(talk);
  if (what === 'filter') return isWish(talk.needs) ? open({ ...talk, named: 0 }) : byRule;
  if (!product) return byRule;
  if (what === 'add') return addProduct(talk, product, one && sizesOf(product).includes(one) ? one : undefined, qty);
  if (what === 'remove') return remove({ ...meantTalk, meant: [[product]] });
  if (what === 'quantity') return quantity({ ...meantTalk, text: `quantity ${qty}`, meant: [[product]] });
  return open(meantTalk);
}

const DOES: Record<Intent, (talk: Talk) => Answer | Promise<Answer>> = {
  add, remove, quantity, clear, cart: showCart, checkout, order, cancel, coupon, find, open, best, compare, about, reviews, size, goes, cheaper: others(true), similar: others(false), colour, other,
  delivery: simple((say) => say.delivery), noRule: simple((say) => say.noRule), hello: simple((say) => say.hello), thanks: simple((say) => say.thanks), who: simple((say, { products }) => say.who(products.length)),
};

export async function reply(question: Question, store: Store): Promise<Answer> {
  const talk = listen(question, store);
  return DOES[readIntent(talk.text, talk)](talk);
}
