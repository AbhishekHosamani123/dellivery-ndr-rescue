/**
 * The language models. Workers AI needs no API key. With the secret MERCURY_API_KEY, Inception's Mercury is asked
 * first: it answers faster, and it does not use up the free daily amount of Workers AI.
 */

import type { Env } from './desk.ts';
import type { Usage } from './understand.ts';

const WORKERS_AI = '@cf/google/gemma-4-26b-a4b-it';
const MERCURY = 'mercury-3';
export const USD_PER_TOKEN = { input: 0.1 / 1e6, output: 0.3 / 1e6 };

interface Completion {
  response?: string;
  choices?: { message: { content: string } }[];
  usage?: { prompt_tokens: number; completion_tokens: number };
}

/** A try is sometimes slow or lost, so there is a second one, always with Workers AI. `seconds` is the time limit of each try. */
export async function askModel(env: Pick<Env, 'AI' | 'MERCURY_API_KEY'>, system: string, user: string, maxTokens = 400, seconds = 10): Promise<{ text: string; usage: Usage }> {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const workersAi = async (): Promise<Completion> => {
    const call = env.AI.run(WORKERS_AI as Parameters<Ai['run']>[0], { messages, max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } } as never);
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('LLM timeout')), seconds * 1000));
    return (await Promise.race([call, timeout])) as Completion;
  };
  const mercury = async (): Promise<Completion> => {
    const response = await fetch('https://api.inceptionlabs.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.MERCURY_API_KEY}` },
      body: JSON.stringify({ model: MERCURY, messages, max_completion_tokens: maxTokens, temperature: 0.5, reasoning_effort: 'instant' }), // 0.5 is its lowest temperature.
      signal: AbortSignal.timeout(seconds * 1000),
    });
    if (!response.ok) throw new Error(`Mercury answered ${response.status}`);
    return response.json();
  };
  const result = await (env.MERCURY_API_KEY ? mercury() : workersAi()).catch(workersAi);
  return {
    text: result.response ?? result.choices?.[0]?.message.content ?? '',
    usage: { inputTokens: result.usage?.prompt_tokens ?? 0, outputTokens: result.usage?.completion_tokens ?? 0 },
  };
}
