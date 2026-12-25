/** Who works in the shop, and what each role may do. The server checks every request with `may`. */

export type Role = 'owner' | 'manager' | 'orders' | 'viewer' | 'demo';

export const ROLES: Record<Role, { name: string; about: string }> = {
  owner: { name: 'Owner', about: 'Everything, also the team, WhatsApp, email and connected AI apps.' },
  manager: { name: 'Manager', about: 'Orders, products, customers, campaigns and profit.' },
  orders: { name: 'Order team', about: 'Packs orders and answers customers. Sees no profit, customers or campaigns.' },
  viewer: { name: 'Only looks', about: 'Reads the figures and lists, without customer names. Cannot change anything.' },
  demo: { name: 'Demo merchant', about: 'The real dashboard, open to everybody. Real customers stay hidden, and only the owner can send messages out or publish.' },
};
/** The roles that a person of the team can have. */
export const TEAM_ROLES = (Object.keys(ROLES) as Role[]).filter((role) => role !== 'owner' && role !== 'demo');

export interface Actor { id: string; name: string; role: Role; /** The AI app that works for this person. */ app?: string }
export const OWNER: Actor = { id: 'owner', name: 'Owner', role: 'owner' };
/** Anybody, without a login. Only gets in while the owner allows it. */
export const GUEST: Actor = { id: 'guest', name: 'Demo merchant', role: 'demo' };
/** Real customers are taken out of every answer for these. */
export const hidesPeople = (role: Role) => role === 'viewer' || role === 'demo';

/** The first part of each route that the order team uses. */
const ORDER_TEAM = ['me', 'live', 'orders', 'shipments', 'conversations', 'contact-next', 'metrics', 'tasks', 'products', 'brands', 'connections', 'stock', 'inbox', 'alerts'];
const ORDER_TEAM_CHANGES = ['orders', 'shipments', 'conversations', 'contact-next', 'tasks', 'connections', 'inbox', 'ask'];
/** The owner's own accounts. */
const OWNER_ONLY = ['whatsapp', 'email', 'setup'];
/** Full of what customers wrote, or of who did what. The rest reaches a viewer through `withoutContacts`. */
const NOT_FOR_VIEWERS = [...OWNER_ONLY, 'inbox', 'orders.csv', 'activity', 'memory'];

/** What a stranger may do in the demo. The dashboard asks with the short path to know if it shows a button. Nothing here reaches a real phone or mailbox, or puts their own words or photos into the catalogue. */
const DEMO_CHANGES = [
  /^\/(?:shipments|contact-next|orders|tasks|ask|connections|watchlist|cash|stock|cities|money|together|festivals|ideas|score)(?:\/|$)/,
  /^\/conversations(?:$|\/[^/]+\/(?:call|takeover|release|remind|messages)$)/, /^\/brands(?:\/|$)/, /^\/alerts\/read$/, /^\/automations\/write$/,
  /^\/campaigns(?:$|\/write$|\/proposals(?:\/|$)|\/\d+\/stop$)/, /^\/coupons(?:\/|$)/, /^\/products\/(?:bulk|undo)$/,
];
function mayInDemo(method: string, path: string): boolean {
  if (method === 'GET') return !path.endsWith('.csv');
  if (DEMO_CHANGES.some((one) => one.test(path))) return true;
  return (method === 'PUT' && /^\/products(?:\/[^/]+)?$/.test(path)) || (method === 'POST' && /^\/product-texts\/[^/]+$/.test(path));
}

/** `path` starts after /api/ops. A route that is not listed is closed for the order team. */
export function may(role: Role, method: string, path: string): boolean {
  const area = path.split('/')[1] ?? '';
  const looks = method === 'GET';
  if (role === 'owner') return true;
  if (role === 'demo') return mayInDemo(method, path);
  if (path === '/alerts/read') return role !== 'viewer'; // Each person marks their own.
  if (area === 'team') return looks && role === 'manager';
  if (area.startsWith('contacts')) return role === 'manager'; // Phone numbers, email and home addresses.
  if (role === 'manager') return looks || !OWNER_ONLY.includes(area);
  if (role === 'orders') return (looks ? ORDER_TEAM : ORDER_TEAM_CHANGES).includes(area);
  return looks ? !NOT_FOR_VIEWERS.includes(area) : area === 'connections' || area === 'ask'; // The chat runs each tool with this role again.
}
