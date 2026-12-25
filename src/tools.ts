/**
 * What an AI can do for the merchant. ChatGPT, Claude and Gemini get this list through `mcp.ts`, and the chat in the
 * dashboard through `routes/ask.ts`. Each tool calls the same route as the dashboard, so the same checks apply.
 */

import { z } from 'zod';
import { maskPersonalData } from './address.ts';
import type { Policy } from './agent.ts';
import { productById } from './catalogue.ts';
import type { ShopOrder } from './orders.ts';
import { GROUPINGS, type Grouping } from './reports.ts';

export type Call = (path: string, init?: RequestInit) => Response | Promise<Response>;
type Row = Record<string, any>;

/** `careful` marks what cannot be undone or reaches customers, so the AI asks the merchant first. */
export type Kind = 'look' | 'change' | 'careful';
export interface Table { title: string; columns: string[]; rows: (string | number)[][] }
export interface Tool {
  kind: Kind; name: string; title: string; about: string; shape: z.ZodRawShape; run: (input: any) => Promise<unknown>;
  /** The chat in the dashboard shows this result itself, so the model never sees the personal data in it. */
  table?: (result: any) => Table;
}

const ORDER_STATUS = ['new', 'packed', 'shipped', 'delivered', 'failed', 'returned', 'cancelled'] as const;
const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED'] as const;
const CUSTOMER_GROUPS = ['checkout', 'cart', 'interested', 'best', 'sleeping', 'repeat', 'once'] as const;
const LANGUAGES = ['en', 'hinglish', 'hi', 'ta'] as const;

const date = (at: number) => new Date(at).toISOString();

/** An order without the customer's name, address and contact details. */
export const showOrder = ({ chat, name, customer, to, notes = [], ...order }: ShopOrder & Row) => ({
  ...order,
  notes: notes.map(({ text, at }: Row) => ({ text: maskPersonalData(text, name ?? ''), at: date(at) })),
  at: date(order.at),
  lines: order.lines.map((line) => ({ product: productById(line.id)?.name ?? line.id, ...line })),
  history: order.history.map((step) => ({ ...step, at: date(step.at) })),
  chat_id: chat,
});

/** A failed delivery without the customer's name, phone number and address. */
export function showDelivery({ event, conversation, messages, timeline }: Row) {
  const hide = (text: unknown) => maskPersonalData(String(text ?? ''), event.customer.name);
  return {
    tracking_number: event.awb,
    brand: event.brand,
    reason: event.reason_code,
    courier_remark: hide(event.courier_remark),
    attempt: event.attempt_no,
    to_collect: event.cod_amount,
    city: event.address.city,
    items: event.items.map(({ name, qty }: Row) => ({ name, qty })),
    chat: conversation && { id: conversation.id, status: conversation.status, language: conversation.language, handled_by: conversation.controller, rescued: !!conversation.rescued },
    messages: messages.map((message: Row) => ({ ...message, text: hide(message.text) })),
    timeline: timeline.map((step: Row) => ({ ...step, detail: hide(step.detail) })),
  };
}

