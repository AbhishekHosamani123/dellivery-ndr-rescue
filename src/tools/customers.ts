/** Tools for customers, campaigns and coupons. */

import { z } from 'zod';
import { afterOffer, type PersonOffer, type Why } from '../offers.ts';
import { at, date, PAGE, query, type Row, type Toolbox } from './kit.ts';

const CUSTOMER_GROUPS = ['checkout', 'cart', 'interested', 'best', 'sleeping', 'repeat', 'once'] as const;
const REASONS: [Why, ...Why[]] = ['discount', 'people', 'time', 'other'];
/** With these, an answer stays short enough for every AI app. */
const MOST_PEOPLE = 20;
const MOST_CAMPAIGNS = 10;
const NO_CONTACTS = 'This app may not read contact details. The owner or a manager can allow it: open “Ask AI” in the dashboard, disconnect this app, connect it again, and tick “It may read them” under “Contact details of customers”. The dashboard also has the list, under Customers.';

const day = (time: number | null | undefined) => (time ? date(time) : null);
const ways = ({ whatsapp, email }: Row) => ['shop', ...(whatsapp ? ['whatsapp'] : []), ...(email ? ['email'] : [])];

/** One person with the offer that fits them, without their name. */
const showOffer = ({ id, city, sample, reason, product, percent, safe, channels, intent }: PersonOffer) => ({
  customer_id: id, city, sample, why: reason, product: product!.name, price: product!.price, cost: product!.cost, percent, most: safe, you_keep: afterOffer(product!, percent).left, reached_in: channels, interest: intent.score,
});

/** Some AI apps swallow words in curly brackets, so the blanks of a message travel as [name]. */
const shown = (message?: string) => message?.replace(/\{(\w+)\}/g, '[$1]');

const readBlanks = (message?: string) => message?.replace(/\[(name|product|offer|code|until)\]/g, '{$1}');

const showCampaign = ({ id, group, status, least, percent, starts, ends, people, samples, given, held, reached, opened, buyers, heldBuyers, orders, sales, discounts, profit, verdict, ...one }: Row) => ({
  campaign_id: id, group, status, percent: least === percent ? percent : `${least} to ${percent}`, channels: ways(one), starts: date(starts), ends: date(ends), people, samples,
  got_the_offer: { people: given, reached, opened, ordered: buyers }, got_nothing: { people: held, ordered: heldBuyers }, orders, sales, discounts, profit, result: verdict.text,
});

