/** The rules of the inbox that need no storage, and the shapes that its page gets. */

import type { OrderStatus } from './orders.ts';
import type { Actor } from './roles.ts';

/** `news` is about an order, `offer` is from a campaign, and `mark` says that the chat changed hands. */
export type Writer = 'customer' | 'ai' | 'person' | 'news' | 'offer' | 'mark';
export type Tick = 'waiting' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ChatLine { id: number; at: number; by: Writer; text: string; tick?: Tick }
export interface Chat { id: string; /** For an AI that may not know the name: customer 1, 2 and so on. */ nth: number; name: string; phone: string; /** A person answers, not the AI. */ person: boolean; /** They said STOP. */ out: boolean; unread: number }
export interface ChatRow extends Chat { last: Pick<ChatLine, 'at' | 'by' | 'text'> }
export interface ChatDetail extends Chat { lines: ChatLine[] }
export interface ChatCustomer { who: string | null; orders: { id: string; at: number; status: OrderStatus; total: number; items: string }[] }
/** `waiting`: the customer waits for an answer from a person. */
export interface ChatCounts { all: number; unread: number; person: number; waiting: number }

/** 919876543210 as people write it. */
export const phoneText = (phone: string) => `+${phone.replace(/^(91)(\d{5})(\d{5})$/, '$1 $2 $3')}`;

/** Only the owner and the managers see a whole number, and never an AI app. */
export const shownPhone = (phone: string, { role, app }: Pick<Actor, 'role' | 'app'>) => ((role === 'owner' || role === 'manager') && !app ? phoneText(phone) : `•••• ${phone.slice(-4)}`);

/** In a chat that a person has taken, the AI hears only the words that stop, start or join our messages. */
export const forAi = (person: boolean, text: string) =>
  !person || /^(stop|unsubscribe|start|band karo|बंद करो)$/u.test(text.toLowerCase().replace(/[^\p{L}\p{M} ]/gu, '').trim()) || /\b(SH-[2-9A-HJ-NP-Z]{12}|JOIN-[2-9A-HJ-NP-Z]{6})\b/i.test(text);

/** The customer does not want to talk to the AI. */
export const wantsPerson = (text: string) =>
  /^(a |an )?(person|agent)( please)?\W*$|\b(human|real person|customer (care|support)|(talk|speak|chat) (to|with) (a |an |the )?(person|someone|somebody|agent|owner|manager|staff)|insaan|(kisi|aadmi|malik) se baat)\b|इंसान|(किसी|आदमी|मालिक) से बात/iu.test(text);

/** What WhatsApp shows as ticks. */
export function tickOf(status: string | null, seen: string | null): Tick {
  if (seen === 'read' || seen === 'delivered') return seen;
  if (status === 'queued' || status === 'sending') return 'waiting';
  return status === 'failed' || status === 'skipped' ? 'failed' : 'sent';
}
