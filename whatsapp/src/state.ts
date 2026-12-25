/** The rules of the link: what the page shows after each event, and when to be online. No WhatsApp in here, so they can be tested. */

import type { Link } from '../../src/link.ts';

/** WhatsApp renews the code every 20 to 60 seconds. After three minutes nobody seems to be looking. */
export const SCAN_TIME = 3 * 60_000;
/** Being online keeps the object running, and the free plan has 13,000 GB-seconds a day for the whole account. Always online would use 10,800. */
export const STAY_ONLINE = 10 * 60_000;
/** While nobody uses WhatsApp, look for new messages this often. */
export const CHECK_EVERY = 10 * 60_000;
/** WhatsApp needs some seconds to hand over what has arrived. */
export const CHECK_FOR = 25_000;
/** An open connection alone keeps the object running for 15 minutes only. An alarm every minute keeps it longer, and finds a lost connection. */
export const HEARTBEAT = 60_000;

export type Step =
  | { type: 'start'; now: number }
  | { type: 'code'; qr: string; now: number }
  | { type: 'scanned' }
  | { type: 'open'; phone: string }
  | { type: 'closed'; code: number }
  | { type: 'unlinked' };

/** 401: the phone removed this device. 403: WhatsApp blocked the number. 411: the phone is too old for linked devices. */
const REMOVED = [401, 403, 411];

export function next(link: Link, step: Step): Link {
  switch (step.type) {
    case 'start': return { state: 'connecting', until: step.now + SCAN_TIME };
    case 'code': return { ...link, qr: step.qr, madeAt: step.now };
    case 'scanned': return { state: 'connecting', scanned: true };
    case 'open': return { state: 'connected', phone: step.phone };
    case 'unlinked': return { state: 'disconnected' };
    case 'closed':
      if (link.state === 'connecting' && !link.scanned) return link.qr ? { state: 'expired' } : { state: 'disconnected', problem: 'WhatsApp did not answer. Wait a minute, then try again.' };
      if (REMOVED.includes(step.code)) return { state: 'logged_out', ...(step.code === 403 && { problem: 'WhatsApp has blocked this number.' }) };
      // WhatsApp always closes the connection once after a scan (515).
      return link.scanned ? link : { ...link, state: 'reconnecting' };
  }
}

export interface Duty {
  online: boolean;
  until: number;
  /** When to look again. */
  next: number;
}

/** Asked at every alarm. It stays online until the time is over, and wakes up again for a short check. */
export function duty({ online, until }: Pick<Duty, 'online' | 'until'>, now: number): Duty {
  if (online && now >= until) return { online: false, until, next: now + CHECK_EVERY };
  const end = online ? until : now + CHECK_FOR;
  return { online: true, until: end, next: Math.min(now + HEARTBEAT, end) };
}
