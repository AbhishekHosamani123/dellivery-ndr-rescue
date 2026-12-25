/** Tools for orders and failed deliveries. */

import { z } from 'zod';
import { maskPersonalData } from '../address.ts';
import type { Policy } from '../agent.ts';
import { lineName, type ShopOrder } from '../orders.ts';
import { at, date, LANGUAGES, PAGE, query, type Row, type Toolbox } from './kit.ts';

export const ORDER_STATUS = ['new', 'packed', 'shipped', 'delivered', 'failed', 'returned', 'cancelled'] as const;
const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED'] as const;

/** An order. The customer's name and contact details are only in it when the merchant allowed that. */
export const showOrder = ({ chat, name, customer, to, rescue, notes = [], ...order }: ShopOrder & Row, contacts = false) => ({
  ...order,
  ...(contacts && { customer: { name, ...to } }),
  ...(rescue !== undefined && { rescue: rescue && (contacts ? rescue : { ...rescue, agreed: rescue.agreed && { ...rescue.agreed, address: rescue.agreed.address ? 'Changed' : null } }) }),
  notes: notes.map(({ text, at }: Row) => ({ text: maskPersonalData(text, name ?? ''), at: date(at) })),
  at: date(order.at),
  lines: order.lines.map(({ name, ...line }) => ({ product: lineName({ name, ...line }), ...line })),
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

export function orderTools({ tool, send }: Toolbox, contacts: boolean): void {
  const orderId = z.string().describe('Order number, for example SH-AB12CD34EF');
  const tracking = z.string().describe('Tracking number of the failed delivery');
  const chatId = z.string().describe('chat.id from get_failed_delivery');
  const show = (order: ShopOrder & Row) => showOrder(order, contacts);

  tool('look', 'list_orders', 'List orders', 'Orders, newest first. "next" shows which status an order can move to.',
    { status: z.enum(ORDER_STATUS).optional().describe('"new" means it still has to be packed'), view: z.enum(['late', 'free', 'big', 'real']).optional().describe('late: waits over a day. free: nobody does it yet. big: ₹2,000 or more. real: no made-up samples'), search: z.string().optional().describe('Order number, city or product'), page: PAGE },
    async ({ status, view, search, page }) => {
      const list = await send(`/orders?${query({ status, view, q: search, page })}`);
      return { ...list, rows: list.rows.map(show) };
    });

  tool('look', 'get_order', 'Show an order', 'One order with its items, history and rescue chat.', { order_id: orderId },
    async ({ order_id }) => show(await send(`/orders/${at(order_id)}`)));

  tool('careful', 'move_order', 'Update an order', 'Moves an order to its next status. An order cannot go back. For a failed delivery use report_failed_delivery.',
    { order_id: orderId, status: z.enum(['packed', 'shipped', 'delivered', 'returned', 'cancelled']) },
    async ({ order_id, status }) => show(await send(`/orders/${at(order_id)}/status`, 'POST', { status })));

  tool('careful', 'move_orders', 'Update many orders', 'Moves up to 100 orders to their next status. Orders that cannot take the step are returned as refused.',
    { order_ids: z.array(z.string()).min(1).max(100), status: z.enum(['packed', 'shipped', 'delivered']) }, ({ order_ids, status }) => send('/orders/bulk', 'POST', { ids: order_ids, status }));

  tool('change', 'assign_orders', 'Assign orders', 'Gives orders to one person of the team, or frees them.',
    { order_ids: z.array(z.string()).min(1).max(100), member_id: z.string().describe('id from list_team. Leave it empty to free the orders') }, ({ order_ids, member_id }) => send('/orders/bulk', 'POST', { ids: order_ids, member: member_id }));

  tool('change', 'add_order_note', 'Write a note on an order', 'A note for the team. The customer never sees it.', { order_id: orderId, text: z.string().min(1).max(1000) }, ({ order_id, text }) => send(`/orders/${at(order_id)}/notes`, 'POST', { text }));

  tool('careful', 'report_failed_delivery', 'Report a failed delivery', 'Marks a shipped order as failed. The rescue agent messages the customer at once.',
    { order_id: orderId, reason: z.enum(REASONS), language: z.enum(LANGUAGES).describe("The customer's language") },
    async ({ order_id, reason, language }) => show(await send(`/orders/${at(order_id)}/fail`, 'POST', { reason, language })));

  tool('look', 'list_failed_deliveries', 'List failed deliveries', 'Deliveries that failed, with how the AI agent\'s chat is going.',
    { status: z.enum(['waiting', 'open', 'needs_ops', 'rescued', 'resolved', 'closed', 'opted_out']).optional().describe('"waiting" means not contacted yet. "needs_ops" means a person should answer'), search: z.string().optional().describe('Tracking number'), page: PAGE },
    async ({ status, search, page }) => {
      const list = await send(`/shipments?${query({ status, q: search, page })}`);
      return { ...list, rows: list.rows.map(({ id, awb, name, last_message, ...row }: Row) => ({ tracking_number: awb, chat_id: id, ...row, last_message: last_message && maskPersonalData(last_message, name) })) };
    });

  tool('look', 'get_failed_delivery', 'Show a failed delivery', 'One failed delivery with its chat and history. Names, phone numbers and addresses are hidden.', { tracking_number: tracking },
    async ({ tracking_number }) => showDelivery(await send(`/shipments/${at(tracking_number)}`)));

  tool('look', 'get_rescue_results', 'Rescue results', 'How many failed deliveries were contacted and rescued, how long it took and what the AI cost.', {}, () => send('/metrics'));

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

  tool('careful', 'call_customer', 'Call a customer', 'The rescue agent rings the customer of a failed delivery in the browser where the chat is open, and talks in English, Hindi or Tamil. Use it when the chat stays without an answer.', { chat_id: chatId },
    ({ chat_id }) => send(`/conversations/${at(chat_id)}/call`, 'POST'));

  tool('look', 'get_agent_rules', 'Show the agent rules', 'Tone, languages and permissions of the rescue agent for each brand. A brand that is missing uses the standard rules.', {}, () => send('/brands'));

  tool('change', 'change_agent_rules', 'Change the agent rules', 'Changes how the rescue agent talks for a brand and what it may offer. What you leave out stays the same.',
    { brand: z.string(), tone: z.enum(['formal', 'friendly']).optional(), languages: z.array(z.enum(LANGUAGES)).min(1).optional(), may_offer_online_payment: z.boolean().optional(), may_accept_cancellation: z.boolean().optional(), may_call: z.boolean().optional().describe('Ring the customer when nobody answers the chat') },
    async ({ brand, tone, languages, may_offer_online_payment, may_accept_cancellation, may_call }) => {
      const { brands } = (await send('/metrics')) as { brands: string[] };
      if (!brands.includes(brand)) throw new Error(`No such brand. The brands are: ${brands.join(', ')}.`);
      const old: Policy = (await send('/brands'))[brand] ?? { tone: 'formal', languages: [...LANGUAGES], allowPrepaid: true, allowCancel: true };
      const rules = { tone: tone ?? old.tone, languages: languages ?? old.languages, allowPrepaid: may_offer_online_payment ?? old.allowPrepaid, allowCancel: may_accept_cancellation ?? old.allowCancel, calls: may_call ?? old.calls === true };
      await send(`/brands/${at(brand)}`, 'PUT', rules);
      return rules;
    });
}
