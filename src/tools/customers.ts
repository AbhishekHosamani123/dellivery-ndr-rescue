/** Tools for customers, campaigns, coupons and messages. */

import { z } from 'zod';
import { at, date, PAGE, query, type Row, type Toolbox } from './kit.ts';

const CUSTOMER_GROUPS = ['checkout', 'cart', 'interested', 'best', 'sleeping', 'repeat', 'once'] as const;

export function customerTools({ tool, send }: Toolbox): void {
  tool('look', 'list_customer_groups', 'Customer groups', 'Who left a cart, who went quiet and who buys most, with the discount and message we suggest for each group. "most" is the biggest discount that still makes a profit. "ready" are people who can get an offer now, "real" leaves out the made-up sample customers.', {},
    async () => (await send('/campaigns')).suggestions.map(({ example, ...group }: Row) => group));

  tool('look', 'list_customers', 'List customers', 'Customers with their city, group, orders and spending, best first. Names are hidden.',
    { group: z.enum(CUSTOMER_GROUPS).optional(), city: z.string().optional(), page: PAGE },
    async ({ group, city, page }) => {
      const list = await send(`/customers?${query({ group, q: city, page })}`);
      return { total: list.total, everyone: list.everyone, groups: list.groups, rows: list.rows.map(({ city, group, orders, spent, last, whatsapp, sample }: Row) => ({ city, group, orders, spent, last_order: last ? date(last) : null, whatsapp, sample })) };
    });

  tool('look', 'list_campaigns', 'List campaigns', 'Campaigns that wait for approval, and started ones with how many people saw the offer, ordered with its code, and what that brought.', {},
    async () => { const { campaigns, proposals } = await send('/campaigns'); return { waiting_for_approval: proposals.filter(({ state }: Row) => state === 'waiting'), started: campaigns }; });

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

  tool('change', 'stop_campaign', 'Stop a campaign', 'Ends a campaign and its coupon code now.', { campaign_id: z.number().int() }, ({ campaign_id }) => send(`/campaigns/${campaign_id}/stop`, 'POST'));

  tool('look', 'list_coupons', 'List coupons', 'Every coupon code with its discount, end and uses.', {}, () => send('/coupons'));

  tool('change', 'create_coupon', 'Create a coupon', 'Makes a code that every shopper can use once. It works at once.',
    { code: z.string().describe('4 to 20 letters and numbers'), percent: z.number().int().min(1).max(50), days: z.number().int().min(1).max(365) }, (input) => send('/coupons', 'POST', input));

  tool('careful', 'end_coupon', 'End a coupon', 'The code stops working now. The code of a campaign ends with stop_campaign.', { code: z.string() }, ({ code }) => send(`/coupons/${at(code)}/end`, 'POST'));

  tool('look', 'get_whatsapp_status', 'WhatsApp status', 'Whether WhatsApp is connected, how many shoppers asked for messages, and how many said STOP.', {}, async () => { const { state, subscribers, out } = await send('/whatsapp'); return { state, subscribers, said_stop: out }; });
}
