/** Finds a page by its name, or by other words that people use for it. */

/** The other words, by the address of the page. */
export const WORDS: Record<string, string> = {
  '': 'home start dashboard figures sales today',
  briefing: 'morning news summary what happened',
  tasks: 'to do work urgent fix now',
  watchlist: 'star follow favourite watch',
  alerts: 'bell notification warning remind',
  activity: 'log who changed history',
  orders: 'parcel pack ship slip print sale cod',
  board: 'kanban cards columns drag',
  deliveries: 'rescue agent chat ndr undelivered not home call',
  rules: 'agent language brand discount calls policy',
  cities: 'place map state region pincode',
  stock: 'inventory warehouse quantity units low sold out',
  'stock/plan': 'reorder buy supplier purchase refill',
  'stock/history': 'sold out lost sales',
  money: 'earn margin cost income loss',
  cash: 'cod remittance bank owes payment money',
  returns: 'rto refund exchange came back',
  campaigns: 'offer discount cart win back message',
  'campaigns/approve': 'waiting yes no check',
  'campaigns/results': 'worked sent earned',
  'campaigns/coupons': 'code discount promo voucher',
  festivals: 'diwali holi rakhi sale calendar event',
  whatsapp: 'phone qr message number connect',
  email: 'mail gmail smtp newsletter',
  automation: 'automatic if then auto price',
  'automation/log': 'history undo automatic',
  products: 'items catalog price cost photo stock',
  'products/health': 'score problem weak bad seller',
  'products/writer': 'description text name title generate',
  ideas: 'suggestions cheaper restock price',
  'products/together': 'bundle combo pair cross sell',
  reviews: 'stars rating feedback comments',
  customers: 'people buyers shoppers users contacts',
  'customers/live': 'online now visitors browsing',
  'customers/repeat': 'loyal cohort retention again',
  inbox: 'chat whatsapp reply support message',
  insights: 'funnel conversion drop leave visitors',
  'insights/time': 'hour day when heatmap',
  'insights/searches': 'keywords looked for missing',
  reports: 'export excel csv table group download',
  'reports/owner': 'pdf print weekly summary',
  'reports/score': 'health grade',
  dip: 'drop fall down less why',
  ai: 'chatgpt claude gemini connect mcp ask assistant',
  memory: 'goals rules remember limits',
  team: 'staff people role login code access permission',
};

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** How well a name fits what was typed: 3 it starts with it, 2 the name has every word, 1 the other words help, 0 it does not fit. */
export function fit(typed: string, name: string, words = ''): number {
  const [wanted, title, all] = [plain(typed).trimEnd(), plain(name), plain(`${name} ${words}`)];
  const parts = wanted.trim().split(' ');
  if (title.startsWith(wanted)) return 3;
  return parts.every((part) => title.includes(` ${part}`)) ? 2 : parts.every((part) => all.includes(` ${part}`)) ? 1 : 0;
}

/** The entries that fit, best first. Equal ones keep their order. */
export const best = <Entry>(typed: string, entries: Entry[], read: (entry: Entry) => [name: string, words?: string]): Entry[] =>
  entries.map((entry) => ({ entry, score: fit(typed, ...read(entry)) })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).map(({ entry }) => entry);
