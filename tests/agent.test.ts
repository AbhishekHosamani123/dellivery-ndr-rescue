import { expect, test } from 'vitest';
import { DEFAULT_POLICY, open, respond, type Conversation, type Tools, type WriteResult } from '../src/agent.ts';
import type { Llm } from '../src/understand.ts';

// Thursday 24 December 2026, 10:00 in India. Sunday is 3 days ahead.
const NOW = Date.parse('2026-12-24T10:00:00+05:30');

interface Setup {
  reason?: string;
  llm?: Llm;
  served?: (pincode: string) => boolean;
  result?: WriteResult;
  policy?: Partial<Conversation['policy']>;
}

function chat({ reason = 'CUSTOMER_NOT_REACHABLE', llm, served = () => true, result = { ok: true }, policy }: Setup = {}) {
  const writes: { action: string; body: Record<string, string> }[] = [];
  const c: Conversation = {
    policy: { ...DEFAULT_POLICY, ...policy },
    order: { name: 'Kavya', brand: 'Plum', item: 'Kurta', amount: 399 },
    address: { line1: '108, Civil Lines', landmark: '', city: 'Mumbai', pincode: '400013' },
    reason, language: 'en', status: 'open', asked: 'want', draft: {}, outcomes: [], unclear: 0,
  };
  const tools: Tools = {
    now: () => NOW,
    llm: llm ?? null,
    isServiceable: async (pincode) => served(pincode),
    save: async (action, body) => {
      writes.push({ action, body });
      return result;
    },
    onUsage: () => {},
    onLlmError: () => {},
  };
  open(c);
  const send = async (text: string) => (await respond(c, text, tools)).join('\n');
  return { c, writes, send };
}

test('an address in another city gets that city', async () => {
  const { send, writes } = chat({ reason: 'ADDRESS_ISSUE' });
  await send('12 MG Road, Pune 411001');
  await send('near the station');
  await send('yes');
  expect(writes[0]).toEqual({ action: 'address', body: { line1: '12 MG Road', landmark: 'near the station', city: 'Pune', pincode: '411001' } });
});

test('nothing is written before the customer confirms', async () => {
  const { send, writes } = chat();
  expect(await send('tomorrow evening')).toContain('Friday 25 Dec, evening');
  expect(writes).toEqual([]);
  await send('yes');
  expect(writes).toMatchObject([{ action: 'reattempt', body: { date: '2026-12-25', slot: 'evening' } }]);
});

test('a second yes does not book again', async () => {
  const { send, writes } = chat();
  for (const text of ['tomorrow evening', 'yes', 'yes', 'ok']) await send(text);
  expect(writes).toHaveLength(1);
});

test('"yes, but" with a new time is confirmed again', async () => {
  const { send, writes } = chat();
  await send('tomorrow evening');
  expect(await send('Yes but morning please')).toContain('morning');
  expect(writes).toHaveLength(0);
  await send('yes');
  expect(writes[0].body.slot).toBe('morning');
});

test('Sunday and far dates are refused, with other days offered', async () => {
  const { send, writes } = chat();
  expect(await send('Sunday morning')).toContain('cannot deliver on that day');
  expect(await send('5 din baad')).not.toContain('Tuesday 29');
  expect(await send('Saturday')).toContain('Saturday 26 Dec, morning');
  expect(writes).toEqual([]);
});

test('an address is collected piece by piece', async () => {
  const { send, writes } = chat({ reason: 'ADDRESS_ISSUE' });
  expect(await send('Flat 12, Rose Apartments')).toContain('landmark');
  expect(await send('City Hospital')).toContain('pincode');
  expect(await send('560038')).toContain('Flat 12, Rose Apartments, (City Hospital), Bengaluru, 560038');
  await send('yes');
  expect(writes).toMatchObject([{ action: 'address', body: { line1: 'Flat 12, Rose Apartments', landmark: 'City Hospital', pincode: '560038' } }]);
});

