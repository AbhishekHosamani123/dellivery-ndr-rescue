/** Tools for the in-depth report, the briefing, the score, the goals, and what the shop's AI should remember. */

import { z } from 'zod';
import type { Briefing } from '../briefing.ts';
import { CHAPTER_IDS, type OwnerReport } from '../insight-report.ts';
import { KINDS, LONGEST, type MemoryKind } from '../memory.ts';
import { GOALS, type Goals, type ScoreReport } from '../score.ts';
import { DAYS, type Toolbox, query, TO } from './kit.ts';

/** A chat reads long answers badly, and some apps cut them off. */
const MOST = 7500;

/** The whole report in words, or one chapter with its figures, tables and charts. */
export function reportForAi({ from, to, before, note, top, steps, chapters }: OwnerReport, chapter?: string) {
  const period = { from, to, compared_with: `${before.from} to ${before.to}` };
  if (chapter) return { period, note, chapter: chapters.find(({ id }) => id === chapter)! };
  for (let lines = 9; ; lines--) {
    const report = {
      period, note, most_important: top.map(({ text }) => text),
      next_steps: steps.map(({ text, why, rupees, how, link }) => ({ text, why, rupees, how, page: link })),
      chapters: Object.fromEntries(chapters.map(({ id, text }) => [id, text.slice(0, lines).join(' ')])),
      how_it_counts: 'Sales are what shoppers paid for the products after discounts, without delivery. Profit is what is left after all costs: products, courier, parcels that came back and monthly costs.',
    };
    if (lines === 1 || JSON.stringify(report).length <= MOST) return report;
  }
}

export const briefingForAi = ({ now, date, weekday, weeks, figures, note, good, first, open, ai, today, samples }: Briefing) => ({
  today: now, yesterday: { date, figures: figures.map(({ label, value, before }) => ({ label, value, usual: before })), usual_is: weeks ? `the average of the last ${weeks} ${weekday}s` : 'not known yet' },
  in_words: note.facts, good_news: good,
  do_first: first.map(({ title, detail, evidence, urgent, worth, link }) => ({ title, detail, evidence, urgent, rupees: worth?.rupees, rupees_mean: worth?.how, page: link })), open_tasks: open,
  ai_did: { since: new Date(ai.since).toISOString(), chats_about_failed_deliveries: ai.chats, parcels_rescued: ai.rescued, customers_who_need_a_person: ai.waiting, changes_by_ai_apps: ai.total },
  planned_today: today.map(({ text }) => text), includes_made_up_sample_orders: samples,
});

export const scoreForAi = ({ score, change, parts, goals, progress, history, samples }: ScoreReport) => ({
  score, out_of: 100, change_in_a_week: change,
  parts: parts.map(({ name, points, most, now, how, step }) => ({ name, points, most, now, how, raise_it: step })),
  goals, progress: progress.map(({ label, target, now, state, text }) => ({ label, target, now, state, text })),
  last_30_days: Object.fromEntries(history.map(({ day, score: value }) => [day, value])), includes_made_up_sample_orders: samples,
});

const goal = (key: keyof Goals, about: string) => z.number().int().min(GOALS[key].from).max(GOALS[key].to).nullable().optional().describe(about);

export function ownerTools({ tool, send }: Toolbox): void {
  tool('look', 'get_owner_report', 'In-depth report', 'The complete report about the shop with checked figures: the most important news, a text for every chapter, and next steps with what each may bring. Ask again with a chapter to get its figures, tables and charts.',
    { days: DAYS, to: TO, chapter: z.enum(CHAPTER_IDS as [string, ...string[]]).optional().describe('Leave it out to get the whole report. "next" is what the next 30 days may bring') },
    async ({ days = 30, to, chapter }) => reportForAi(await send(`/owner-report?${query({ days, to })}`), chapter));

  tool('look', 'get_briefing', 'Briefing of the day', 'Yesterday against a usual day, the five things to do first with their value in rupees, good news, what the AI did, and what is planned today.', {},
    async () => briefingForAi(await send('/briefing')));

  tool('look', 'get_score', 'Shop score and goals', 'How healthy the shop is, out of 100: its seven parts, how to raise each one, the last 30 days, and how near the goals of this month are.', {},
    async () => scoreForAi(await send('/score')));

  tool('change', 'set_goals', 'Set the goals', 'Sets the goals for each month. It changes only the goals you give, and null removes one.',
    { sales: goal('sales', 'Sales in a month, in rupees'), margin: goal('margin', 'What should be left of every ₹100 after all costs'), returns: goal('returns', 'Parcels that come back, at most, in percent'), arrived: goal('arrived', 'Parcels that arrive, in percent') },
    (goals) => send('/score/goals', 'PUT', goals));

  tool('look', 'read_memory', 'Read the shop memory', 'What the merchant wants every AI to know: rules, what not to touch, goals, and how to speak to customers. Read it before you suggest, write or change something, and keep to it.', {},
    async () => { const { text, entries } = await send('/memory'); return { text: text || 'Nothing is written there yet.', waiting_for_the_merchant: entries.filter(({ accepted }: { accepted: boolean }) => !accepted).length }; });

  tool('change', 'remember', 'Remember something', 'Suggests one or two sentences for the shop memory, which every AI of the shop reads. They count only after the merchant accepts them on the page “Shop memory”.',
    {
      kind: z.enum(Object.keys(KINDS) as [MemoryKind, ...MemoryKind[]]).describe(Object.entries(KINDS).map(([kind, { about }]) => `${kind}: ${about}`).join(' ')),
      text: z.string().min(1).max(LONGEST).describe('In simple words. No phone numbers, email addresses or passwords'), ends: z.iso.date().optional().describe('The last day on which it counts, for example 2026-12-31'),
    },
    async (entry) => { await send('/memory', 'POST', entry); return { saved: true, next: 'It counts after the merchant accepts it on the page “Shop memory”.' }; });
}
