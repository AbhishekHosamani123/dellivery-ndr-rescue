/** The merchant's email account, and the rules for what may go out and when. Nothing here stores or sends anything, so every rule can be tested. */

import { daysStart } from './dates.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Far below the 500 that Gmail allows, so the merchant's own mail always gets through. */
export const MAILS_A_DAY = 150;
/** Everything except order news stops here, so order news always finds room. */
export const OTHERS_A_DAY = 100;
/** Order news for one address. */
export const NEWS_A_DAY = 5;
/** In India, from nine in the morning until nine in the evening. */
export const OFFER_HOURS = { from: 9, until: 21 };

export type MailKind = 'news' | 'offer' | 'confirm' | 'report' | 'test';
export const MAIL_KINDS: MailKind[] = ['news', 'offer', 'confirm', 'report', 'test'];
/** The letters that the dashboard can show. The first six are steps of an order. */
export const DESIGNS = { new: 'Order placed', shipped: 'Out for delivery', failed: 'Not delivered', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Going back', offer: 'Offer', confirm: 'Please confirm', report: 'Report' };
export type Design = keyof typeof DESIGNS;

export interface Account {
  /** Also the name to log in with. */
  address: string;
  /** What people see as the sender. */
  name: string;
  host: string;
  port: number;
  password: string;
  /** Without encryption. Only for a test server on the same computer as the shop. */
  plain?: boolean;
}
export interface Wrong { field: 'address' | 'password' | 'host' | 'port'; error: string }

/** Plain letters only, because these go into the commands for a mail server. */
export const isAddress = (text: string) => text.length <= 254 && /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@(?:[a-z0-9-]+\.)+[a-z0-9-]{2,}$/i.test(text);
/** Line breaks and other hidden characters become a space. */
export const oneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

/** Names that only work inside somebody's own network. */
const INSIDE = /(^|\.)(local|localhost|localdomain|internal|intranet|lan|home|corp|private|test|invalid|example|arpa)$/;

/** Our own server opens the connection, so it takes only public names and the two mail ports. A number such as 10.0.0.1 is not a name. */
function serverProblem(host: string, port: number): Wrong | null {
  if (host.length > 253 || !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(host) || INSIDE.test(host)) return { field: 'host', error: 'Type the name of your mail server, such as smtp.gmail.com.' };
  return port === 465 || port === 587 ? null : { field: 'port', error: 'Choose port 465 or 587.' };
}

/** Checks what the merchant typed. `local` means that the shop itself runs on the merchant's computer. */
export function readAccount(input: Record<string, unknown>, local: boolean): Account | Wrong {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const address = text(input.address);
  if (!isAddress(address)) return { field: 'address', error: 'This email address does not look right.' };
  const host = text(input.host).toLowerCase();
  const port = Number(input.port);
  const plain = local && ['localhost', '127.0.0.1'].includes(host) && Number.isInteger(port);
  const wrong = plain ? null : serverProblem(host, port);
  if (wrong) return wrong;
  const gmail = host === 'smtp.gmail.com';
  const password = gmail ? text(input.password).replace(/\s/g, '') : text(input.password); // Google shows it in four groups.
  if (!password || password.length > 200) return { field: 'password', error: 'Type the app password.' };
  if (gmail && !/^[a-z]{16}$/i.test(password)) return { field: 'password', error: 'This is not an app password. An app password from Google has 16 letters. Step 2 shows where to make one.' };
  return { address, name: senderName(input.name), host, port, password, ...(plain && { plain }) };
}
export const senderName = (value: unknown) => oneLine(typeof value === 'string' ? value : '').slice(0, 60) || 'Shopi';

/** What can go wrong while a letter is handed over. */
export type Trouble = 'server' | 'silent' | 'safety' | 'password' | 'address' | 'busy' | 'refused' | 'unsure';
export const TROUBLE: Record<Trouble, string> = {
  server: 'We could not reach the mail server. Check its name and port.',
  silent: 'The mail server did not answer in time. Please try again.',
  safety: 'This mail server offers no safe connection, so we did not log in.',
  password: 'The mail server refused the password.',
  address: 'The mail server refused this address. Check how it is written.',
  busy: 'The mail server takes no letters right now. Please try again later.',
  refused: 'The mail server refused the letter.',
  unsure: 'The connection broke at the last moment. It may have arrived, so it is not sent again.',
};

/** A refused password needs different help at each provider. */
export function passwordHelp(host: string): string {
  if (host === 'smtp.gmail.com') return 'Gmail refused this password. Use an app password, not your normal one. You make it at myaccount.google.com/apppasswords.';
  if (/(^|\.)(office365|outlook)\.com$/.test(host)) return 'Microsoft refused this login. Free Outlook and Hotmail addresses cannot be used here. For a work account, your admin must allow Authenticated SMTP.';
  if (/(^|\.)zoho\.\w+$/.test(host)) return 'Zoho refused this password. With two-step login you need an app password. You make it in your Zoho account, under Security.';
  return 'The mail server refused this password. Many providers want an app password, which you make in your account under Security.';
}

/** When the next offer may go out: now, or at nine in the morning. */
export function offerTime(now: number): number {
  const midnight = daysStart(1, now);
  if (now < midnight + OFFER_HOURS.from * HOUR) return midnight + OFFER_HOURS.from * HOUR;
  return now < midnight + OFFER_HOURS.until * HOUR ? now : midnight + DAY + OFFER_HOURS.from * HOUR;
}

/** When a letter of this kind may go out, after what was sent today. */
export function freeFrom(now: number, kind: MailKind, sent: { all: number; news: number }): number {
  const full = sent.all >= MAILS_A_DAY || (kind !== 'news' && sent.all - sent.news >= OTHERS_A_DAY);
  const from = full ? daysStart(1, now) + DAY : now;
  return kind === 'offer' ? offerTime(from) : from;
}

/** What the dashboard shows. It never holds the password, or the whole address of a customer. */
export interface MailState {
  box: Pick<Account, 'address' | 'name' | 'host' | 'port'> | null;
  /** The last problem with the mail server, in words. Letters wait until it is gone. */
  trouble: string | null;
  today: number;
  waiting: number;
  /** In the last seven days. */
  failed: number;
  /** People who asked for offers: with a confirmed address, without one, and not even asked to confirm yet. */
  agreed: number;
  unconfirmed: number;
  unasked: number;
  /** When the next letter goes out. */
  next: number | null;
}
export interface MailRow { id: number; kind: MailKind; subject: string; name: string | null; to: string | null; state: 'queued' | 'sending' | 'sent' | 'failed' | 'skipped'; problem: string | null; at: number; opened: boolean }

/** Only the path is kept, so a link that we count can never lead out of our shop. */
export function shopPath(url: string): string {
  const { pathname, search, hash } = new URL(url, 'https://shop');
  return `/${pathname.replace(/^\/+/, '')}${search}${hash}`;
}

/** Shows which address it is without giving it away. */
export const maskAddress = (address: string) => address.replace(/^(.).*(?=@)/, '$1•••');
