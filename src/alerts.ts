/** What the shop can tell the merchant. Shared by the server and the dashboard. */

import type { RuleId } from './rules.ts';

export type Tone = 'good' | 'warn' | 'bad' | 'calm';
export type AlertKind = 'order' | 'waits' | 'delivery' | 'stock' | 'review' | 'campaign' | 'rule' | 'connection' | 'sales' | 'returns' | 'goal' | 'watch';

export interface Alert {
  id: number;
  at: number;
  title: string;
  detail: string;
  /** The page of the dashboard that helps. */
  link: string;
  tone: Tone;
  kind: AlertKind;
  read: boolean;
  /** The reason for it is gone, so nobody has to read it any more. */
  solved: boolean;
}

/** `rule` is the rule that finds it: its switch and its numbers are the same on both pages. `team` alerts are for the order team too. */
export const ALERTS: Record<AlertKind, { name: string; about: string; rule?: RuleId; team?: true }> = {
  order: { name: 'New order', about: 'Someone bought something in your shop.', team: true },
  waits: { name: 'An order waits', about: 'An order is not packed in time.', rule: 'order-waits', team: true },
  delivery: { name: 'Failed delivery', about: 'A delivery failed, or a customer needs a person.', team: true },
  stock: { name: 'Stock is low', about: 'A product is nearly sold out, or sold out.', rule: 'few-left' },
  review: { name: 'Bad review', about: 'A shopper was not happy with a product.', rule: 'bad-review' },
  campaign: { name: 'Campaigns', about: 'A campaign waits for your yes, or has ended.' },
  rule: { name: 'A rule asks you', about: 'A rule wants to do something and needs your yes.' },
  connection: { name: 'Connection lost', about: 'WhatsApp or email is no longer connected.' },
  sales: { name: 'Sales fell', about: 'Your sales are clearly lower than the week before.', rule: 'sales-fell' },
  returns: { name: 'Many returns', about: 'Many parcels come back from one city.', rule: 'city-returns' },
  goal: { name: 'Goal reached', about: 'The sales of this month passed your goal.', rule: 'goal' },
  watch: { name: 'Watchlist', about: 'Something on your watchlist happened.' },
};
export const isAlertKind = (kind: unknown): kind is AlertKind => typeof kind === 'string' && Object.hasOwn(ALERTS, kind);
