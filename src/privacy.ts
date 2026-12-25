/** What a person who may only look gets to see. It works on every answer, so a new page cannot forget it. */

import { maskPersonalData } from './address.ts';

const HIDDEN = new Set(['phone', 'email', 'address', 'line1', 'landmark']);
const TYPED = new Set(['text', 'detail', 'title', 'last_message', 'courier_remark', 'note', 'summary']);
/** A name next to one of these belongs to a customer. */
const ABOUT_A_PERSON = ['city', 'phone', 'preferred_language'];
/** Lists of people carry this short number of theirs. */
const PERSON_ID = /^[0-9a-f]{12}$/;
const NO_NAME = /^Shopper [0-9A-F]{4}$/;
/** In a rescue chat it is the sender, in the WhatsApp inbox `by`. */
const wroteIt = (row: Part) => row.sender === 'customer' || row.by === 'customer';
const isPerson = (row: Part) => !NO_NAME.test(String(row.name)) && (ABOUT_A_PERSON.some((key) => key in row) || PERSON_ID.test(String(row.id)) || PERSON_ID.test(String(row.key)));

/** The browser number of a shopper and the number of a chat work like keys: they open saved details and the whole chat. */
const KEY = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** The same key always gives the same short name, so a list still shows who belongs together. Nobody can work back from it. */
const nameOf = (key: string) => `hidden-${[...key].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0, 2_166_136_261).toString(36)}`;

export const hideKeys = (text: string) => text.replace(KEY, nameOf);

type Part = Record<string, unknown>;
const wordsOf = (text: string) => text.match(/[\p{L}\p{M}\d]{3,}/gu) ?? [];
const hasCase = (word: string) => word.toLowerCase() !== word.toUpperCase();

/** Takes the names, numbers, addresses and typed words of real customers out of `value`. */
export function withoutContacts(value: unknown): unknown {
  const names = new Set<string>();
  const typed = new Set<string>(); // Words of addresses, and of what customers wrote.
  const learn = (words: Set<string>, text: unknown) => { if (typeof text === 'string') for (const word of wordsOf(text)) words.add(word.toLowerCase()); };

  function collect(part: unknown): void {
    if (Array.isArray(part)) return part.forEach(collect);
    if (!part || typeof part !== 'object') return;
    const row = part as Part;
    if (row.sample === true) return;
    if (isPerson(row)) learn(names, row.name);
    learn(names, (row.to as Part | undefined)?.name);
    if (wroteIt(row)) learn(typed, row.text);
    for (const [key, one] of Object.entries(row)) typeof one === 'string' ? (HIDDEN.has(key) || key === 'body') && learn(typed, one) : collect(one);
  }

  /** The agent greets by name and repeats the address, and a team note may name the customer too. Ordinary words stay. */
  const clean = (text: string) => maskPersonalData(text).replace(/[\p{L}\p{M}\d]{3,}/gu, (word) => {
    const small = word.toLowerCase();
    return names.has(small) || (typed.has(small) && (word !== small || !hasCase(word))) ? '•••' : word;
  });

  function hide(part: unknown): unknown {
    if (Array.isArray(part)) return part.map(hide);
    if (typeof part === 'string') return part.replace(KEY, nameOf);
    if (!part || typeof part !== 'object') return part;
    const row = part as Part;
    if (row.sample === true) return row; // Invented for the demo.
    const person = isPerson(row);
    return Object.fromEntries(Object.entries(row).filter(([key, one]) => key !== 'qr' && (key !== 'to' || typeof one !== 'object')).map(([key, one]) => {
      if (typeof one !== 'string') return [key.replace(KEY, nameOf), hide(one)];
      if (HIDDEN.has(key) || key === 'last_message' || (key === 'text' && wroteIt(row))) return [key, 'Hidden'];
      if (key === 'name' && person) return [key, 'Customer'];
      if (key === 'body') return [key, '{}']; // What was saved for a customer, such as a new address.
      return [key, (TYPED.has(key) ? clean(one) : one).replace(KEY, nameOf)];
    }));
  }

  collect(value);
  return hide(value);
}
