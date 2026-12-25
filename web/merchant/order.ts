/** One order in words: for the list, the board, the drawer, the tasks and the printed sheets. */

import { productById, sizesOf } from '../../src/catalogue';
import type { OrderStatus, ShopOrder } from '../../src/orders';
import type { OrderExtras } from '../../src/tasks';
import { rupees, shortDay } from './format';

/** What the customer and the agent agreed after a failed delivery. */
export interface Agreed { result: 'again' | 'return' | null; day: string | null; slot: string | null; online: boolean; address: string | null }
export type Order = ShopOrder & OrderExtras & { next: OrderStatus[]; rescue: { status: string; rescued: boolean; agreed?: Agreed } | null };

export const nameOf = (id: string) => productById(id)?.name ?? id;
export const itemNames = ({ lines }: Pick<ShopOrder, 'lines'>) => lines.map(({ id, size, qty }) => `${nameOf(id)}${size ? ` (${size})` : ''}${qty > 1 ? ` × ${qty}` : ''}`).join(', ');

/** A packer must not guess a size, so a missing one is said. Made-up orders have none. */
export function sizeText({ sample }: Pick<ShopOrder, 'sample'>, { id, size }: { id: string; size?: string }): string {
  const product = productById(id);
  return size ?? (!sample && product && sizesOf(product).length ? 'not given' : '');
}

/** What the customer wants after a failed delivery. Null while the agent still talks with them. */
const decision = ({ rescue }: Order) => rescue?.agreed?.result ?? (rescue?.rescued ? 'again' : rescue?.status === 'resolved' ? 'return' : null);

/** The step to offer first. After a failed delivery there is none before the customer has decided. */
export function nextStep(order: Order): OrderStatus | undefined {
  if (order.status !== 'failed') return order.next[0];
  const wish = decision(order);
  return wish === 'again' ? 'shipped' : wish === 'return' ? 'returned' : undefined;
}

const TALKS: Record<string, string> = { open: 'The agent is chatting with the customer', needs_ops: 'The customer needs a person', closed: 'The agent ended the chat', opted_out: 'The customer asked for no messages' };

/** What happens with a failed delivery now, in one line. */
export function rescueText(order: Order): string | null {
  if (order.status !== 'failed') return null;
  if (!order.chat || !order.rescue) return 'No chat yet';
  const { day, slot } = order.rescue.agreed ?? {};
  switch (decision(order)) {
    case 'again': return `Send out again${day ? ` on ${shortDay(day)}` : ''}${slot ? `, ${slot}` : ''}`;
    case 'return': return 'Customer cancelled: take it back';
    default: return TALKS[order.rescue.status] ?? null;
  }
}

/** How the total comes together. */
export const sums = ({ subtotal, discount, coupon, shipping, codFee, total }: ShopOrder): [string, string][] => [
  ['Subtotal', rupees(subtotal)],
  ...(discount ? [[`Discount${coupon ? ` (${coupon})` : ''}`, rupees(-discount)] as [string, string]] : []),
  ['Shipping', shipping ? rupees(shipping) : 'Free'],
  ...(codFee ? [['Cash fee', rupees(codFee)] as [string, string]] : []),
  ['Total', rupees(total)],
];

/** What the courier does with the money. */
export function payText({ paid, status, total, rescue }: Order): string {
  if (paid) return 'Paid online, collect nothing';
  if (rescue?.agreed?.online) return 'Changed to online payment, collect nothing';
  if (status === 'cancelled' || status === 'returned') return 'Nothing to collect';
  return status === 'delivered' ? `${rupees(total)} was paid in cash` : `Collect ${rupees(total)} in cash`;
}

/** Name and address as lines, like on a parcel. An address that the customer corrected in the chat replaces the old one. */
export function addressLines({ name, city, to, rescue }: Order): string[] {
  const place = rescue?.agreed?.address ? [rescue.agreed.address] : [to?.address, [city, to?.pincode].filter(Boolean).join(' ')];
  return [name, ...place, to?.phone && `Phone ${to.phone}`].filter((line): line is string => !!line);
}

/** What to take from the shelves for these orders. The sizes of a product stand together. */
export function pickList(orders: ShopOrder[]): { name: string; size: string; qty: number; orders: string[] }[] {
  const picks = new Map<string, { name: string; size: string; place: number; qty: number; orders: string[] }>();
  for (const order of orders) {
    for (const line of order.lines) {
      const [product, size] = [productById(line.id), sizeText(order, line)];
      const key = `${line.id} ${size}`;
      const pick = picks.get(key) ?? { name: nameOf(line.id), size, place: product ? sizesOf(product).indexOf(size) : 0, qty: 0, orders: [] };
      picks.set(key, { ...pick, qty: pick.qty + line.qty, orders: [...pick.orders, order.id] });
    }
  }
  return [...picks.values()].sort((a, b) => a.name.localeCompare(b.name) || a.place - b.place);
}
