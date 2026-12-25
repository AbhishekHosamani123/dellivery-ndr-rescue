import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, greeting, isOver, open, type Conversation } from '../src/agent.ts';
import { chooseVoice, readable } from '../web/voice.ts';

const NOW = Date.parse('2026-12-24T10:00:00+05:30');
const chat = (more: Partial<Conversation> = {}): Conversation => {
  const c: Conversation = {
    policy: DEFAULT_POLICY, order: { name: 'Kavya', brand: 'Plum', item: 'Kurta', amount: 399 },
    address: { line1: '108, Civil Lines', landmark: '', city: 'Mumbai', pincode: '400013' },
    reason: 'CUSTOMER_NOT_REACHABLE', language: 'en', status: 'open', asked: 'want', draft: {}, outcomes: [], unclear: 0, ...more,
  };
  open(c);
  return c;
};

describe('a voice call', () => {
  it('starts with who is calling, what happened and the open question', () => {
    expect(greeting(chat(), NOW)).toBe('Hello Kavya, this is Dellivery about your Plum order (Kurta). We tried to deliver it but could not reach you. Do you still want it? If yes, which day and time suits you?');
  });
  it('goes on where the chat stopped', () => {
    const c = chat();
    c.asked = 'pincode';
    expect(greeting(c, NOW)).toMatch(/What is the 6-digit pincode\?$/);
  });
  it('speaks Hindi to someone who writes Hinglish, when the brand allows Hindi', () => {
    const c = chat({ language: 'hinglish' });
    expect(greeting(c, NOW)).toMatch(/[\u0900-\u097f]/);
    expect(c.language).toBe('hi');
    const only = chat({ language: 'hinglish', policy: { ...DEFAULT_POLICY, languages: ['hinglish'] } });
    greeting(only, NOW);
    expect(only.language).toBe('hinglish');
  });
  it('lets the customer choose the language, if the brand speaks it', () => {
    const c = chat();
    expect(greeting(c, NOW, 'ta')).toMatch(/[\u0b80-\u0bff]/);
    expect(c.language).toBe('ta');
    const only = chat({ policy: { ...DEFAULT_POLICY, languages: ['en'] } });
    expect(greeting(only, NOW, 'ta')).toMatch(/^Hello Kavya/);
  });
  it('knows when there is nothing left to ask', () => {
    expect(isOver(chat())).toBe(false);
    expect(isOver({ ...chat(), asked: 'nothing', status: 'resolved' })).toBe(true);
    expect(isOver({ ...chat(), asked: 'optionalSlot', status: 'resolved' })).toBe(false);
    expect(isOver({ ...chat(), status: 'needs_ops' })).toBe(true);
    expect(isOver({ ...chat(), status: 'opted_out' })).toBe(true);
  });
});

describe('speech', () => {
  it('leaves out links and pictures, and reads a pincode digit by digit', () => {
    expect(readable('👋 Pay ₹399 here: https://pay.example/abc for 560038')).toBe('Pay ₹399 here:  for 5 6 0 0 3 8');
  });
  it('picks the most natural voice of the right language', () => {
    const list = [{ lang: 'en-US', name: 'Google US English' }, { lang: 'hi-IN', name: 'Kalpana' }, { lang: 'en-IN', name: 'Heera' }, { lang: 'hi_IN', name: 'Google हिन्दी' }];
    expect(chooseVoice(list, 'hinglish')?.name).toBe('Google हिन्दी');
    expect(chooseVoice(list, 'en')?.name).toBe('Heera');
    expect(chooseVoice(list, 'ta')).toBeUndefined();
  });
});
