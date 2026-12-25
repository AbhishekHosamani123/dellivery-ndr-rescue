/** Who works in the shop, and what each role may do. The server checks every request with `may`. */

export type Role = 'owner' | 'manager' | 'orders' | 'viewer';

export const ROLES: Record<Role, { name: string; about: string }> = {
  owner: { name: 'Owner', about: 'Everything, also the team, WhatsApp, email and connected AI apps.' },
  manager: { name: 'Manager', about: 'Orders, products, customers, campaigns and profit.' },
  orders: { name: 'Order team', about: 'Packs orders and answers customers. Sees no profit, customers or campaigns.' },
  viewer: { name: 'Only looks', about: 'Reads the figures and lists. Cannot change anything.' },
};

export interface Actor { id: string; name: string; role: Role; /** The AI app that works for this person. */ app?: string }
export const OWNER: Actor = { id: 'owner', name: 'Owner', role: 'owner' };

/** The first part of each route that the order team uses. */
const ORDER_TEAM = ['me', 'live', 'orders', 'shipments', 'conversations', 'contact-next', 'metrics', 'tasks', 'products', 'brands', 'connections', 'stock', 'inbox', 'alerts'];
const ORDER_TEAM_CHANGES = ['orders', 'shipments', 'conversations', 'contact-next', 'tasks', 'connections', 'inbox', 'ask'];
/** The owner's own accounts. */
const OWNER_ONLY = ['whatsapp', 'email'];

/** `path` starts after /api/ops. A route that is not listed is closed for the order team. */
export function may(role: Role, method: string, path: string): boolean {
  const area = path.split('/')[1] ?? '';
  const looks = method === 'GET';
  if (role === 'owner' || path === '/alerts/read') return true; // Everyone marks alerts for themselves.
  if (area === 'team') return looks && role === 'manager';
  if (area === 'contacts') return role === 'manager'; // Phone numbers, email and home addresses.
  if (role === 'manager') return looks || !OWNER_ONLY.includes(area);
  if (role === 'orders') return (looks ? ORDER_TEAM : ORDER_TEAM_CHANGES).includes(area);
  return looks || area === 'connections' || area === 'ask'; // The chat runs each tool with this role again.
}
