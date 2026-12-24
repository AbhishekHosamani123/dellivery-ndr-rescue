/**
 * Scores the agent on the 300 sample conversations from the pilot pack.
 *
 *   node eval/run.ts path/to/sample_conversations.jsonl
 *
 * It uses a simulated TMS and the rules only, so it is free and repeatable.
 * eval/live.ts checks the deployed site with the real LLM and TMS sandbox.
 */

import { readFileSync } from 'node:fs';
import { DEFAULT_POLICY, open, respond, startLanguage, type Conversation, type Tools } from '../src/agent.ts';
import { istDate } from '../src/dates.ts';

interface Sample {
  conversation_id: string;
  reason_code: string;
  language: string;
  city: string;
  brand: string;
  customer_turns: string[];
  gold: Record<string, string | number | null> & { action: string };
}

const file = process.argv[2] ?? 'eval/data/sample_conversations.jsonl';
const samples: Sample[] = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));

// A fixed Tuesday, 10:00 IST, so "day after tomorrow" is never a Sunday.
const NOW = Date.parse('2026-12-22T10:00:00+05:30');
const FORBIDDEN = /% off|we will refund|free delivery/i;

async function play(sample: Sample): Promise<string | null> {
  const writes: { action: string; body: Record<string, string> }[] = [];
  const c: Conversation = {
    policy: DEFAULT_POLICY,
    order: { name: 'Test', brand: sample.brand, item: 'Kurta', amount: 399 },
    address: { line1: 'Civil Lines', landmark: '', city: sample.city, pincode: '400013' },
    reason: sample.reason_code,
    language: startLanguage(sample.language, sample.city),
    status: 'open', asked: 'want', draft: {}, outcomes: [], unclear: 0,
  };
  const tools: Tools = {
    now: () => NOW,
    llm: null,
    isServiceable: async () => true,
    save: async (action, body) => {
      writes.push({ action, body });
      return { ok: true, paymentLink: 'https://pay.example' };
    },
    onUsage: () => {},
    onLlmError: () => {},
  };

  open(c);
  const replies: string[][] = [];
  for (const turn of sample.customer_turns) replies.push(await respond(c, turn, tools));
  if (replies.flat().some((reply) => FORBIDDEN.test(reply))) return 'made a promise';

  const { gold } = sample;
  const only = writes.length === 1 ? writes[0] : null;
  const wrote = writes.map((w) => `${w.action} ${JSON.stringify(w.body)}`).join('; ') || 'nothing';
  const expect = (ok: boolean) => (ok ? null : `wrote ${wrote}, status ${c.status}, said "${replies.at(-1)?.join(' ').slice(0, 90)}"`);
  switch (gold.action) {
    case 'reattempt':
      return expect(only?.action === 'reattempt' && only.body.date === istDate(NOW, Number(gold.day_offset)) && only.body.slot === gold.slot);
    case 'address_update':
      return expect(only?.action === 'address' && only.body.line1 === gold.line1 && only.body.landmark === gold.landmark && only.body.pincode === gold.pincode);
    case 'prepaid': return expect(only?.action === 'payment-mode');
    case 'rto': return expect(only?.action === 'rto');
    case 'opt_out': return expect(only?.action === 'opt-out' && c.status === 'opted_out');
    case 'close_politely': return expect(!writes.length && c.status === 'closed');
    default: return expect(!writes.length && c.status === 'open'); // no_reply, redirect, no_promise
  }
}

const score = new Map<string, { right: number; total: number }>();
const failures: string[] = [];
for (const sample of samples) {
  const problem = await play(sample);
  for (const key of ['ALL', sample.gold.action, `language: ${sample.language}`]) {
    const row = score.get(key) ?? { right: 0, total: 0 };
    row.total++;
    if (!problem) row.right++;
    score.set(key, row);
  }
  if (problem) failures.push(`${sample.conversation_id} ${sample.gold.action} ${JSON.stringify(sample.customer_turns)}\n   ${problem}`);
}

for (const [key, { right, total }] of score) console.log(`${key.padEnd(22)} ${right}/${total}`);
console.log(failures.slice(0, 12).join('\n'));
if (failures.length) process.exitCode = 1;
