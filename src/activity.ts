/** Says in simple words what a change was, for the activity log. Customer names and message texts are never written down. */

import { productById } from './catalogue.ts';
import { GROUPS, type Group } from './growth.ts';
import type { Words } from './http.ts';
import { ROLES, type Role } from './roles.ts';

const STATUS: Record<string, string> = { packed: 'Packed', shipped: 'Handed to the courier', delivered: 'Marked as delivered', returned: 'Took back', cancelled: 'Cancelled' };
const product = (id: unknown) => productById(String(id))?.name ?? 'a product';
const group = (id: unknown) => GROUPS[id as Group]?.name ?? 'a group';

/** Returns the text and the page it belongs to, or null for things nobody needs to read later. */
export function describe(method: string, path: string, body: Record<string, unknown>, more: Words = {}): [string, string] | null {
  const [area, id = '', what = ''] = path.slice(1).split('/').map(decodeURIComponent);
  if (more[area]) return more[area]({ method, id, what, body });
  const orders = (count: number) => `${count} ${count === 1 ? 'order' : 'orders'}`;
  switch (area) {
    case 'orders': {
      if (id === 'bulk') {
        const count = Array.isArray(body.ids) ? body.ids.length : 0;
        return [typeof body.member === 'string' ? (body.member ? `Assigned ${orders(count)}` : `Unassigned ${orders(count)}`) : `${STATUS[String(body.status)]}: ${orders(count)}`, 'orders'];
      }
      if (what === 'status') return [`${STATUS[String(body.status)]}: order ${id}`, `orders/${id}`];
      if (what === 'fail') return [`Reported a failed delivery: order ${id}`, `orders/${id}`];
      return [`Wrote a note on order ${id}`, `orders/${id}`];
    }
    case 'products': {
      const parts = [body.price !== undefined && `price ₹${body.price}`, body.cost !== undefined && `cost ₹${body.cost}`, body.stock !== undefined && `stock ${body.stock}`, body.hidden !== undefined && (body.hidden ? 'off sale' : 'on sale')].filter(Boolean);
      return [`Changed ${product(id)}: ${parts.join(', ')}`, 'products'];
    }
    case 'campaigns':
      if (id === 'write') return null;
      if (id === 'proposals') return [body.yes ? 'Approved a campaign' : 'Rejected a campaign', 'campaigns/approve'];
      if (what === 'stop') return ['Stopped a campaign', 'campaigns/results'];
      return [`${body.propose ? 'Proposed' : 'Started'} a campaign: ${body.percent}% off for “${group(body.group)}”`, body.propose ? 'campaigns/approve' : 'campaigns/results'];
    case 'coupons': return [what === 'end' ? `Ended coupon ${id}` : `Added coupon ${String(body.code ?? '').toUpperCase()}, ${body.percent}% off`, 'campaigns/coupons'];
    case 'ideas': return [what === 'undo' ? 'Undid an idea' : `Used an idea: ${body.kind === 'stock' ? 'restocked' : 'lowered the price of'} ${product(body.product)}`, 'ideas'];
    case 'reviews': return [body.hidden ? 'Hid a review' : 'Showed a review again', 'reviews'];
    case 'conversations': return [{ call: 'Rang a customer', takeover: 'Took over a rescue chat', release: 'Gave a rescue chat back to the agent', remind: 'Sent a reminder to a customer', messages: 'Wrote to a customer' }[what] ?? 'Changed a chat', 'deliveries'];
    case 'shipments': return [`Started a rescue chat: ${id}`, `deliveries/${id}`];
    case 'contact-next': return ['Started the next 20 rescue chats', 'deliveries'];
    case 'brands': return [`Changed the agent rules of ${id}`, 'rules'];
    case 'team': return [id === 'guests' ? (body.on === true ? 'Let guests look around' : 'Stopped letting guests in') : method === 'DELETE' ? 'Removed someone from the team' : method === 'PUT' ? `Changed a role to ${ROLES[body.role as Role]?.name}` : `Added ${String(body.name ?? '').trim()} to the team`, 'team'];
    case 'tasks': return [what === 'done' ? 'Finished a task' : what === 'skip' ? (body.skip === false ? 'Brought back a task' : 'Skipped a task') : `Added a task: ${String(body.title ?? '').trim()}`, 'tasks'];
    case 'whatsapp': return id === 'connect' ? null : [id === 'test' ? 'Sent a WhatsApp test' : 'Disconnected WhatsApp', 'whatsapp'];
    case 'connections': return ['Disconnected an AI app', 'ai'];
    case 'samples': return [body.on === false ? 'Hid the sample orders' : 'Showed the sample orders', ''];
    default: return null;
  }
}
