/** WhatsApp chats with customers. The AI answers, until a person takes over. */

import type { Env } from './desk.ts';
import { Marketing } from './marketing.ts';

export class Inbox extends Marketing {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }
}