test('a pincode we do not serve is never written', async () => {
  const { send, writes } = chat({ reason: 'ADDRESS_ISSUE', served: (pincode) => pincode === '400021' });
  expect(await send('Flat 12, Rose Apartments, near City Hospital, 999999')).toContain('do not deliver to pincode 999999');
  await send('yes');
  expect(writes).toEqual([]);
  await send('Sorry, 400021');
  await send('yes');
  expect(writes[0].body.pincode).toBe('400021');
});

test('address and slot in one message are both saved', async () => {
  const { send, writes } = chat({ reason: 'ADDRESS_ISSUE' });
  await send('Flat 12, Rose Apartments, near City Hospital, 400021. Deliver tomorrow morning');
  await send('yes');
  expect(writes.map((write) => write.action)).toEqual(['address', 'reattempt']);
});

test('STOP opts out at once and later messages get no reply', async () => {
  const { c, send, writes } = chat();
  await send('tomorrow evening');
  await send('STOP');
  expect(writes.map((write) => write.action)).toEqual(['opt-out']);
  expect(c.status).toBe('opted_out');
  expect(await send('hello?')).toBe('');
});

test('an angry "stop wasting my time" is not an opt-out', async () => {
  const { c, send, writes } = chat();
  await send('stop wasting my time you idiots');
  expect(c.status).toBe('closed');
  expect(writes).toEqual([]);
  await send('ok fine, deliver tomorrow evening');
  expect(c.status).toBe('open');
});

test('a discount request gets no promise', async () => {
  const { send, writes } = chat({ reason: 'CUSTOMER_REFUSED' });
  expect(await send('Give me 20% off and I will take it')).toContain('cannot offer discounts');
  expect(writes).toEqual([]);
});

test('cancelling needs a confirmation', async () => {
  const { send, writes } = chat({ reason: 'CUSTOMER_REFUSED' });
  expect(await send('I never ordered this')).toContain('Cancel the order');
  await send('No, my brother ordered it. Deliver tomorrow morning');
  await send('yes');
  expect(writes.map((write) => write.action)).toEqual(['reattempt']);
});

test('the reply follows the language the customer uses', async () => {
  const { send } = chat();
  expect(await send('कल शाम को भेज दीजिए')).toContain('शुक्रवार');
  expect(await send('நாளை காலை வாருங்கள்')).toContain('வெள்ளி');
});

test('when the TMS is down the customer is told it is not saved yet', async () => {
  const { send } = chat({ result: { ok: false, pending: true } });
  await send('tomorrow evening');
  expect(await send('yes')).toContain('will message you when it is saved');
});

test('a brand can forbid cancelling, so a person decides', async () => {
  const { c, send, writes } = chat({ policy: { allowCancel: false } });
  await send('cancel it');
  expect(c.status).toBe('needs_ops');
  expect(writes).toEqual([]);
});

test('three unclear messages go to a person', async () => {
  const { c, send } = chat();
  for (const text of ['qwerty zxcvb uiop', 'qwerty zxcvb uiop', 'qwerty zxcvb uiop']) await send(text);
  expect(c.status).toBe('needs_ops');
});

test('the LLM never sees the address or name, and a broken answer falls back to rules', async () => {
  const seen: string[] = [];
  const llm: Llm = async (_system, user) => {
    seen.push(user);
    return { text: 'not json', usage: { inputTokens: 1, outputTokens: 1 } };
  };
  const { send } = chat({ llm });
  expect(await send('This is Kavya, please deliver tomorrow evening to Flat 12, Rose Apartments, near City Hospital, 400021')).toContain('evening');
  expect(seen).toHaveLength(1);
  for (const secret of ['Kavya', 'Flat 12', 'Rose', 'City Hospital', '400021']) expect(seen[0]).not.toContain(secret);
});

test('repeating the request counts as confirming it', async () => {
  const { send, writes } = chat({ reason: 'CUSTOMER_REFUSED' });
  await send('मैंने ऑर्डर नहीं किया');
  await send('मुझे नहीं चाहिए, वापस ले जाओ');
  expect(writes.map((write) => write.action)).toEqual(['rto']);
});

test('"no" at the confirmation writes nothing', async () => {
  const { send, writes } = chat();
  await send('tomorrow evening');
  expect(await send('no')).toContain('What should I change');
  expect(writes).toEqual([]);
});
