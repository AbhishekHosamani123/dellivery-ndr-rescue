/** What a person who may only look gets to see. It works on every answer, so a new page cannot forget it. */

import { maskPersonalData } from './address.ts';

const HIDDEN = new Set(['phone', 'email', 'address', 'line1', 'landmark']);
const TYPED = new Set(['text', 'detail', 'last_message', 'courier_remark']);
/** A name next to one of these belongs to a customer. */
const ABOUT_A_PERSON = ['city', 'phone', 'preferred_language'];

/** Takes the names, numbers, addresses and typed words of real customers out of `value`. */
export function withoutContacts(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutContacts);
  if (!value || typeof value !== 'object') return value;
  const row = value as Record<string, unknown>;
  if (row.sample === true) return row; // Invented for the demo.
  const person = ABOUT_A_PERSON.some((key) => key in row);
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'to').map(([key, part]) => {
    if (typeof part !== 'string') return [key, withoutContacts(part)];
    if (HIDDEN.has(key)) return [key, 'Hidden'];
    if (key === 'name' && person) return [key, 'Customer'];
    if (key === 'body') return [key, '{}']; // What was saved for a customer, such as a new address.
    return [key, TYPED.has(key) ? maskPersonalData(part) : part];
  }));
}
