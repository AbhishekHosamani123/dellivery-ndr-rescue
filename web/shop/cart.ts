/** The rules of the cart. The same product in two sizes is two lines. */

import { MAX_QTY, productById, sizesOf, type CartLine } from '../../src/catalogue';

const is = (line: CartLine, id: string, size?: string) => line.id === id && (!size || line.size === size);

/** How many pieces are in the cart, in one size or in all of them. */
export const pieces = (cart: CartLine[], id: string, size?: string) => cart.reduce((sum, line) => sum + (is(line, id, size) ? line.qty : 0), 0);
export const allPieces = (cart: CartLine[]) => cart.reduce((sum, { qty }) => sum + qty, 0);
export const lineKey = ({ id, size = '' }: CartLine) => `${id} ${size}`;
/** An order keeps the name that the product had when it was bought. */
export const nameOf = ({ id, name }: CartLine & { name?: string }) => name ?? productById(id)!.name;
/** An assistant can add a product without asking for the size. The shopper then chooses it in the cart. */
export const needsSize = ({ id, size }: CartLine) => !size && sizesOf(productById(id)!).length > 0;

/** Without a size it changes the first line of the product, and 0 takes out every size. */
export function withQty(cart: CartLine[], id: string, qty: number, size?: string): CartLine[] {
  if (qty < 1) return cart.filter((line) => !is(line, id, size));
  const at = cart.findIndex((line) => is(line, id, size));
  return at < 0 ? [...cart, { id, qty, ...(size && { size }) }] : cart.map((line, index) => (index === at ? { ...line, qty } : line));
}

/** Joins two lines when the new size is in the cart already. */
export function withSize(cart: CartLine[], old: CartLine, size: string): CartLine[] {
  const known = cart.find((line) => is(line, old.id, size));
  if (!known) return cart.map((line) => (line === old ? { ...line, size } : line));
  return cart.filter((line) => line !== old).map((line) => (line === known ? { ...line, qty: Math.min(MAX_QTY, line.qty + old.qty) } : line));
}
