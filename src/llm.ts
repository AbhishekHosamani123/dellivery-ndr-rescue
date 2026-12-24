/** The language model. It runs on Cloudflare Workers AI, so it needs no API key. */

import type { Usage } from './understand.ts';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const USD_PER_TOKEN = { input: 0.1 / 1e6, output: 0.3 / 1e6 };

/** A call is sometimes slow or lost, so it is tried once more. */
export const askModel = (...call: Parameters<typeof callModel>) => callModel(...call).catch(() => callModel(...call));

async function callModel(ai: Ai, system: string, user: string, maxTokens = 400): Promise<{ text: string; usage: Usage }> {
  const call = ai.run(MODEL as Parameters<Ai['run']>[0], {
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    max_tokens: maxTokens,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  } as never);
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('LLM timeout')), 10_000));
  const result = (await Promise.race([call, timeout])) as {
    response?: string;
    choices?: { message: { content: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  return {
    text: result.response ?? result.choices?.[0]?.message.content ?? '',
    usage: { inputTokens: result.usage?.prompt_tokens ?? 0, outputTokens: result.usage?.completion_tokens ?? 0 },
  };
}
