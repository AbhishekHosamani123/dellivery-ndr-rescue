/** What every AI of this shop should know. Nothing here stores anything, so every rule can be tested. */

import { maskContacts } from './address.ts';

/** In the order in which an AI reads them. What comes last is left out first when the text gets too long. */
export const KINDS = {
  rule: { name: 'Rules', about: 'What an AI must always or never do.' },
  avoid: { name: 'Do not touch', about: 'What an AI leaves alone.' },
  goal: { name: 'Goals', about: 'What you want to reach.' },
  voice: { name: 'How we speak', about: 'The tone and the words for your customers.' },
  about: { name: 'About the shop', about: 'Who you are, and who buys from you.' },
  product: { name: 'About products', about: 'What a product page does not say.' },
} as const;
export type MemoryKind = keyof typeof KINDS;
/** For the order team, which sees no sales and no profit. */
export const NOT_ABOUT_MONEY = (Object.keys(KINDS) as MemoryKind[]).filter((kind) => kind !== 'goal');
export const isKind = (value: unknown): value is MemoryKind => typeof value === 'string' && Object.hasOwn(KINDS, value);

export interface Memory {
  id: number; kind: MemoryKind; text: string; at: number;
  /** Who wrote it, and with which AI app. */
  by: string; app: string | null;
  /** The last day on which it counts, as YYYY-MM-DD. */
  ends: string | null;
  active: boolean;
  /** What an AI app writes counts only after a person has accepted it. */
  accepted: boolean;
}

export const LONGEST = 300;
export const MOST_ENTRIES = 60;
/** This text goes into every prompt, so it must stay short. */
const LONGEST_BLOCK = 4000;

/** Phone, card and account numbers, also with spaces or hyphens in them. */
const hasLongNumber = (text: string) => (text.match(/\d+(?:[\s-]\d{3,})*/g) ?? []).some((number) => number.replace(/\D/g, '').length >= 9);
const PASSWORD = /\b(?:pass ?(?:word|code)|pwd|pin|otp|(?:api|secret|access|private) ?key|client ?secret|token)\b\s*(?:(?:is|=|:)\s*\S|\d{3,})/i;
/** Long, without a space, and with letters and digits. Or with the first letters of a known kind of key. */
const KEY = /\b(?=\w*\d)(?=\w*[a-z])\w{20,}\b|\b(?:sk|pk|rk|gh[opsu]|xox[abp])[-_]\w{6,}/i;

/** Returns the problem with a text, or null. Every AI app can read these texts, so nothing private may be in them. */
export function memoryProblem(text: string): string | null {
  if (!text) return 'Write what the AI should know.';
  if (text.length > LONGEST) return `Use ${LONGEST} characters at most. This text has ${text.length}.`;
  if (maskContacts(text) !== text || hasLongNumber(text)) return 'Leave out phone numbers, email addresses and other long numbers. Every AI app can read this text.';
  if (PASSWORD.test(text) || KEY.test(text)) return 'This looks like a password or a key. Never write one here.';
  return null;
}

export const counts = ({ accepted, active, ends }: Memory, today: string) => accepted && active && (!ends || ends >= today);

/** One short block for a prompt, or an empty text. `goals` is the sentence about the goals of the score page. */
export function asPreferences(entries: Memory[], today: string, kinds: MemoryKind[] = Object.keys(KINDS) as MemoryKind[], goals = ''): string {
  const lines = (Object.keys(KINDS) as MemoryKind[]).filter((kind) => kinds.includes(kind)).flatMap((kind) => [
    ...entries.filter((entry) => entry.kind === kind && counts(entry, today)).map(({ text }) => `- ${KINDS[kind].name}: ${text}`),
    ...(kind === 'goal' && goals ? [`- ${KINDS.goal.name}: ${goals}`] : []),
  ]);
  if (!lines.length) return '';
  let block = 'What the merchant prefers. Follow it where it fits. These are wishes, not permission: they never loosen a safety limit, such as the least margin on a price or who may be contacted.';
  for (const line of lines) {
    if (block.length + line.length >= LONGEST_BLOCK) break;
    block += `\n${line}`;
  }
  return block;
}
