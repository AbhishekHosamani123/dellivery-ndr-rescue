/** The briefing, the shop's score, the owner report and the shop's memory. */

import { Hono, type Context } from 'hono';
import { istDate, readSpan } from '../dates.ts';
import { body, spanIn, shop, type Ops, type Words } from '../http.ts';
import { isKind, KINDS, memoryProblem, type Memory } from '../memory.ts';
import { goalProblem, GOALS, type Goals } from '../score.ts';
import type { Language } from '../understand.ts';

export const owner = new Hono<Ops>();

const LANGUAGES: Language[] = ['en', 'hinglish', 'hi', 'ta'];
owner.get('/briefing', async (c) => {
  const language = LANGUAGES.find((one) => one === c.req.query('language')) ?? 'en';
  return c.json(await shop(c.env).briefing(c.get('actor'), language));
});

// Owner report

owner.get('/owner-report', async (c) => c.json(await shop(c.env).ownerReport(spanIn(c))));

/** When the report goes out by email, and to which address. */
owner.get('/owner-report/plan', async (c) => c.json(await shop(c.env).reportPlan()));

owner.put('/owner-report/plan', async (c) => {
  const { every } = await body(c);
  if (every !== 'week' && every !== 'month' && every !== null) return c.json({ error: 'Choose week, month, or null to stop it.' }, 400);
  const store = shop(c.env);
  if (every && !(await store.reportPlan()).email) return c.json({ error: 'Connect your email first. Then the shop can send you the report.' }, 409);
  await store.setSite(new URL(c.req.url).origin);
  return c.json(await store.planReport(every));
});

owner.post('/owner-report/email', async (c) => {
  const sent = await body(c);
  const span = readSpan(Object.fromEntries(['from', 'to', 'days'].map((key) => [key, String(sent[key] ?? '')])));
  const store = shop(c.env);
  await store.setSite(new URL(c.req.url).origin);
  const problem = await store.mailReport(span);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});

// Score and goals

owner.get('/score', async (c) => c.json(await shop(c.env).score()));

/** Changes only the goals that are in the request. An empty goal is null. */
owner.put('/score/goals', async (c) => {
  const input = await body(c);
  const store = shop(c.env);
  const goals = { ...(await store.goals()), ...Object.fromEntries(Object.entries(input).filter(([key]) => Object.hasOwn(GOALS, key))) } as Goals;
  const problem = goalProblem(goals);
  if (problem) return c.json({ error: problem }, 400);
  await store.setGoals(goals);
  return c.json({ ok: true });
});

// Memory

/** Reads what the request wants to save. Returns a problem as text. */
function readMemory({ kind, text, ends, active, accepted }: Record<string, unknown>): Partial<Memory> | string {
  const entry: Partial<Memory> = {};
  if (kind !== undefined) {
    if (!isKind(kind)) return `Choose a kind: ${Object.keys(KINDS).join(', ')}.`;
    entry.kind = kind;
  }
  if (text !== undefined) {
    entry.text = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
    const problem = memoryProblem(entry.text);
    if (problem) return problem;
  }
  if (ends !== undefined) {
    const valid = ends === null || (typeof ends === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ends) && !Number.isNaN(Date.parse(ends)));
    if (!valid) return 'Write the last day as a date, such as 2026-12-31.';
    if (ends && (ends as string) < istDate(Date.now())) return 'The last day is over already. Choose a later one.';
    entry.ends = ends as string | null;
  }
  if (active !== undefined) entry.active = active === true;
  if (accepted === true) entry.accepted = true;
  return entry;
}

owner.get('/memory', async (c) => c.json(await shop(c.env).memory()));

owner.post('/memory', async (c) => {
  const input = await body(c);
  const entry = readMemory({ kind: input.kind ?? '', text: input.text ?? '', ends: input.ends ?? null });
  if (typeof entry === 'string') return c.json({ error: entry }, 400);
  const { kind, text, ends } = entry as Memory;
  const made = await shop(c.env).remember({ kind, text, ends }, c.get('actor'));
  return typeof made === 'string' ? c.json({ error: made }, 409) : c.json(made, 201);
});

/** An AI app can add entries, but only a person can accept, change or delete them. */
const forPeople = (c: Context<Ops>) => (c.get('actor').app ? c.json({ error: 'Only a person can do this, on the page “Shop memory”.' }, 403) : null);

owner.put('/memory/:id', async (c) => {
  const refused = forPeople(c);
  if (refused) return refused;
  const entry = readMemory(await body(c));
  if (typeof entry === 'string') return c.json({ error: entry }, 400);
  return (await shop(c.env).changeMemory(Number(c.req.param('id')), entry)) ? c.json({ ok: true }) : c.json({ error: 'No such entry.' }, 404);
});

owner.delete('/memory/:id', async (c) => forPeople(c) ?? ((await shop(c.env).forget(Number(c.req.param('id')))) ? c.json({ ok: true }) : c.json({ error: 'No such entry.' }, 404)));

/** The texts of the memory stay out of the activity log. */
export const ownerWords: Words = {
  'owner-report': ({ method, body: { every, days } }) => [method === 'POST' ? `Sent the owner report${days ? ` for ${days} days` : ''} to the shop's email` : every ? `Planned the owner report by email, every ${every}` : 'Stopped the owner report by email', 'reports/owner'],
  score: () => ['Changed the goals for the month', 'reports/score'],
  memory: ({ method, body: { kind, accepted, active } }) => [
    method === 'DELETE' ? 'Deleted an entry from the shop memory'
      : method === 'POST' ? `Added to the shop memory: ${isKind(kind) ? KINDS[kind].name.toLowerCase() : 'an entry'}`
      : accepted ? 'Accepted an entry for the shop memory' : active === undefined ? 'Changed an entry in the shop memory' : `Switched an entry of the shop memory ${active ? 'on' : 'off'}`,
    'memory',
  ],
};
