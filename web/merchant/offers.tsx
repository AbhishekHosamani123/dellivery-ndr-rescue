/** What the campaign and customer pages share: the shape of the data, the sum behind an offer, and small signs. */

import type { Group } from '../../src/growth';
import type { Channel, LeftOut, PersonOffer, Rules, Why } from '../../src/offers';
import { Meter, Timeline } from './kit';
import { Avatar, Icon, when, type IconName } from './ui';
import './offers.css';

export interface Suggestion { group: Group; name: string; about: string; people: number; ready: number; real: number; whatsapp: number; email: number; worth: number; least: number; percent: number; rests: string | null }
export interface Campaign {
  id: number; group: Group; status: string; least: number; percent: number; message: string; whatsapp: boolean; email: boolean; starts: number; ends: number; by: string | null; app: string | null; approvedBy: string | null;
  people: number; samples: number; given: number; held: number; sent: { whatsapp: number; email: number }; waiting: number; failed: number; skipped: number; reached: number; opened: number; buyers: number; heldBuyers: number;
  orders: number; sales: number; discounts: number; profit: number; verdict: { tone: 'good' | 'warn' | 'calm'; text: string };
}
export interface Proposal { id: number; group: Group; message: string; whatsapp: boolean; email: boolean; days: number; starts?: number; percent: number; fitted: boolean; people: number | null; chosen: boolean; by: string; app: string | null; at: number; state: string; decidedBy: string | null; decidedAt: number | null; why: Why | null; note: string | null }
export interface Data { suggestions: Suggestion[]; campaigns: Campaign[]; proposals: Proposal[]; whatsapp: boolean; email: boolean; rules: Rules }
export interface Audience { group: Group; name: string; about: string; rows: PersonOffer[]; out: { why: LeftOut; name: string; about: string; people: { id: string; name: string }[] }[] }
/** Someone in a waiting campaign, with the discount and the message they would get. */
export type Chosen = PersonOffer & { product: NonNullable<PersonOffer['product']>; message: string };

export const count = (number: number, one: string, many = `${one}s`) => `${number.toLocaleString('en-IN')} ${number === 1 ? one : many}`;
export const persons = (number: number) => count(number, 'person', 'people');
export const offers = (least: number, most: number) => (least === most ? `${most}% off` : `${least}% to ${most}% off`);
export const phone = (number: string) => number.replace(/^91(\d{5})(\d{5})$/, '+91 $1 $2');
export const day = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** What one piece brings with an offer. The shop rounds each piece in the same way. */
export function afterOffer({ price, cost }: { price: number; cost: number }, percent: number) {
  const off = Math.round((price * percent) / 100);
  return { off, pays: price - off, left: price - off - cost };
}

const SIGNS: Record<Group, string> = {
  interested: 'M2.5 12C5 7.500 8.300 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.800 6.500-9.500 6.500S5 16.500 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cart: 'M3 4h2.400l2.300 10.500h10l2-7.500H6.200M9.500 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0zM18 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z',
  checkout: 'M3 6.500h18v11.500H3zM3 10.500h18M6.500 14.500h4',
  best: 'M12 4l2.500 5.100 5.600.8-4 4 .9 5.600-5-2.600-5 2.600.9-5.600-4-4 5.600-.8z',
  sleeping: 'M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z',
  repeat: 'M4 11a8 8 0 0 1 14-4.500l2 2M20 4v4.500h-4.500M20 13a8 8 0 0 1-14 4.500l-2-2M4 20v-4.500h4.500',
  once: 'M5 9h14l-1 11H6zM9 9V7a3 3 0 0 1 6 0v2',
};
export const GroupSign = ({ group }: { group: Group }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SIGNS[group]} /></svg>
);

export const CHANNELS: [Channel, IconName, string][] = [['shop', 'shop', 'Shop'], ['whatsapp', 'chat', 'WhatsApp'], ['email', 'mail', 'Email']];
/** Where an offer can reach someone. */
export const Reach = ({ channels }: { channels: Channel[] }) => (
  channels.length ? <span className="reach">{CHANNELS.filter(([id]) => channels.includes(id)).map(([id, icon, name]) => <span key={id} title={name}><Icon name={icon} /><span className="hidden-text">{name}</span></span>)}</span> : <small>Nowhere now</small>
);

/** How likely someone is to buy now, from 0 to 100. */
export const Interest = ({ score }: { score: number }) => <span className="interest"><b>{score}</b><Meter value={score} of={100} label="Interest" /></span>;

export const Person = ({ name, city, sample }: { name: string; city: string; sample: boolean }) => (
  <span className="cell"><Avatar name={name} /><span><b>{name}</b><small>{[city, sample && 'made up'].filter(Boolean).join(', ')}</small></span></span>
);

export interface Happened { at: number; kind: string; title: string; detail: string; link?: string; times: number }
const HAPPENED: Record<string, IconName> = { visit: 'shop', view: 'products', search: 'search', cart: 'box', checkout: 'money', order: 'orders', offer: 'gift', message: 'chat', review: 'star' };
/** What someone did in the shop and what they got from it, newest first. */
export const Story = ({ items }: { items: Happened[] }) => (
  <Timeline items={items.map(({ at, kind, title, detail, link, times }, index) => ({
    id: `${at}-${index}`, at: when(at), icon: HAPPENED[kind], tone: kind === 'order' ? 'good' : 'calm', detail,
    title: <>{link ? <a href={`#/${link}`}>{title}</a> : title}{times > 1 && `, ${times} times`}</>,
  }))} />
);
