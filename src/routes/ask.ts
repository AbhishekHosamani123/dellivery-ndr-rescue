/** The AI chat in the dashboard. It reads and changes only what the person who asks may read and change. */

import { Hono, type Context } from 'hono';
import { stream } from 'hono/streaming';
import { z } from 'zod';
import { answer, type Said } from '../ask.ts';
import type { Env } from '../desk.ts';
import { body, shop, visitor, type Ops } from '../http.ts';
import { askModel } from '../llm.ts';
import { NOT_ABOUT_MONEY } from '../memory.ts';
import { skillsFor } from '../skills.ts';
import { toolsFor, type Call } from '../tools.ts';

const NAME = 'Shopi AI';
const DAY_NAME = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' });

export function askRoutes(callAs: (env: Env, origin: string, id: string, app: string) => Call) {
  const ask = new Hono<Ops>();
  const callFor = (c: Context<Ops>) => callAs(c.env, new URL(c.req.url).origin, c.get('actor').id, NAME);

  ask.post('/ask', async (c) => {
    const { text, said, page, pages, skill } = await body(c);
    if (typeof text !== 'string' || !text.trim() || text.length > 1000) return c.json({ error: 'Type a question of 1,000 letters at most.' }, 400);
    if (!(await shop(c.env).allow('ask', visitor(c)))) return c.json({ error: 'Too many questions this hour. Please try again later.' }, 429);
    const { role } = c.get('actor');
    const tools = toolsFor(callFor(c), true, false).filter(({ kind }) => kind === 'look' || role !== 'viewer');
    const question = {
      text: text.trim(), tools, today: DAY_NAME.format(Date.now()), page: String(page ?? ''),
      said: (Array.isArray(said) ? said : []).filter((one): one is Said => typeof one?.text === 'string' && ['merchant', 'ai'].includes(one.by)),
      pages: Object.fromEntries((Array.isArray(pages) ? pages : []).slice(0, 80).filter((one) => Array.isArray(one) && one.length === 2).map(([path, name]) => [String(path).slice(0, 40), String(name).slice(0, 40)])),
      memory: await shop(c.env).memoryText(role === 'orders' ? NOT_ABOUT_MONEY : undefined),
      steps: skillsFor(role).find((one) => one.id === skill)?.steps,
    };
    c.header('Content-Type', 'application/x-ndjson');
    return stream(c, async (out) => {
      const say = (line: object) => out.write(`${JSON.stringify(line)}\n`);
      try {
        const think = async (system: string, user: string) => (await askModel(c.env, system, user, 900, 20)).text;
        await say({ answer: await answer(question, think, (doing) => say({ doing })) });
      } catch (error) {
        console.error((error as Error).name, 'ask');
        await say({ error: 'The AI is not answering now. Please try again in a minute.' });
      }
    });
  });

  /** The merchant pressed "Do it" on a card. */
  ask.post('/ask/do', async (c) => {
    const { tool: name, input } = await body(c);
    const tool = toolsFor(callFor(c)).find((one) => one.name === name && one.kind !== 'look');
    const checked = tool && z.object(tool.shape).safeParse(input);
    if (!tool || !checked?.success) return c.json({ error: 'This change does not exist.' }, 400);
    try {
      return c.json({ ok: true, result: await tool.run(checked.data) });
    } catch (error) {
      return c.json({ error: (error as Error).message }, 409);
    }
  });

  return ask;
}
