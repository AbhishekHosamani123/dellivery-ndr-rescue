/** Sends email from the merchant's own address. */

import type { Env } from './desk.ts';
import { Tracking } from './tracking.ts';

export interface Letter {
  to: string;
  /** The shopper it is for, or null for the merchant's own mail. */
  who: string | null;
  /** `news` is about the person's own order. `offer` needs their agreement and a confirmed address. */
  kind: 'news' | 'offer' | 'confirm' | 'report' | 'test';
  subject: string;
  /** Plain words. The mail engine adds the shop's design, the product picture and the links. */
  text: string;
  /** A product to show with its photo. */
  product?: string;
  button?: { label: string; url: string };
  campaign?: number;
}

export class Mail extends Tracking {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  /** The merchant's own address, or null while none is connected. */
  mailAddress(): string | null {
    return null;
  }

  /** Whether the merchant has connected an email address. */
  mailReady(): boolean {
    return false;
  }

  /** Puts a letter in the queue. It is sent later, one by one. Does nothing while no address is connected. */
  queueMail(_letter: Letter): void {}
}
