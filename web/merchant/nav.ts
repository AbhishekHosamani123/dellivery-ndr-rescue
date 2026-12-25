/** The menu: sections, their pages, and what the Guide says about each page. */

import type { Area } from '../../src/skills';
import type { IconName } from './ui';

export interface Page {
  /** The address after #/. */
  path: string;
  label: string;
  /** The route that must be allowed for this person. */
  needs: string;
  area: Area;
  about: string;
  tips: string[];
}
export interface Section { id: string; group: string; label: string; icon: IconName; pages: Page[] }

const page = (path: string, label: string, needs: string, area: Area, about: string, tips: string[]): Page => ({ path, label, needs, area, about, tips });

export const SECTIONS: Section[] = [
  { id: 'home', group: 'Business', label: 'Overview', icon: 'home', pages: [
    page('', 'Overview', '/overview', 'money', 'How the shop is doing, and what to fix now.', ['Move over the big chart, or use the arrow keys, to read each day.', 'Every figure is compared with the same number of days before.', '“Fix now” shows the most urgent tasks.']),
    page('tasks', 'Tasks', '/tasks', 'orders', 'Everything that waits for a person, in one list.', ['Red tasks are urgent.', 'Some tasks have a button that does the work at once.', 'Skip hides a suggestion for a week.']),
    page('activity', 'Activity', '/activity', 'team', 'Who changed what, and which AI app did it.', ['Use “AI apps” to check what ChatGPT, Claude or Gemini did for you.', 'Customer names and messages are never written here.']),
  ] },
  { id: 'orders', group: 'Business', label: 'Orders', icon: 'orders', pages: [
    page('orders', 'All orders', '/orders', 'orders', 'Every order, with ready lists on the left.', ['Tick orders to pack, hand over, assign or print many at once.', 'Click an order to see its items, history and notes.', 'Columns lets you hide what you do not need.']),
    page('board', 'Order board', '/orders', 'orders', 'Open orders as cards, one column for each step.', ['Drag a card to the next column, or press its button.', 'A failed delivery needs a reason, so it opens the order first.']),
    page('deliveries', 'Failed deliveries', '/shipments', 'deliveries', 'The AI agent chats with these customers and agrees a fix.', ['“Needs a person” are chats the agent could not finish.', 'Take over a chat before you write.', 'Hand it back, and the agent goes on.']),
    page('rules', 'Agent rules', '/brands', 'deliveries', 'How the AI agent talks for each brand, and what it may offer.', ['New chats use the new rules.']),
  ] },
  { id: 'products', group: 'Business', label: 'Products', icon: 'products', pages: [
    page('products', 'Products', '/products', 'products', 'Prices, costs and stock. The shop shows a change at once.', ['Type a number and press Enter to save it.', 'Your real cost makes the profit figures right.']),
    page('ideas', 'Ideas', '/ideas', 'products', 'What to restock and what to make cheaper.', ['One click makes the change, and one more takes it back.']),
    page('reviews', 'Reviews', '/reviews', 'products', 'What shoppers wrote after their delivery.', ['Hide a review, and shoppers no longer see it.']),
  ] },
  { id: 'customers', group: 'Growth', label: 'Customers', icon: 'people', pages: [
    page('customers', 'Customers', '/customers', 'customers', 'Who buys, who left, and what each one ordered.', ['Choose a group on the left, then make an offer to it.']),
  ] },
  { id: 'campaigns', group: 'Growth', label: 'Campaigns', icon: 'megaphone', pages: [
    page('campaigns', 'Suggested', '/campaigns', 'campaigns', 'An offer for each group of customers that still makes a profit.', ['You can start it now, plan it, or save it for approval.']),
    page('campaigns/approve', 'To approve', '/campaigns', 'campaigns', 'Campaigns that your team or an AI app prepared.', ['Nobody gets an offer before you approve it.', 'The discount and the customers are checked again when you approve.']),
    page('campaigns/results', 'Results', '/campaigns', 'campaigns', 'What each campaign brought.', ['Sample customers can never see an offer, so they do not count.']),
    page('campaigns/coupons', 'Coupons', '/coupons', 'campaigns', 'Codes that every shopper can use once.', ['A code skips products on which you would earn too little.']),
    page('whatsapp', 'WhatsApp', '/whatsapp', 'campaigns', 'Links your number, and shows what was sent.', ['Shoppers join by writing to you first.']),
  ] },
  { id: 'money', group: 'Insights', label: 'Profit', icon: 'money', pages: [
    page('money', 'Profit and returns', '/money', 'money', 'What is left after product costs and returned parcels.', ['Type your real costs on the Products page.']),
    page('reports', 'Report builder', '/report', 'money', 'Group your orders any way you like.', ['Click a column name to sort.', 'Download gives you the table for Excel.']),
  ] },
  { id: 'workspace', group: 'Workspace', label: 'Workspace', icon: 'team', pages: [
    page('ai', 'Ask AI', '/connections', 'orders', 'Run your shop from ChatGPT, Claude or Gemini.', ['Connect your app once. After that, just ask.', 'The app works with your role, so it can never do more than you.']),
    page('team', 'Team', '/team', 'team', 'Who works here, and what each person may do.', ['Each person gets their own login code.', 'Removing someone stops their login and their AI apps at once.']),
  ] },
];

export const PAGES = SECTIONS.flatMap((section) => section.pages.map((one) => ({ ...one, section })));

/** Finds the page for an address such as campaigns/cart. The longest match wins. */
export const pageFor = (address: string) =>
  PAGES.filter(({ path }) => address === path || (path && address.startsWith(`${path}/`))).sort((a, b) => b.path.length - a.path.length)[0] ?? PAGES[0];
