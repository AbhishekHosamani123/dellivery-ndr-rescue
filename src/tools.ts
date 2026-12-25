/**
 * What an AI can do for the merchant. ChatGPT, Claude and Gemini get these tools through `mcp.ts`, and the chat in the
 * dashboard through `routes/ask.ts`. Each tool calls the same route as the dashboard, so the same checks apply.
 */

import { automationTools } from './tools/automation.ts';
import { businessTools } from './tools/business.ts';
import { cashTools } from './tools/cash.ts';
import { customerTools } from './tools/customers.ts';
import { emailTools } from './tools/email.ts';
import { insightsTools } from './tools/insights.ts';
import { inboxTools } from './tools/inbox.ts';
import { toolbox, type Call, type Tool } from './tools/kit.ts';
import { orderTools } from './tools/orders.ts';
import { ownerTools } from './tools/owner.ts';
import { productTools } from './tools/products.ts';
import { stockTools } from './tools/stock.ts';

export type { Call, Table, Tool } from './tools/kit.ts';

/**
 * `contacts`: the merchant allowed this AI to read names, phone numbers and addresses.
 * `inText`: orders and chats may have them too. The dashboard's own chat says no: its contact list goes to the screen, never to the model.
 */
export function toolsFor(call: Call, contacts = false, inText = contacts): Tool[] {
  const box = toolbox(call);
  businessTools(box);
  ownerTools(box);
  cashTools(box);
  orderTools(box, inText);
  productTools(box);
  stockTools(box);
  customerTools(box, contacts);
  emailTools(box);
  automationTools(box);
  insightsTools(box);
  inboxTools(box, inText);
  return box.tools;
}
