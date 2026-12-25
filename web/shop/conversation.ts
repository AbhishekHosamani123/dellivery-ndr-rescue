/** The conversation with the assistant. This browser tab keeps it, so that it goes on from page to page. */

import type { CartLine } from '../../src/catalogue';
import type { Answer, Question, Turn } from '../../src/talk';

export interface Exchange {
  question: string;
  page: string;
  answer?: Answer;
  /** The cart before the answer changed it, for Undo. */
  before?: CartLine[];
  undone?: boolean;
}
/** What the assistant does right now, and with which products. */
export interface Step { text: string; ids?: string[] }

const KEY = 'shopi-talk';
const OPEN_KEY = 'shopi-talk-open';
const MAX_KEPT = 30;
/** The end of the conversation is enough for the server. */
const MAX_SENT = 5;
const MAX_WAIT_MS = 30_000;

/** Private windows can refuse storage. The conversation then lasts until the page closes. */
function kept<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function keep(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch { /* See above. */ }
}
export const loadTalk = () => kept<Exchange[]>(KEY) ?? [];
export const keepTalk = (talk: Exchange[]) => keep(KEY, talk.slice(-MAX_KEPT));
export const wasOpen = () => kept<boolean>(OPEN_KEY) ?? false;
export const keepOpen = (open: boolean) => keep(OPEN_KEY, open);

export const shownIn = ({ table, cards }: Answer) => table?.ids ?? cards.map(({ id }) => id);

const turns = ({ question, page, answer }: Exchange): Turn[] => [
  { mine: true, text: question, page, ids: [] },
  ...(answer ? [{ mine: false, text: answer.text, page, ids: shownIn(answer), about: answer.about, wish: answer.wish, waiting: answer.waiting }] : []),
];

/** The server sends one JSON object on each line: first the steps, then the answer. */
export async function askShopi({ talk, ...question }: Omit<Question, 'chat'> & { who: string; talk: Exchange[] }, onStep: (step: Step) => void): Promise<Answer> {
  const response = await fetch('/api/shop/assistant', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(MAX_WAIT_MS),
    body: JSON.stringify({ ...question, chat: talk.slice(-MAX_SENT).flatMap(turns) }),
  });
  if (!response.ok || !response.body) throw new Error('No answer');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('No answer');
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const { answer, error, step, ids } = JSON.parse(line) as { answer?: Answer; error?: string; step?: string; ids?: string[] };
      if (answer) return answer;
      if (error) throw new Error(error);
      if (step) onStep({ text: step, ids });
    }
  }
}
