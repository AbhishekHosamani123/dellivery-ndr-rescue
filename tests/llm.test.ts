import { afterEach, describe, expect, it, vi } from 'vitest';
import { askModel } from '../src/llm.ts';

const workersAi = (...answers: (string | Error)[]) => {
  const run = vi.fn(async () => {
    const answer = answers.shift();
    if (answer instanceof Error || answer === undefined) throw answer ?? new Error('No more answers');
    return { response: answer, usage: { prompt_tokens: 12, completion_tokens: 3 } };
  });
  return { AI: { run } as unknown as Ai, run };
};
const mercury = (status: number, content = '') => {
  const call = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ choices: [{ message: { content } }] }, { status }));
  vi.stubGlobal('fetch', call);
  return call;
};
afterEach(() => vi.unstubAllGlobals());

describe('the language models', () => {
  it('uses Workers AI without a key, and tries again once', async () => {
    const { AI, run } = workersAi(new Error('lost'), 'hello');
    const other = mercury(200, 'not asked');
    expect(await askModel({ AI }, 'system', 'user')).toEqual({ text: 'hello', usage: { inputTokens: 12, outputTokens: 3 } });
    expect(run).toHaveBeenCalledTimes(2);
    expect(other).not.toHaveBeenCalled();
  });

  it('asks Mercury first when there is a key', async () => {
    const { AI, run } = workersAi();
    const call = mercury(200, 'fast answer');
    expect((await askModel({ AI, MERCURY_API_KEY: 'test-only' }, 'system', 'user', 200)).text).toBe('fast answer');
    const [url, init] = call.mock.calls[0];
    expect(url).toBe('https://api.inceptionlabs.ai/v1/chat/completions');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test-only');
    expect(JSON.parse(init.body as string)).toMatchObject({ model: 'mercury-3', max_completion_tokens: 200 });
    expect(run).not.toHaveBeenCalled();
  });

  it('falls back to Workers AI when Mercury fails', async () => {
    const { AI } = workersAi('still here');
    mercury(429);
    expect((await askModel({ AI, MERCURY_API_KEY: 'test-only' }, 'system', 'user')).text).toBe('still here');
  });

  it('gives up after the time limit', async () => {
    const AI = { run: () => new Promise(() => {}) } as unknown as Ai;
    await expect(askModel({ AI }, 'system', 'user', 100, 0.01)).rejects.toThrow('LLM timeout');
  });
});