export function customerTools({ tool, send }: Toolbox, contacts: boolean): void {
  const customerId = z.string().describe('customer_id from another tool');
  const proposalId = z.number().int().describe('proposal_id from list_campaigns or create_campaign');

  /** All that the merchant must know before they say yes. */
  const showProposal = async (id: number) => {
    const { rows, message, percent, fitted, days, starts, problem, state, group, by, app, ...one } = await send(`/campaigns/proposals/${id}`);
    const sums = rows.map(({ product, percent }: PersonOffer) => afterOffer(product!, percent));
    const sum = (key: 'off' | 'left') => sums.reduce((total: number, one: Row) => total + one[key], 0);
    return {
      proposal_id: id, state, problem, group, made_by: app ?? by, people: rows.length, samples: rows.filter(({ sample }: Row) => sample).length, channels: ways(one), message: shown(message), starts: day(starts) ?? 'after the yes', days,
      discount: fitted ? `fits each person, up to ${percent}%` : `${percent}% for all`, if_all_buy: { discounts: sum('off'), you_keep: sum('left') },
      offers: rows.slice(0, MOST_PEOPLE).map((row: PersonOffer & Row) => ({ ...showOffer(row), message: row.message === message ? undefined : shown(row.message) })),
    };
  };

  tool('look', 'list_customer_groups', 'Customer groups', 'Who only looked, left a cart, stopped at checkout or went quiet, with the discount and message we suggest. "ready" can get an offer now, and "real" leaves out made-up samples. "worth" is the money that waits. Everyone gets a discount from "least" to "percent", and "most" is the biggest safe one. "rests" says why a group must wait.', {},
    async () => (await send('/campaigns')).suggestions.map(({ waiting, ...group }: Row) => group));

  tool('look', 'list_customers', 'List customers', 'Customers with their city, group, orders, spending, and interest in buying now, from 0 to 100. Names are hidden.',
    { group: z.enum(CUSTOMER_GROUPS).optional(), city: z.string().optional(), sort: z.enum(['spent', 'last', 'orders', 'intent']).optional().describe('Highest first. The default is spent'), page: PAGE },
    async ({ group, city, sort, page }) => {
      const list = await send(`/customers?${query({ group, q: city, sort, page })}`);
      return { total: list.total, everyone: list.everyone, groups: list.groups, rows: list.rows.map(({ id, city, group, orders, spent, last, intent, channels, sample }: Row) => ({ customer_id: id, city, group, orders, spent, last_order: day(last), interest: intent, reached_in: channels, sample })) };
    });

  tool('look', 'get_customer', 'Show a customer', 'What one customer did, bought and likes, and the best next step. The name and contact details are hidden.', { customer_id: customerId },
    async ({ customer_id }) => {
      const { city, sample, group, orders, spent, last, returned, channels, out, intent, next, cart, likes, timeline, list } = await send(`/customers/${at(customer_id)}`);
      return {
        customer_id, city, sample, group, orders, spent, last_order: day(last), returned, reached_in: channels, wants_no_offers: out, interest: { score: intent.score, why: intent.why.map(({ text }: Row) => text) }, next_step: next.text, cart, likes,
        timeline: timeline.slice(0, MOST_PEOPLE).map(({ at: time, title, times }: Row) => ({ at: date(time), what: title, times })), last_orders: list.slice(0, 5).map(({ id, total, status }: Row) => ({ id, total, status })),
      };
    });

  tool('look', 'list_contacts', 'Contact list', 'Names, phone numbers and emails of customers, their last order, and how the shop may write offers to them. It works only when the merchant allowed contact details.',
    { group: z.enum(CUSTOMER_GROUPS).optional(), search: z.string().optional().describe('Name, city, phone, email or pincode'), page: PAGE },
    async ({ group, search, page }) => {
      if (!contacts) throw new Error(NO_CONTACTS);
      const { total, rows } = await send(`/contacts?${query({ group, q: search, page })}`);
      return { total, rows: rows.map(({ id, name, phone, email, city, last, group, offers, confirmed, whatsapp, sample }: Row) => ({ customer_id: id, name, phone, email, city, last_order: day(last), group, may_write_by: [...(whatsapp ? ['whatsapp'] : []), ...(offers && confirmed ? ['email'] : [])], sample })) };
    },
    ({ total, rows }: { total: number; rows: Row[] }) => ({
      title: `Contacts, ${rows.length} of ${total}`, columns: ['Name', 'Phone', 'Email', 'City', 'Last order', 'May get offers by'],
      rows: rows.map(({ name, phone, email, city, last_order, may_write_by, sample }) => [sample ? `${name} (made up)` : name, phone ?? '', email ?? '', city, last_order?.slice(0, 10) ?? 'Never', may_write_by.join(', ') || 'Nothing yet']),
    }));

  tool('look', 'list_group_offers', 'Offers that fit', 'The people of one group with the offer that fits each of them, and the reason. Also counts who is left out and why. "most" is the biggest safe discount for that person. Names are hidden.', { group: z.enum(CUSTOMER_GROUPS), page: PAGE },
    async ({ group, page = 1 }) => {
      const { rows, out } = await send(`/campaigns/people/${group}`);
      return { total: rows.length, people: rows.slice((page - 1) * MOST_PEOPLE, page * MOST_PEOPLE).map(showOffer), left_out: out.map(({ name, people }: Row) => ({ why: name, people: people.length })) };
    });

  tool('look', 'list_campaigns', 'List campaigns', 'Campaigns that wait for a yes, and the last ones with what they brought. "got_nothing" are people who were left without the offer on purpose, so that the result can be compared.', {},
    async () => {
      const { campaigns, proposals } = await send('/campaigns');
      return {
        waiting_for_approval: proposals.filter(({ state }: Row) => state === 'waiting').map(({ id, group, people, percent, message, days, by, app, ...one }: Row) => ({ proposal_id: id, group, people, up_to_percent: percent, message: shown(message), channels: ways(one), days, made_by: app ?? by })),
        started: campaigns.slice(0, MOST_CAMPAIGNS).map(showCampaign),
      };
    });

  tool('look', 'get_proposal', 'Show a waiting campaign', 'One campaign that waits for a yes: who gets what and why, the message, the channels, and what it costs.', { proposal_id: proposalId }, ({ proposal_id }) => showProposal(proposal_id));

  tool('change', 'create_campaign', 'Create a campaign', 'Saves an offer for a customer group, and shows who would get what. Nobody gets it before approve_campaign or a yes in the dashboard. A new one replaces the waiting one of the same group.',
    {
      group: z.enum(CUSTOMER_GROUPS),
      percent: z.number().int().min(1).max(50).optional().describe('One discount for all. Leave it out, so that everyone gets the discount that fits them'),
      message: z.string().max(500).optional().describe('Must contain {product}, {offer} and {code}. {name} and {until} are allowed. Leave it out to use the suggested message'),
      days: z.number().int().min(1).max(30).optional().describe('How long the code works. The default is 3'),
      whatsapp: z.boolean().optional().describe('Also send it on WhatsApp, to people who wrote to the shop first'),
      email: z.boolean().optional().describe('Also send it by email, to people who agreed to offers'),
      customer_ids: z.array(z.string()).min(1).max(500).optional().describe('Only these people of the group'),
      own_offers: z.array(z.object({ customer_id: z.string(), percent: z.number().int().min(1).max(50).optional(), message: z.string().max(500).optional() })).max(100).optional().describe('Another discount or message for some people'),
    },
    async ({ customer_ids, own_offers, ...input }) => {
      const own = own_offers && Object.fromEntries(own_offers.map(({ customer_id, ...change }) => [customer_id, { ...change, message: readBlanks(change.message) }]));
      const { id } = await send('/campaigns', 'POST', { ...input, message: readBlanks(input.message), people: customer_ids, own, propose: true });
      return showProposal(id);
    });

  tool('careful', 'approve_campaign', 'Approve a campaign', 'Starts a waiting campaign, and the offers go out. First show the merchant the group, the number of people, the discount, the channels and the message from get_proposal. Approve only after a clear yes.',
    { proposal_id: proposalId, customer_ids: z.array(z.string()).min(1).max(500).optional().describe('Only these people. Leave it out for everyone in the campaign') },
    ({ proposal_id, customer_ids }) => send(`/campaigns/proposals/${proposal_id}`, 'POST', { yes: true, people: customer_ids }));

  tool('change', 'reject_campaign', 'Reject a campaign', 'Says no to a waiting campaign, so nobody gets it. The same idea then stays away for 30 days.',
    { proposal_id: proposalId, reason: z.enum(REASONS).optional().describe('discount: too much. people: the wrong ones. time: the wrong moment'), note: z.string().max(200).optional() },
    ({ proposal_id, reason, note }) => send(`/campaigns/proposals/${proposal_id}`, 'POST', { yes: false, why: reason, note }));

  tool('change', 'stop_campaign', 'Stop a campaign', 'Ends a campaign and its coupon codes now. Messages that still wait are not sent.', { campaign_id: z.number().int() }, ({ campaign_id }) => send(`/campaigns/${campaign_id}/stop`, 'POST'));

  tool('look', 'list_coupons', 'List coupons', 'Every coupon code with its discount, end and uses.', {}, () => send('/coupons'));

  tool('change', 'create_coupon', 'Create a coupon', 'Makes a code that every shopper can use once. It works at once.',
    { code: z.string().describe('4 to 20 letters and numbers'), percent: z.number().int().min(1).max(50), days: z.number().int().min(1).max(365) }, (input) => send('/coupons', 'POST', input));

  tool('careful', 'end_coupon', 'End a coupon', 'The code stops working now. The code of a campaign ends with stop_campaign.', { code: z.string() }, ({ code }) => send(`/coupons/${at(code)}/end`, 'POST'));
}
