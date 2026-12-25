/** Tools for alerts, the watchlist, the rules and the festival plan. */

import { z } from 'zod';
import type { Alert } from '../alerts.ts';
import type { AutomationsView, FestivalInShop, FestivalPlan, FestivalsView, Watchlist } from '../automation-views.ts';
import { coming, festivalMessage, planKey, stepDates, stepsOf, type Coming } from '../festivals.ts';
import { RULE_IDS, RULES } from '../rules.ts';
import { LIMITS } from '../watch.ts';
import { at, date, LANGUAGES, type Toolbox } from './kit.ts';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const showOffer = ({ state, on, percent }: FestivalPlan['offer']) => ({ offer: state === 'later' ? 'prepared later' : state, prepared_on: on && date(on), percent });

export function automationTools({ tool, send }: Toolbox): void {
  const kind = z.enum(['product', 'city']);
  const id = z.string().describe('Product id from list_products, or the name of the city');

  tool('look', 'list_alerts', 'Alerts', 'What needs the merchant now, newest first. "page" is where to act on it in the dashboard. "solved" means that the reason is gone.',
    { all: z.boolean().optional().describe('Also alerts that were read or are solved') },
    async ({ all }) => {
      const { unread, items } = (await send('/alerts')) as { unread: number; items: Alert[] };
      return { unread, alerts: items.filter(({ read, solved }) => all || (!read && !solved)).slice(0, 25).map((one) => ({ at: date(one.at), title: one.title, detail: one.detail, page: one.link, read: one.read, solved: one.solved })) };
    });

  tool('look', 'get_watchlist', 'Watchlist', 'The products and cities that the merchant follows, with sales of 30 days, the 30 days before, and stock. "alert_when" says when an alert comes, and "true_now" what is true right now.', {},
    async () => ((await send('/watchlist')) as Watchlist).items.map((one) => ({
      kind: one.kind, id: one.id, name: one.name, sales: sum(one.days), sales_before: sum(one.before), includes_samples: one.sample, price: one.price, stock: one.stock, days_left: one.left, alert_when: one.wishes, true_now: one.now,
    })));

  tool('change', 'watch', 'Follow a product or city', 'Puts a product or a city on the watchlist, or changes when an alert about it comes. What you leave out stays the same.',
    {
      kind, id,
      under: z.number().int().min(LIMITS.under.least).max(LIMITS.under.most).nullable().optional().describe('Alert when fewer pieces are left. Only for products. null means never'),
      out: z.boolean().optional().describe('Alert when it is sold out. Only for products'),
      fall: z.number().int().min(LIMITS.fall.least).max(LIMITS.fall.most).nullable().optional().describe('Alert when sales of 30 days fall by more than this per cent. null means never'),
    },
    ({ kind, id, ...wishes }) => send(`/watchlist/${kind}/${at(id)}`, 'PUT', wishes));

  tool('change', 'unwatch', 'Stop following', 'Takes a product or a city off the watchlist, with its alerts.', { kind, id }, ({ kind, id }) => send(`/watchlist/${kind}/${at(id)}`, 'DELETE'));

  tool('look', 'list_automations', 'Rules', 'The ready-made rules of the shop, with their mode, their numbers, and what waits for a yes. "alone" acts without asking, "ask" asks the merchant each time. The merchant answers on the page Automation.', {},
    async () => {
      const { stopped, rules, questions } = (await send('/automations')) as AutomationsView;
      return {
        all_stopped: stopped,
        rules: rules.map(({ id, mode, settings, last, month, ready }) => ({
          id, does: `${RULES[id].when} ${RULES[id].then}`, mode, modes: RULES[id].modes.join(', '),
          numbers: Object.fromEntries(Object.entries(RULES[id].settings).map(([key, { least, most }]) => [key, `${settings[key]}, from ${least} to ${most}`])),
          times_in_30_days: month, last: last && date(last), missing: ready ? undefined : RULES[id].needs?.[0],
        })),
        waiting_for_yes: questions.slice(0, 10).map(({ text, why }) => ({ text, why })),
      };
    });

  tool('careful', 'set_automation', 'Change a rule', 'Switches one rule on or off, or changes its numbers. Some rules write to customers or change prices, so tell the merchant what the rule does, and that "alone" means without asking.',
    {
      rule_id: z.enum(RULE_IDS), mode: z.enum(['off', 'ask', 'alone']).optional().describe('Only a mode that list_automations shows for this rule'),
      numbers: z.record(z.string(), z.number()).optional().describe('Names and limits from list_automations'),
    },
    ({ rule_id, mode, numbers }) => send(`/automations/${rule_id}`, 'PUT', { mode, settings: numbers }));

  const short = ({ festival, date: day, until, about, days, shop }: Coming & { shop: FestivalInShop }) => ({ id: shop.key, name: festival.name, date: day, until: until ?? undefined, about, days_left: days, last_day_to_ship: stepDates(day).ship, planned: !!shop.plan });

  tool('look', 'list_festivals', 'Festivals', 'Indian festivals and sale days of the next 12 months. With one id it also gives the steps, the stock you may need, and the message. "about" means that the date follows the moon and can move by a day.',
    { festival_id: z.string().optional().describe('id from this list, to see everything about one festival') },
    async ({ festival_id }) => {
      const { orders, sample, festivals } = (await send('/festivals')) as FestivalsView;
      const list = coming(Date.now()).flatMap((one) => festivals.filter(({ key }) => key === planKey(one)).map((shop) => ({ ...one, shop })));
      if (!festival_id) return list.map(short);
      const one = list.find(({ shop }) => shop.key === festival_id);
      if (!one) throw new Error('This festival is not in the next 12 months. Take an id from list_festivals.');
      const { festival, date: day, shop: { products, plan, orders: there } } = one;
      return {
        ...short(one), note: festival.note, people_buy: festival.buys, matters_in: festival.states.length ? festival.states : 'all over India', orders_from_there: there, orders_in_90_days: orders, includes_samples: sample,
        steps: stepsOf(day).map((step) => ({ title: step.title, date: step.date })),
        products: products.map(({ name, stock, need }) => ({ name, stock, need })), need_is: 'an estimate: two weeks of sales at the pace of the last 30 days, and half more',
        percent_off: festival.offer, message: festivalMessage(festival, 'en'), plan: plan && { open_tasks: plan.tasks.filter(({ done }) => !done).length, ...showOffer(plan.offer) },
      };
    });

  tool('change', 'plan_festival', 'Plan a festival', 'Makes tasks with dates for the steps that are still ahead, and prepares an offer that waits for approval. Each festival can be planned once. Nobody gets the offer before the merchant approves it.',
    { festival_id: z.string().describe('id from list_festivals'), language: z.enum(LANGUAGES).optional().describe('Language of the offer. The default is English') },
    async ({ festival_id, language }) => {
      const { tasks, offer } = (await send(`/festivals/${at(festival_id)}/plan`, 'POST', { language })) as FestivalPlan;
      return { tasks_made: tasks.length, ...showOffer(offer) };
    });
}
