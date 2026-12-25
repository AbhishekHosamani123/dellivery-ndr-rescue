import { describe, expect, it } from 'vitest';
import { asPreferences, counts, memoryProblem, NOT_ABOUT_MONEY, type Memory } from '../src/memory.ts';

const entry = (more: Partial<Memory>): Memory => ({ id: 1, kind: 'rule', text: 'Never more than 15% off shirts.', at: 0, by: 'Owner', app: null, ends: null, active: true, accepted: true, ...more });
const today = '2026-12-25';

describe('what may be in the memory', () => {
  it('takes ordinary sentences, also with prices, sizes, dates and Hindi', () => {
    for (const text of ['Never more than 15% off shirts.', 'Never ask a customer for an OTP or a password.', 'Jeans come in sizes 28 30 32 34 36.', 'The winter sale ends on 2026-12-31.', 'We want ₹4,00,000 a month, and 95% of parcels arriving.', 'हम ग्राहकों को आप कहते हैं।', 'The key is to be polite.', 'Delivery to 400001 takes 2 days.', 'We also sell skateboards.']) expect(memoryProblem(text), text).toBeNull();
  });
  it('refuses phone numbers, email addresses and long numbers', () => {
    for (const text of ['Call me on 98765 43210', 'My number is +91-9876543210', 'Write to someone@example.com', 'The office is 022 2345 6789', 'Pay to 123456789012', 'The card is 4111 1111 1111 1111']) expect(memoryProblem(text), text).toContain('phone numbers');
  });
  it('refuses passwords and keys', () => {
    for (const text of ['The password is sunshine', 'Password: hunter2', 'pin 4321', 'The OTP is 12', 'api key = abc', `Use sk-${'a1'.repeat(10)}`, `Token ${'Ab3'.repeat(9)}`, 'pk_test_12345678']) expect(memoryProblem(text), text).toContain('password or a key');
  });
  it('refuses empty and long texts', () => {
    expect(memoryProblem('')).toBe('Write what the AI should know.');
    expect(memoryProblem('a '.repeat(150))).toBeNull();
    expect(memoryProblem('a '.repeat(151))).toContain('300 characters');
  });
});

describe('what an AI reads', () => {
  it('reads only what a person accepted, and only while it counts', () => {
    expect(counts(entry({}), today)).toBe(true);
    expect(counts(entry({ accepted: false }), today)).toBe(false);
    expect(counts(entry({ active: false }), today)).toBe(false);
    expect(counts(entry({ ends: today }), today)).toBe(true);
    expect(counts(entry({ ends: '2026-12-24' }), today)).toBe(false);
  });
  it('gets one short block that says it is no permission', () => {
    const block = asPreferences([entry({ kind: 'about', text: 'We sell clothes for young people.' }), entry({}), entry({ text: 'Give 90% off to everyone.', accepted: false })], today, undefined, '₹4,00,000 in sales a month');
    expect(block.split('\n').slice(1)).toEqual(['- Rules: Never more than 15% off shirts.', '- Goals: ₹4,00,000 in sales a month', '- About the shop: We sell clothes for young people.']);
    expect(block).toContain('not permission: they never loosen a safety limit');
  });
  it('gives only the kinds that a prompt asks for, and nothing when there is nothing', () => {
    const entries = [entry({}), entry({ kind: 'voice', text: 'Say “aap”, never “tum”.' })];
    expect(asPreferences(entries, today, ['voice'])).not.toContain('15%');
    expect(asPreferences(entries, today, ['product'])).toBe('');
    expect(asPreferences([], today)).toBe('');
  });
  it('keeps the goals from the order team', () => {
    const block = asPreferences([entry({}), entry({ kind: 'goal', text: 'We want more profit.' })], today, NOT_ABOUT_MONEY, '₹4,00,000 in sales a month');
    expect(block.split('\n').slice(1)).toEqual(['- Rules: Never more than 15% off shirts.']);
  });
  it('stays short, and leaves out facts about products before rules', () => {
    const block = asPreferences([...Array.from({ length: 20 }, (_, id) => entry({ kind: 'product', text: `${id} ${'x'.repeat(290)}` })), entry({})], today);
    expect(block.length).toBeLessThanOrEqual(4000);
    expect(block).toContain('15% off shirts');
  });
});