/** `contacts`: the merchant allowed this AI to read names, phone numbers and addresses. */
export function toolsFor(call: Call, contacts = false): Tool[] {
  const tools: Tool[] = [];
  function tool<Shape extends z.ZodRawShape>(kind: Kind, name: string, title: string, about: string, shape: Shape, run: (input: z.infer<z.ZodObject<Shape>>) => Promise<unknown>, table?: Tool['table']) {
    tools.push({ kind, name, title, about, shape, run, table });
  }

  const send = async (path: string, method = 'GET', body?: unknown) => {
    const response = await call(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = (await response.json()) as any;
    if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
    return data;
  };
  const query = (values: Row) => new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]));
  const at = encodeURIComponent;

  const page = z.number().int().min(1).optional().describe('Page number, from 1');
  const orderId = z.string().describe('Order number, for example SH-AB12CD34EF');
  const tracking = z.string().describe('Tracking number of the failed delivery');
  const chatId = z.string().describe('chat.id from get_failed_delivery');

  // Looking

  tool('look', 'list_tasks', 'List tasks', 'Everything that waits for a person, urgent first: orders, customers, campaigns to approve, stock, prices and tasks of the team.', {},
    async () => { const { open, skipped, done } = await send('/tasks'); return { open: open.map(({ act, link, ...task }: Row) => task), skipped: skipped.length, done: done.slice(0, 10) }; });

  tool('look', 'make_report', 'Make a report', 'Orders, pieces, sales, profit and returns, grouped any way you need. Use it for every question about figures that the other tools do not answer.',
    {
      by: z.enum(Object.keys(GROUPINGS) as [Grouping, ...Grouping[]]), days: z.number().int().min(1).max(180).optional().describe('The last days to count. The default is 30'),
      city: z.string().optional(), status: z.enum(ORDER_STATUS).optional(), product_id: z.string().optional().describe('Only orders with this product'),
    },
    ({ by, days = 30, city, status, product_id }) => send(`/report?${query({ by, days, city, status, product: product_id })}`));

  tool('look', 'get_overview', 'Sales overview', 'Sales, orders, average order, delivery success, best sellers, low stock and what is waiting, compared with the period before.',
    { days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe('Period in days. The default is 30') },
    ({ days = 30 }) => send(`/overview?days=${days}`));

  tool('look', 'list_orders', 'List orders', 'Orders, newest first. "next" shows which status an order can move to.',
    { status: z.enum(ORDER_STATUS).optional().describe('"new" means it still has to be packed'), view: z.enum(['late', 'free', 'big', 'real']).optional().describe('late: waits over a day. free: nobody does it yet. big: ₹2,000 or more. real: no made-up samples'), search: z.string().optional().describe('Order number, city or product'), page },
    async ({ status, view, search, page }) => {
      const list = await send(`/orders?${query({ status, view, q: search, page })}`);
      return { ...list, rows: list.rows.map(showOrder) };
    });

  tool('look', 'get_order', 'Show an order', 'One order with its items, history and rescue chat.', { order_id: orderId },
    async ({ order_id }) => showOrder(await send(`/orders/${at(order_id)}`)));

  tool('look', 'list_products', 'List products', 'Every product with its id, price, stock and pieces sold in 30 days. A hidden product is not on sale.', {}, () => send('/products'));

  tool('look', 'list_customer_groups', 'Customer groups', 'Who left a cart, who went quiet and who buys most, with the discount and message we suggest for each group. "most" is the biggest discount that still makes a profit. "ready" are people who can get an offer now, "real" leaves out the made-up sample customers.', {},
    async () => (await send('/campaigns')).suggestions.map(({ example, ...group }: Row) => group));

  tool('look', 'list_customers', 'List customers', 'Customers with their city, group, orders and spending, best first. Names are hidden.',
    { group: z.enum(CUSTOMER_GROUPS).optional(), city: z.string().optional(), page },
    async ({ group, city, page }) => {
      const list = await send(`/customers?${query({ group, q: city, page })}`);
      return { total: list.total, everyone: list.everyone, groups: list.groups, rows: list.rows.map(({ city, group, orders, spent, last, whatsapp, sample }: Row) => ({ city, group, orders, spent, last_order: last ? date(last) : null, whatsapp, sample })) };
    });

  tool('look', 'list_campaigns', 'List campaigns', 'Campaigns that wait for approval, and started ones with how many people saw the offer, ordered with its code, and what that brought.', {},
    async () => { const { campaigns, proposals } = await send('/campaigns'); return { waiting_for_approval: proposals.filter(({ state }: Row) => state === 'waiting'), started: campaigns }; });

  tool('look', 'list_coupons', 'List coupons', 'Every coupon code with its discount, end and uses.', {}, () => send('/coupons'));

  tool('look', 'list_reviews', 'List reviews', 'What shoppers wrote about products, newest first.', {}, async () => (await send('/reviews')).map(({ text, ...one }: Row) => ({ ...one, text: maskPersonalData(String(text ?? ''), '') })));

  tool('look', 'list_team', 'List the team', 'Who works in the shop, their role, and how many open orders each one has.', {}, () => send('/team'));

  tool('look', 'list_activity', 'Show the activity log', 'Who changed what, newest first. "app" is the AI app that did it for a person.', { who: z.enum(['people', 'ai']).optional(), page }, ({ who, page }) => send(`/activity?${query({ who, page })}`));

  tool('look', 'get_whatsapp_status', 'WhatsApp status', 'Whether WhatsApp is connected, how many shoppers asked for messages, and how many said STOP.', {}, async () => { const { state, subscribers, out } = await send('/whatsapp'); return { state, subscribers, said_stop: out }; });

  tool('look', 'get_profit', 'Profit and returns', 'Sales, product costs, discounts, returns and profit, in total and by product, compared with the period before.',
    { days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe('Period in days. The default is 30') },
    ({ days = 30 }) => send(`/money?days=${days}`));

  tool('look', 'list_ideas', 'Ideas for stock and prices', 'What to restock and what to make cheaper, and the changes made so far.', {}, () => send('/ideas'));

  tool('look', 'list_failed_deliveries', 'List failed deliveries', 'Deliveries that failed, with how the AI agent\'s chat is going.',
    { status: z.enum(['waiting', 'open', 'needs_ops', 'rescued', 'resolved', 'closed', 'opted_out']).optional().describe('"waiting" means not contacted yet. "needs_ops" means a person should answer'), search: z.string().optional().describe('Tracking number'), page },
    async ({ status, search, page }) => {
      const list = await send(`/shipments?${query({ status, q: search, page })}`);
      return { ...list, rows: list.rows.map(({ id, awb, name, last_message, ...row }: Row) => ({ tracking_number: awb, chat_id: id, ...row, last_message: last_message && maskPersonalData(last_message, name) })) };
    });

  tool('look', 'get_failed_delivery', 'Show a failed delivery', 'One failed delivery with its chat and history. Names, phone numbers and addresses are hidden.', { tracking_number: tracking },
    async ({ tracking_number }) => showDelivery(await send(`/shipments/${at(tracking_number)}`)));

  tool('look', 'get_rescue_results', 'Rescue results', 'How many failed deliveries were contacted and rescued, how long it took and what the AI cost.', {}, () => send('/metrics'));

  tool('look', 'get_agent_rules', 'Show the agent rules', 'Tone, languages and permissions of the rescue agent for each brand. A brand that is missing uses the standard rules.', {}, () => send('/brands'));

  // Changing

  tool('careful', 'move_order', 'Update an order', 'Moves an order to its next status. An order cannot go back. For a failed delivery use report_failed_delivery.',
    { order_id: orderId, status: z.enum(['packed', 'shipped', 'delivered', 'returned', 'cancelled']) },
    async ({ order_id, status }) => showOrder(await send(`/orders/${at(order_id)}/status`, 'POST', { status })));

  tool('careful', 'report_failed_delivery', 'Report a failed delivery', 'Marks a shipped order as failed. The rescue agent messages the customer at once.',
    { order_id: orderId, reason: z.enum(REASONS), language: z.enum(LANGUAGES).describe("The customer's language") },
    async ({ order_id, reason, language }) => showOrder(await send(`/orders/${at(order_id)}/fail`, 'POST', { reason, language })));

  tool('change', 'create_campaign', 'Create a campaign', 'Saves an offer for a customer group. Nobody gets it before it is approved, in the dashboard or with approve_campaign. A new one replaces the waiting one of the same group.',
    {
      group: z.enum(CUSTOMER_GROUPS),
      percent: z.number().int().min(1).max(50).describe('Discount. Not above "most" from list_customer_groups'),
      message: z.string().max(500).optional().describe('Must contain {product}, {offer} and {code}. {name} and {until} are allowed. Leave it out to use the suggested message'),
      days: z.number().int().min(1).max(30).optional().describe('How long the code works. The default is 3'),
      whatsapp: z.boolean().optional().describe('Also send it on WhatsApp to customers who asked for messages'),
    },
    (input) => send('/campaigns', 'POST', { ...input, propose: true }));

  tool('careful', 'approve_campaign', 'Approve a campaign', 'Starts a waiting campaign. Everyone in the group gets the offer. Show the merchant the group, number of people, discount and message, and approve only after a clear yes.', { proposal_id: z.number().int().describe('id from waiting_for_approval in list_campaigns, or from create_campaign') },
    ({ proposal_id }) => send(`/campaigns/proposals/${proposal_id}`, 'POST', { yes: true }));

  tool('change', 'reject_campaign', 'Reject a campaign', 'Removes a waiting campaign. Nobody gets it.', { proposal_id: z.number().int() }, ({ proposal_id }) => send(`/campaigns/proposals/${proposal_id}`, 'POST', { yes: false }));

  tool('change', 'create_coupon', 'Create a coupon', 'Makes a code that every shopper can use once. It works at once.',
    { code: z.string().describe('4 to 20 letters and numbers'), percent: z.number().int().min(1).max(50), days: z.number().int().min(1).max(365) }, (input) => send('/coupons', 'POST', input));

  tool('careful', 'end_coupon', 'End a coupon', 'The code stops working now. The code of a campaign ends with stop_campaign.', { code: z.string() }, ({ code }) => send(`/coupons/${at(code)}/end`, 'POST'));

  tool('change', 'show_review', 'Hide or show a review', 'Decides whether shoppers see a review.', { review_id: z.number().int(), visible: z.boolean() }, ({ review_id, visible }) => send(`/reviews/${review_id}`, 'POST', { hidden: !visible }));

  tool('careful', 'move_orders', 'Update many orders', 'Moves up to 100 orders to their next status. Orders that cannot take the step are returned as refused.',
    { order_ids: z.array(z.string()).min(1).max(100), status: z.enum(['packed', 'shipped', 'delivered']) }, ({ order_ids, status }) => send('/orders/bulk', 'POST', { ids: order_ids, status }));

  tool('change', 'assign_orders', 'Assign orders', 'Gives orders to one person of the team, or frees them.',
    { order_ids: z.array(z.string()).min(1).max(100), member_id: z.string().describe('id from list_team. Leave it empty to free the orders') }, ({ order_ids, member_id }) => send('/orders/bulk', 'POST', { ids: order_ids, member: member_id }));

  tool('change', 'add_order_note', 'Write a note on an order', 'A note for the team. The customer never sees it.', { order_id: orderId, text: z.string().min(1).max(1000) }, ({ order_id, text }) => send(`/orders/${at(order_id)}/notes`, 'POST', { text }));

  tool('change', 'add_task', 'Add a task', 'Adds a task for the team.',
    { title: z.string().min(1).max(120), detail: z.string().max(500).optional(), member_id: z.string().optional().describe('id from list_team'), urgent: z.boolean().optional(), due: z.iso.date().optional().describe('For example 2026-12-31') },
    ({ title, detail, member_id, urgent, due }) => send('/tasks', 'POST', { title, detail, member: member_id, urgent, due: due && Date.parse(`${due}T18:00:00+05:30`) }));

  tool('change', 'finish_task', 'Finish a task', 'Marks a task of the team as done. Its key starts with "todo-". Other tasks finish by themselves when the work is done.', { key: z.string() }, ({ key }) => send(`/tasks/${at(key)}/done`, 'POST'));

  tool('change', 'skip_task', 'Skip a task', 'Hides a suggested task for a week.', { key: z.string() }, ({ key }) => send(`/tasks/${at(key)}/skip`, 'POST', {}));

  tool('change', 'stop_campaign', 'Stop a campaign', 'Ends a campaign and its coupon code now.', { campaign_id: z.number().int() }, ({ campaign_id }) => send(`/campaigns/${campaign_id}/stop`, 'POST'));

  tool('change', 'use_idea', 'Use an idea', 'Makes the stock or price change of one idea from list_ideas. It can be undone.', { kind: z.enum(['stock', 'price']), product_id: z.string() }, ({ kind, product_id }) => send('/ideas', 'POST', { kind, product: product_id }));

  tool('change', 'undo_idea', 'Undo an idea', 'Takes back a change that was made with use_idea.', { change_id: z.number().int().describe('id from "done" in list_ideas') }, ({ change_id }) => send(`/ideas/${change_id}/undo`, 'POST'));

  tool('change', 'change_product', 'Change a product', 'Changes the price, your cost, the stock, or whether a product is on sale. The shop shows it at once.',
    { product_id: z.string().describe('id from list_products'), price: z.number().int().optional().describe('New price in rupees'), cost: z.number().int().optional().describe('What one piece costs the merchant, in rupees'), stock: z.number().int().optional().describe('New number of pieces in stock'), on_sale: z.boolean().optional() },
    async ({ product_id, price, cost, stock, on_sale }) => {
      if ([price, cost, stock, on_sale].every((one) => one === undefined)) throw new Error('Say what to change: price, cost, stock or on_sale.');
      await send(`/products/${at(product_id)}`, 'PUT', { price, cost, stock, hidden: on_sale === undefined ? undefined : !on_sale });
      return (await send('/products')).find((product: Row) => product.id === product_id);
    });

  tool('careful', 'start_rescue_chat', 'Contact a customer', 'The rescue agent messages the customer of one failed delivery that was not contacted yet.', { tracking_number: tracking },
    async ({ tracking_number }) => {
      await send(`/shipments/${at(tracking_number)}/contact`, 'POST');
      return showDelivery(await send(`/shipments/${at(tracking_number)}`));
    });

  tool('careful', 'contact_next_customers', 'Contact 20 customers', 'The rescue agent messages the next 20 customers who were not contacted yet.', {}, () => send('/contact-next', 'POST'));

  tool('change', 'set_chat_handler', 'Take over or hand back a chat', 'Decides who answers the customer: a person, or the AI agent. Take over before you send a message.',
    { chat_id: chatId, handler: z.enum(['person', 'agent']) },
    ({ chat_id, handler }) => send(`/conversations/${at(chat_id)}/${handler === 'person' ? 'takeover' : 'release'}`, 'POST'));

  tool('careful', 'send_message', 'Message a customer', 'Sends a message to the customer as the delivery team. It works only after a person took over the chat.',
    { chat_id: chatId, text: z.string().min(1).max(1000) },
    ({ chat_id, text }) => send(`/conversations/${at(chat_id)}/messages`, 'POST', { text }));

  tool('careful', 'send_reminder', 'Remind a customer', 'Sends the planned reminder now to a customer who has not answered. If the customer already had one, the chat goes to a person instead. "sent" says whether a reminder went out.', { chat_id: chatId },
    ({ chat_id }) => send(`/conversations/${at(chat_id)}/remind`, 'POST'));

  tool('change', 'change_agent_rules', 'Change the agent rules', 'Changes how the rescue agent talks for a brand and what it may offer. What you leave out stays the same.',
    { brand: z.string(), tone: z.enum(['formal', 'friendly']).optional(), languages: z.array(z.enum(LANGUAGES)).min(1).optional(), may_offer_online_payment: z.boolean().optional(), may_accept_cancellation: z.boolean().optional() },
    async ({ brand, tone, languages, may_offer_online_payment, may_accept_cancellation }) => {
      const { brands } = (await send('/metrics')) as { brands: string[] };
      if (!brands.includes(brand)) throw new Error(`No such brand. The brands are: ${brands.join(', ')}.`);
      const old: Policy = (await send('/brands'))[brand] ?? { tone: 'formal', languages: [...LANGUAGES], allowPrepaid: true, allowCancel: true };
      const rules = { tone: tone ?? old.tone, languages: languages ?? old.languages, allowPrepaid: may_offer_online_payment ?? old.allowPrepaid, allowCancel: may_accept_cancellation ?? old.allowCancel };
      await send(`/brands/${at(brand)}`, 'PUT', rules);
      return rules;
    });

  return tools;
}
