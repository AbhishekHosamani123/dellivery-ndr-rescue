/** Reads what the merchant types or imports. The dashboard uses the same rules, so a problem is shown before anything is sent. */

import { PRODUCTS, type Kind, type Product } from './catalogue.ts';

export interface ProductInput { name: string; kind: Kind; gender: Product['gender']; price: number; was: number; cost: number; stock: number; about: string; colour: string; material: string }

export const MOST = { name: 60, about: 300, colour: 30, material: 60, photos: 4, rows: 200 };
/** Every kind belongs to one group of the shop's menu. */
export const groupOf = (kind: Kind) => PRODUCTS.find((product) => product.kind === kind)!.group;

const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const isWhole = (value: unknown, from: number, to: number): value is number => Number.isInteger(value) && (value as number) >= from && (value as number) <= to;

/** Returns the problem as text. */
export function readProduct(input: Record<string, unknown>): ProductInput | string {
  const { kind, gender = 'all', price, was = price, cost, stock = 0 } = input;
  const [name, about, colour, material] = [input.name, input.about, input.colour, input.material].map(clean);
  if (name.length < 3 || name.length > MOST.name) return `Give the product a name of 3 to ${MOST.name} letters.`;
  if (!PRODUCTS.some((product) => product.kind === kind)) return 'Choose what kind of product it is.';
  if (gender !== 'men' && gender !== 'women' && gender !== 'all') return 'Choose who it is for.';
  if (!isWhole(price, 1, 100_000)) return 'The price must be a whole number from 1 to 1,00,000.';
  if (!isWhole(was, price, 200_000)) return 'The old price cannot be lower than the price.';
  if (!isWhole(cost, 0, 100_000)) return 'Type what one piece costs you, as a whole number from 0 to 1,00,000.';
  if (!isWhole(stock, 0, 10_000)) return 'The stock must be a whole number from 0 to 10,000.';
  if (about.length < 10 || about.length > MOST.about) return `Describe it in 10 to ${MOST.about} letters.`;
  if (colour.length > MOST.colour) return `The colour can have ${MOST.colour} letters at most.`;
  if (material.length > MOST.material) return `The material can have ${MOST.material} letters at most.`;
  return { name, kind: kind as Kind, gender, price, was, cost, stock, about, colour, material };
}

// Photos

/** The shop asks for each photo in these sizes, in pixels. */
export const PHOTO_SIZES = [800, 400] as const;
const MOST_BYTES = 400_000;
/** What the first bytes say. A file's name and its stated type prove nothing. */
export function photoType(bytes: Uint8Array): 'image/webp' | 'image/jpeg' | null {
  const has = (at: number, ...wanted: number[]) => wanted.every((byte, index) => bytes[at + index] === byte);
  if (has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'; // RIFF....WEBP
  return has(0, 0xff, 0xd8, 0xff) ? 'image/jpeg' : null;
}
export const photoProblem = (bytes: Uint8Array): string | null =>
  !photoType(bytes) ? 'A photo must be a WebP or JPEG picture.' : bytes.length > MOST_BYTES ? 'This photo is too large. Please choose a smaller one.' : null;

// Import from a file

const KIND_NAMES: [Kind, RegExp][] = [
  ['t-shirt', /^(t-? ?shirts?|tees?)$/], ['shirt', /^shirts?$/], ['jeans', /^(jeans?|denim|pants?|trousers?|shorts)$/], ['jacket', /^jackets?$/], ['dress', /^dress(es)?$/],
  ['sneaker', /^(sneakers?|shoes?|(sports?|running) shoes?)$/], ['formal-shoe', /^(formal[ -]shoes?|loafers?|boots?|loafers (&|and) boots)$/], ['bag', /^((hand)?bags?|backpacks?|totes?)$/], ['watch', /^watch(es)?$/],
];
const COLUMNS = {
  name: /^(product )?name$|^product$|^title$/, kind: /^(kind|category|type)$/, price: /^((selling|sale) )?price$/, cost: /^((your|unit|product) )?cost( price)?$/,
  stock: /^(stock|quantity|qty|pieces)$/, about: /^(text|description|about)$/, was: /^(old price|mrp)$/, colour: /^colou?r$/, material: /^(material|fabric)$/,
};
type Column = keyof typeof COLUMNS;
export type FileRow = { line: number; typed: Partial<Record<Column, string>> } & ({ product: ProductInput; problem?: undefined } | { product?: undefined; problem: string });

/** Splits a CSV file into cells. Excel uses a semicolon or a tab in some countries. */
function cellsOf(text: string): string[][] {
  const head = text.split('\n', 1)[0];
  const mark = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [['']];
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const letter = text[at];
    const row = rows.at(-1)!;
    if (quoted && letter === '"' && text[at + 1] === '"') row[row.length - 1] += text[++at]; // Two quotes mean one.
    else if (letter === '"') quoted = !quoted;
    else if (quoted) row[row.length - 1] += letter;
    else if (letter === mark) row.push('');
    else if (letter === '\n') rows.push(['']);
    else if (letter !== '\r') row[row.length - 1] += letter;
  }
  return rows;
}

const number = (typed = '') => (typed.trim() ? Number(typed.replace(/₹|rs\.?|[,\s]/gi, '')) : undefined);

/** Reads a file with one product in each row. Every row says what is wrong with it. Returns the problem with the whole file as text. */
export function readFile(text: string, known: string[]): FileRow[] | string {
  const [head, ...rows] = cellsOf(text.replace(/^\uFEFF/, ''));
  const names = head.map((cell) => clean(cell).toLowerCase());
  const place = Object.fromEntries(Object.entries(COLUMNS).map(([column, words]) => [column, names.findIndex((name) => words.test(name))])) as Record<Column, number>;
  const missing = (['name', 'kind', 'price', 'cost', 'stock', 'text'] as const).filter((column) => place[column === 'text' ? 'about' : column] < 0);
  if (missing.length) return `The first row must name the columns. Missing: ${missing.join(', ')}.`;
  const seen = new Set(known.map((name) => name.toLowerCase()));
  const list = rows.flatMap((cells, index): FileRow[] => {
    if (!cells.some((cell) => cell.trim())) return [];
    const typed = Object.fromEntries(Object.entries(place).filter(([, at]) => at >= 0).map(([column, at]) => [column, clean(cells[at])])) as FileRow['typed'];
    const product = readProduct({ ...typed, kind: KIND_NAMES.find(([, words]) => words.test(typed.kind!.toLowerCase()))?.[0], price: number(typed.price), was: number(typed.was), cost: number(typed.cost), stock: number(typed.stock) ?? NaN });
    const line = index + 2;
    if (typeof product === 'string') return [{ line, typed, problem: product }];
    if (seen.has(product.name.toLowerCase())) return [{ line, typed, problem: 'You already have a product with this name.' }];
    seen.add(product.name.toLowerCase());
    return [{ line, typed, product }];
  });
  if (!list.length) return 'This file has no products below its first row.';
  return list.length > MOST.rows ? `Please import ${MOST.rows} products at most at once. This file has ${list.length}.` : list;
}
