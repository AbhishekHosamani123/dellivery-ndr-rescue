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
  /** Pages with the same name here sit together in a small menu of their own. */
  under?: string;
}
export interface Section { id: string; group: string; label: string; /** The word under the icon when the menu is thin. */ short?: string; icon: IconName; pages: Page[] }

const page = (path: string, label: string, needs: string, area: Area, about: string, tips: string[], under?: string): Page => ({ path, label, needs, area, about, tips, under });

export const SECTIONS: Section[] = [
  { id: 'home', group: 'Business', label: 'Overview', short: 'Home', icon: 'home', pages: [
    page('', 'Overview', '/overview', 'money', 'How the shop is doing, and what to fix now.', ['Move over the big chart, or use the arrow keys, to read each day.', 'Every figure is compared with the same number of days before.', '“Fix now” shows the most urgent tasks.']),
    page('briefing', 'Briefing', '/briefing', 'money', 'Your shop in one short read, new every morning.', ['It names what changed, why, and what to do first.']),
    page('tasks', 'Tasks', '/tasks', 'orders', 'Everything that waits for a person, in one list.', ['Red tasks are urgent.', 'Some tasks have a button that does the work at once.', 'Skip hides a suggestion for a week.']),
    page('watchlist', 'Watchlist', '/watchlist', 'products', 'The products and cities you want to keep an eye on.', ['Search a product or city to follow it, and choose when you want an alert.']),
    page('alerts', 'Alerts', '/alerts', 'money', 'Tells you when something needs you, here and by email.', ['Choose which alerts you want, and from which number on.']),
    page('activity', 'Activity', '/activity', 'team', 'Who changed what, and which AI app did it.', ['Use “AI apps” to check what ChatGPT, Claude or Gemini did for you.', 'Customer names and messages are never written here.']),
  ] },
  { id: 'orders', group: 'Business', label: 'Orders', icon: 'orders', pages: [
    page('orders', 'All orders', '/orders', 'orders', 'Every order, with ready lists on the left.', ['Tick orders to pack, hand over, assign or print many at once.', 'Click an order to see its items, history and notes.', 'Columns lets you hide what you do not need.']),
    page('board', 'Order board', '/orders', 'orders', 'Open orders as cards, one column for each step.', ['Drag a card to the next column, or press its button.', 'A failed delivery needs a reason, so it opens the order first.']),
    page('deliveries', 'Failed deliveries', '/shipments', 'deliveries', 'The AI agent chats with customers whose delivery failed, and agrees a fix.', ['“Needs a person” are chats the agent could not finish.', 'Take over a chat before you write.', 'Hand it back, and the agent goes on.'], 'Delivery agent'),
    page('rules', 'Agent rules', '/brands', 'deliveries', 'How the AI agent talks for each brand, and what it may offer.', ['New chats use the new rules.'], 'Delivery agent'),
    page('cities', 'Orders by city', '/cities', 'orders', 'Where your orders go, and where they come back from.', ['A city with many returns may be better without cash on delivery.']),
  ] },
  { id: 'stock', group: 'Business', label: 'Stock', icon: 'box', pages: [
    page('stock', 'Stock overview', '/stock', 'products', 'How long your stock lasts, and what it is worth.', ['How long a product lasts is an estimate from the sales of the last 8 weeks.']),
    page('stock/plan', 'Restock planner', '/stock/plan', 'products', 'What to order, how much, and by which day.', ['Type how many days your supplier needs, and the last day to order moves with it.']),
    page('stock/history', 'Stock history', '/stock/history', 'products', 'When each product ran out, and the sales it cost.', ['Red days had no stock.']),
  ] },
  { id: 'money', group: 'Business', label: 'Profit', icon: 'money', pages: [
    page('money', 'Profit', '/money', 'money', 'What is left after all costs, and where the money goes.', ['Type what your courier and packing cost under “Your costs”.']),
    page('cash', 'Cash from courier', '/cash', 'money', 'What customers paid at the door and the courier still owes you.', ['Write down each payment when it arrives.', 'If something is missing, it names the parcels that fit the amount.']),
    page('returns', 'Returns', '/returns', 'money', 'Which products and cities send parcels back, and what that costs.', ['Each returned parcel costs you about ₹175.']),
  ] },
  { id: 'campaigns', group: 'Growth', label: 'Marketing', icon: 'megaphone', pages: [
    page('campaigns', 'Opportunities', '/campaigns', 'campaigns', 'An offer for each group of customers that still makes a profit.', ['You can start it now, plan it, or save it for approval.']),
    page('campaigns/approve', 'To approve', '/campaigns', 'campaigns', 'Campaigns that your team or an AI app prepared.', ['Nobody gets an offer before you approve it.', 'The discount and the customers are checked again when you approve.']),
    page('campaigns/results', 'Results', '/campaigns', 'campaigns', 'What each campaign brought.', ['Sample customers can never see an offer, so they do not count.']),
    page('campaigns/coupons', 'Coupons', '/coupons', 'campaigns', 'Codes that every shopper can use once.', ['A code skips products on which you would earn too little.']),
    page('festivals', 'Festival plan', '/festivals', 'campaigns', 'The next big shopping days, and what to prepare.', ['Stock and offers are worked out from your own sales.']),
    page('whatsapp', 'WhatsApp', '/whatsapp', 'campaigns', 'Links your number with a QR code, and shows what was sent.', ['Use a spare number, not your private one.', 'Shoppers join by writing to you first.'], 'Channels'),
    page('email', 'Email', '/email', 'campaigns', 'Connects your email address, and shows what was sent.', ['Use an app password, never your real one.', 'Every offer has a link to stop them.'], 'Channels'),
  ] },
  { id: 'automation', group: 'Growth', label: 'Automation', short: 'Rules', icon: 'rules', pages: [
    page('automation', 'Rules', '/automations', 'campaigns', 'Small jobs the shop does alone, inside the limits you set.', ['Try a rule first. It shows what it would do now, and changes nothing.', 'A rule can also ask you before it acts.']),
    page('automation/log', 'Log', '/automations/log', 'campaigns', 'What each rule did, when and why.', ['You can take back a price or stock change here.']),
  ] },
  { id: 'products', group: 'Growth', label: 'Products', icon: 'products', pages: [
    page('products', 'Catalogue', '/products', 'products', 'Prices, costs and stock. The shop shows a change at once.', ['Type a number and press Enter to save it.', 'Your real cost makes the profit figures right.']),
    page('products/health', 'Product health', '/product-health', 'products', 'Which products need work, and what to do.', ['Each product gets a score from its sales, stock, returns, reviews and text.']),
    page('products/writer', 'AI writer', '/product-texts', 'products', 'Better names and texts for your products, written by AI.', ['You see the old and the new text side by side.', 'The shop changes only after you press “Use it”.']),
    page('ideas', 'Ideas', '/ideas', 'products', 'What to restock and what to make cheaper.', ['One click makes the change, and one more takes it back.']),
    page('products/together', 'Bought together', '/together', 'products', 'Which products end up in the same order.', ['Show them together in the shop to sell both.']),
    page('reviews', 'Reviews', '/reviews', 'products', 'What shoppers wrote after their delivery.', ['Hide a review, and shoppers no longer see it.']),
  ] },
  { id: 'customers', group: 'Growth', label: 'Customers', icon: 'people', pages: [
    page('customers', 'All customers', '/customers', 'customers', 'Who buys, who left, and what each one ordered.', ['Choose a group on the left, then make an offer to it.']),
    page('customers/live', 'Live shoppers', '/insights/live', 'customers', 'Who is in the shop right now, and what they look at.', ['Shoppers have no name here until they tell you one.']),
    page('customers/repeat', 'Repeat buyers', '/insights/repeat', 'customers', 'How many customers come back, and after how long.', ['Each row is a month of new customers.']),
    page('inbox', 'Inbox', '/inbox', 'customers', 'WhatsApp chats with your customers. The AI answers first.', ['Take over a chat before you write, and hand it back after.']),
  ] },
  { id: 'insights', group: 'Insights', label: 'Shopper insights', short: 'Insights', icon: 'chart', pages: [
    page('insights', 'Path to purchase', '/insights/funnel', 'customers', 'How many shoppers look, add to the cart, and buy.', ['The weakest step is marked. Work on that one first.']),
    page('insights/time', 'Best time', '/insights/time', 'campaigns', 'The hours and days on which shoppers buy.', ['Send your offers shortly before a dark square.']),
    page('insights/searches', 'Searches', '/insights/searches', 'products', 'What shoppers look for, and what they do not find.', ['Searches without a result show you what to sell next.']),
  ] },
  { id: 'reports', group: 'Insights', label: 'Reports', icon: 'columns', pages: [
    page('reports', 'Report builder', '/report', 'money', 'Group your orders any way you like.', ['Click a column name to sort.', 'Download gives you the table for Excel.']),
    page('reports/owner', 'Owner report', '/owner-report', 'money', 'Everything about your shop on one page, ready to print or send.', ['Let the shop email it to you every week.']),
    page('reports/score', 'Shop score', '/score', 'money', 'How healthy your shop is, out of 100, and how to raise it.', ['Each part says what it counts and what to do next.']),
    page('dip', 'Why sales changed', '/dip', 'money', 'Finds what moved your sales up or down.', ['It compares two periods, product by product.']),
  ] },
  { id: 'mcp', group: 'Workspace', label: 'Connect AI (MCP)', icon: 'plug', pages: [
    page('ai', 'AI apps (MCP)', '/connections', 'orders', 'Run your shop from ChatGPT, Claude or Gemini.', ['Connect your app once. After that, just ask.', 'The app works with your role, so it can never do more than you.']),
    page('memory', 'Shop memory', '/memory', 'team', 'Goals and rules that every AI app follows.', ['Write “never discount watches”, and no AI app will.']),
  ] },
  { id: 'workspace', group: 'Workspace', label: 'Team', icon: 'team', pages: [
    page('team', 'Team', '/team', 'team', 'Who works here, and what each person may do.', ['Each person gets their own login code.', 'Removing someone stops their login and their AI apps at once.']),
  ] },
];

export const PAGES = SECTIONS.flatMap((section) => section.pages.map((one) => ({ ...one, section })));

/** Finds the page for an address such as campaigns/cart. The longest match wins. */
export const pageFor = (address: string) =>
  PAGES.filter(({ path }) => address === path || (path && address.startsWith(`${path}/`))).sort((a, b) => b.path.length - a.path.length)[0] ?? PAGES[0];
