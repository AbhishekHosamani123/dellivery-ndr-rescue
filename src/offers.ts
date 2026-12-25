/** The rules for one person's offer: why we write, how likely they are to buy, how much off, and what stops it. Nothing here stores or sends anything, so every rule can be tested. */

import { istDate } from './dates.ts';
import { CART_OLD_AFTER, DAY, GROUPS, LEFT_AFTER, safePercent, type Costed, type Group, type Person } from './growth.ts';

/** One thing that a shopper did. */
export interface Step { at: number; kind: 'visit' | 'search' | 'view' | 'cart' | 'checkout' | 'order'; product: string | null }
export type Channel = 'shop' | 'whatsapp' | 'email';

const HOUR = 3_600_000;
const VIEWS_COUNT_FOR = 14 * DAY;
const SHOPPING: Group[] = ['checkout', 'cart', 'interested'];

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const times = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);
export function ago(at: number, now: number): string {
  const minutes = Math.max(1, Math.round((now - at) / 60_000));
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${plural(hours, 'hour')} ago` : `${Math.round(hours / 24)} days ago`;
}

/** What someone did in the shop, oldest first. Carts and views without steps, as in the samples, are turned into steps. */
export function stepsOf({ cart, looked }: Person, steps: Step[]): Step[] {
  const missing: Step[] = [];
  if (cart && !steps.some(({ kind }) => kind === 'cart')) missing.push(...cart.lines.map(({ id }) => ({ at: cart.at, kind: 'cart' as const, product: id })));
  if (cart?.checkout && !steps.some(({ kind }) => kind === 'checkout')) missing.push({ at: cart.at, kind: 'checkout', product: null });
  if (looked && !steps.some(({ kind, product }) => kind === 'view' && product === looked.product)) missing.push(...Array.from({ length: looked.times }, () => ({ at: looked.at, kind: 'view' as const, product: looked.product })));
  return [...missing, ...steps].sort((a, b) => a.at - b.at);
}

/** They want this product but are not sure: three views, views on two days, or put in the cart twice. */
export function cameBack(steps: Step[], product: string): boolean {
  const views = steps.filter((step) => step.kind === 'view' && step.product === product);
  return views.length >= 3 || new Set(views.map(({ at }) => istDate(at))).size > 1 || steps.filter((step) => step.kind === 'cart' && step.product === product).length >= 2;
}

/** Why this person is on the list, in one sentence made only from what they did. */
export function reason({ group, cart, looked, orders, spent, last }: Person, steps: Step[], product: Costed | null, now: number): string {
  const name = product?.name ?? 'product';
  if (group === 'interested') return `Looked at the ${name} ${times(looked!.times)}, last time ${ago(looked!.at, now)}, and did not add it.`;
  if (group === 'checkout' || group === 'cart') {
    const others = new Set(cart!.lines.map(({ id }) => id)).size - 1;
    const things = `the ${name}${others > 0 ? ` and ${plural(others, 'more product')}` : ''}`;
    if (group === 'checkout') return `Reached checkout with ${things} ${ago(cart!.at, now)}, and did not order.`;
    const added = steps.filter((step) => step.kind === 'cart' && step.product === product?.id && step.at > last).length;
    return `Added ${things} ${added > 1 ? `${times(added)}, last time ` : ''}${ago(cart!.at, now)}, and did not order.`;
  }
  if (group === 'sleeping') return `Ordered ${times(orders)}, but not in the last ${Math.floor((now - last) / DAY)} days.`;
  return `Ordered ${times(orders)}${orders > 1 ? `, for ₹${spent.toLocaleString('en-IN')} in total, last time` : ','} ${ago(last, now)}.`;
}

/** How likely they are to buy now, from 0 to 100. It is a plain sum, so the merchant can follow it. */
export function intent({ cart, looked, orders, last }: Person, steps: Step[], now: number): { score: number; why: { points: number; text: string }[] } {
  const views = steps.filter(({ kind, at }) => kind === 'view' && at > last && now - at < VIEWS_COUNT_FOR);
  const active = Math.max(last, cart?.at ?? 0, looked?.at ?? 0, steps.at(-1)?.at ?? 0);
  const days = (now - active) / DAY;
  const why = [
    { points: Math.min(10, views.length * 2), text: `Looked at products ${times(views.length)}` },
    { points: views.some(({ product }) => cameBack(views, product!)) ? 15 : 0, text: 'Came back to the same product' },
    { points: cart ? 25 : 0, text: 'Put a product in the cart' },
    { points: cart?.checkout ? 20 : 0, text: 'Reached checkout' },
    { points: days < 1 ? 20 : days < 3 ? 15 : days < 7 ? 10 : days < 14 ? 5 : 0, text: `Was active ${ago(active, now)}` },
    { points: orders ? 10 : 0, text: 'Ordered here before' },
  ].filter(({ points }) => points);
  return { score: why.reduce((sum, { points }) => sum + points, 0), why };
}

/** The discount that fits this person, and how it was made. It never goes above what is safe for the product. */
export function fitPercent(group: Group, product: Costed, { back, bought }: { back: boolean; bought: boolean }): { percent: number; safe: number; how: string[] } {
  const safe = safePercent(product);
  const shopping = SHOPPING.includes(group);
  const wanted = GROUPS[group].offer + (shopping && back ? 2 : 0) - (shopping && bought ? 2 : 0);
  return {
    percent: Math.min(wanted, safe), safe,
    how: [
      `${GROUPS[group].offer}% is usual for “${GROUPS[group].name}”.`,
      ...(shopping && back ? ['2% more, because they came back to it.'] : []),
      ...(shopping && bought ? ['2% less, because they have ordered here before.'] : []),
      ...(wanted > safe ? [`Lowered to ${safe}%, the most that is safe for this product.`] : []),
    ],
  };
}

/** One person of a group with the offer that fits them. */
export interface PersonOffer {
  id: string; name: string; city: string; sample: boolean; group: Group;
  reason: string;
  intent: ReturnType<typeof intent>;
  product: { id: string; name: string; price: number; cost: number } | null;
  percent: number; safe: number; how: string[];
  channels: Channel[];
  /** Rupees in their cart, or the price of the product they looked at. */
  worth: number;
  blocked: LeftOut | null;
}

/** What one piece brings with an offer. The shop rounds each piece in the same way. */
export function afterOffer({ price, cost }: { price: number; cost: number }, percent: number) {
  const off = Math.round((price * percent) / 100);
  return { off, pays: price - off, left: price - off - cost };
}

export type LeftOut = 'resting' | 'bought' | 'out' | 'unreachable' | 'soldout' | 'unsafe' | 'sample';
export const LEFT_OUT: Record<LeftOut, { name: string; about: string }> = {
  resting: { name: 'Got an offer already', about: 'Everyone gets one offer in 7 days at most, or one that still runs.' },
  bought: { name: 'Bought already', about: 'They came back and ordered without an offer.' },
  out: { name: 'Opted out', about: 'They sent STOP, so they get no more offers.' },
  unreachable: { name: 'No way to reach them', about: 'They have not been in the shop for 30 days, and did not agree to WhatsApp or email.' },
  soldout: { name: 'Product is sold out', about: 'Add stock, and they come back to the list.' },
  unsafe: { name: 'No safe discount', about: 'Even a small discount would leave you too little.' },
  sample: { name: 'Made-up samples', about: 'They stay in the list, so you can try a campaign. Nothing is sent to them.' },
};
/** A smaller discount is not worth a message. */
export const LEAST_OFFER = 3;

/** What stops an offer to this person, or null. */
export function leftOut({ resting, out, channels, product, percent }: { resting: boolean; out: boolean; channels: Channel[]; product: Costed | null; percent: number }): LeftOut | null {
  if (resting) return 'resting';
  if (out) return 'out';
  if (!channels.length) return 'unreachable';
  if (!product || product.hidden || !product.stock) return 'soldout';
  return percent < LEAST_OFFER ? 'unsafe' : null;
}

/** The list someone was on before they came back and ordered by themselves, or null. Ordering in one go does not count. */
export function boughtFrom(steps: Step[], now: number): Group | null {
  const kinds = { checkout: 'checkout', cart: 'cart', interested: 'view' } as const;
  return (['checkout', 'cart', 'interested'] as const).find((group) => steps.some(({ kind, at, product }, index) =>
    kind === kinds[group] && now - at < CART_OLD_AFTER && (steps[index + 1]?.at ?? 0) - at > LEFT_AFTER
    && steps.slice(index + 1).some((later) => later.kind === 'order' && (group !== 'interested' || later.product === product)))) ?? null;
}

/** What the merchant can do next for one customer. `link` is a page of the dashboard. */
export function nextStep(offer: Omit<PersonOffer, 'intent' | 'reason'> | null, failed: boolean): { text: string; label?: string; link?: string } {
  if (failed) return { text: 'A parcel could not be delivered to them. Solve this first.', label: 'Open deliveries', link: 'deliveries' };
  if (!offer) return { text: 'They are in the shop now, or did nothing yet. There is nothing to do.' };
  const name = offer.product?.name ?? 'product';
  if (offer.blocked === 'resting') return { text: 'They have an offer already. Give them time.', label: 'See the results', link: 'campaigns/results' };
  if (offer.blocked === 'out') return { text: 'They want no offers. They still hear about their own orders.' };
  if (offer.blocked === 'unreachable') return { text: 'No offer can reach them now. They can get one when they visit the shop again.' };
  if (offer.blocked === 'soldout') return { text: `The ${name} is sold out. Add stock, then send them an offer.`, label: 'Open stock', link: 'stock' };
  if (offer.blocked === 'unsafe') return { text: `There is no safe discount for the ${name}. Check its cost and price.`, label: 'Open the product', link: `products/${offer.product!.id}` };
  return { text: `Offer them ${offer.percent}% off the ${name}.`, label: 'Prepare the offer', link: `campaigns/${offer.group}/${offer.id}` };
}

// When and how often offers go out

/** What the merchant can change about sending. Hours are Indian time. */
export interface Rules { quietFrom: number; quietTo: number; perWeek: number; whatsappPerDay: number; emailPerDay: number; /** 10% of a bigger campaign get no offer, so that the result can be compared. */ control: boolean; /** Nothing goes out and nothing is shown. */ stopped: boolean }
export const RULES: Rules = { quietFrom: 21, quietTo: 9, perWeek: 2, whatsappPerDay: 100, emailPerDay: 200, control: true, stopped: false };

/** Returns the new rules, or the problem as text. */
export function readRules(input: Record<string, unknown>, old: Rules): Rules | string {
  const rules = { ...old };
  for (const [key, least, most, problem] of [
    ['quietFrom', 0, 23, 'Quiet hours are full hours from 0 to 23.'], ['quietTo', 0, 23, 'Quiet hours are full hours from 0 to 23.'],
    ['perWeek', 1, 7, 'Choose 1 to 7 messages in 7 days.'], ['whatsappPerDay', 1, 500, 'Choose 1 to 500 WhatsApp messages a day.'], ['emailPerDay', 1, 500, 'Choose 1 to 500 emails a day.'],
  ] as const) {
    const value = input[key] ?? old[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < least || value > most) return problem;
    rules[key] = value;
  }
  for (const key of ['control', 'stopped'] as const) if (typeof input[key] === 'boolean') rules[key] = input[key];
  return rules;
}

/** The same time, or the end of the quiet hours when it falls into them. */
export function afterQuiet(time: number, { quietFrom, quietTo }: Rules): number {
  const india = 5.5 * HOUR;
  const midnight = Math.floor((time + india) / DAY) * DAY - india;
  const hour = Math.floor((time - midnight) / HOUR);
  const quiet = quietFrom > quietTo ? hour >= quietFrom || hour < quietTo : hour >= quietFrom && hour < quietTo;
  return quiet ? midnight + quietTo * HOUR + (hour < quietTo ? 0 : DAY) : time;
}

/** Whether one more offer may go to this person on this channel. `later` means that the day is full. */
export function mayWrite(channel: 'whatsapp' | 'email', { today, person }: { today: number; person: number }, rules: Rules): 'yes' | 'later' | 'no' {
  if (person >= rules.perWeek) return 'no';
  return today >= rules[`${channel}PerDay`] ? 'later' : 'yes';
}

// Whether it worked

/** Fewer people say nothing about a campaign. */
export const ENOUGH = 20;

/** A small mixing function that always gives the same number for the same text. */
function hash(text: string): number {
  let mixed = 0x811c9dc5;
  for (const letter of text) mixed = Math.imul(mixed ^ letter.codePointAt(0)!, 0x01000193);
  mixed = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
  return (mixed ^ (mixed >>> 15)) >>> 0;
}

/** The 10% who get no offer. The campaign and the person decide it, so nobody can choose them. */
export function controlGroup(campaign: number, people: string[]): Set<string> {
  if (people.length < ENOUGH) return new Set();
  return new Set([...people].sort((a, b) => hash(`${campaign}:${a}`) - hash(`${campaign}:${b}`)).slice(0, Math.round(people.length / 10)));
}

/** Says honestly what a campaign brought. `held` are the people who got no offer on purpose. */
export function verdict({ people, buyers, held, heldBuyers, profit, over }: { people: number; buyers: number; held: number; heldBuyers: number; profit: number; over: boolean }): { tone: 'good' | 'warn' | 'calm'; text: string } {
  const all = people + held;
  if (!all) return { tone: 'calm', text: 'Only made-up customers were in this campaign, so there is no real result.' };
  if (all < ENOUGH) return { tone: 'calm', text: `Too early to say. Only ${all} real ${all === 1 ? 'person was' : 'people were'} in this campaign, and a result needs ${ENOUGH}.` };
  const earned = `₹${Math.round(profit).toLocaleString('en-IN')}`;
  if (!held) {
    if (!buyers) return over ? { tone: 'warn', text: `It did not work. None of the ${people} people ordered.` } : { tone: 'calm', text: 'Nobody has ordered yet.' };
    return { tone: 'calm', text: `${buyers} of ${people} people ordered, and ${earned} profit is left. Some of them may have ordered without the offer too. Switch on the comparison group to know.` };
  }
  const [rate, without] = [buyers / people, heldBuyers / held];
  const share = (value: number) => `${Math.round(value * 100)}%`;
  const compared = `${share(rate)} of the people with the offer ordered, and ${share(without)} of those without it.`;
  const both = (buyers + heldBuyers) / all;
  // The usual test for two shares: a difference this big happens by chance in fewer than 5 of 100 campaigns.
  const least = 1.64 * Math.sqrt(both * (1 - both) * (1 / people + 1 / held));
  if (buyers + heldBuyers >= 5 && rate - without > least) return profit > 0 ? { tone: 'good', text: `It worked. ${compared} ${earned} profit is left.` } : { tone: 'warn', text: `More people ordered, but no profit is left. ${compared}` };
  if (buyers + heldBuyers >= 5 && without - rate > least) return { tone: 'warn', text: `It did not help. ${compared}` };
  return { tone: 'calm', text: `${over ? 'No clear result' : 'Too early to say'}. ${compared} This difference can be chance.` };
}

/** After a merchant said no, AI apps cannot bring the same idea back for this long. */
const IDEA_RESTS = 30 * DAY;
export type Why = 'discount' | 'people' | 'time' | 'other';
export const WHYS: Record<Why, string> = { discount: 'Too much discount', people: 'Wrong people', time: 'Wrong time', other: 'Another reason' };

/** Returns why an idea must wait, or null. After "too much discount", a smaller one may come back at once. */
export function ideaRests(no: { at: number; why: Why; percent: number } | null, percent: number, now: number): string | null {
  if (!no || now - no.at > IDEA_RESTS || (no.why === 'discount' && percent < no.percent)) return null;
  return `This idea got a no ${ago(no.at, now)}: ${WHYS[no.why].toLowerCase()}. ${no.why === 'discount' ? `Suggest less than ${no.percent}%, or wait` : 'Wait'} until 30 days have passed.`;
}
