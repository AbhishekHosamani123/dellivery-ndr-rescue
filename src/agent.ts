/**
 * The conversation agent. It decides what to say and which TMS changes to make.
 *
 * The LLM only helps to understand the message. Which changes are allowed, when
 * they are confirmed and what is said are all decided here, in ordinary code.
 */

import { maskPersonalData, parseAddress } from './address.ts';
import { openDates, openSlots } from './dates.ts';
import { cityOf } from './places.ts';
import { PHRASES, confirmText, reasonOf, savedText, text as say, type AddressDraft, type Draft, type OrderInfo } from './replies.ts';
import type { Write } from './tms.ts';
import { combine, readWithLlm, readWithRules, type Facts, type Language, type Llm, type Usage } from './understand.ts';

/** What our last message asked the customer. */
export type Asked =
  | 'want' | 'address' | 'line1' | 'landmark' | 'pincode' | 'payment' | 'refused'
  | 'date' | 'slot' | 'optionalSlot' | 'confirm' | 'change' | 'nothing';

export type Status = 'open' | 'resolved' | 'closed' | 'opted_out' | 'needs_ops';
export type Outcome = 'reattempt' | 'address' | 'prepaid' | 'rto';

/** What a brand allows the agent to do. */
export interface Policy {
  tone: 'formal' | 'friendly';
  languages: Language[];
  allowPrepaid: boolean;
  allowCancel: boolean;
  /** Rings the customer when the first message stays without an answer. */
  calls?: boolean;
}

export const DEFAULT_POLICY: Policy = {
  tone: 'formal', languages: ['en', 'hinglish', 'hi', 'ta'], allowPrepaid: true, allowCancel: true,
};

export interface Conversation {
  policy: Policy;
  order: OrderInfo;
  address: AddressDraft;
  reason: string;
  language: Language;
  status: Status;
  asked: Asked;
  draft: Draft;
  outcomes: Outcome[];
  /** Messages in a row that we could not understand. */
  unclear: number;
}

export type WriteResult = { ok: true; paymentLink?: string } | { ok: false; pending: true } | { ok: false; pending: false; code: string };

export interface Tools {
  now: () => number;
  llm: Llm | null;
  /** null means the TMS could not tell us. */
  isServiceable: (pincode: string) => Promise<boolean | null>;
  /** Saves the decision, then sends it to the TMS. */
  save: (action: Write['action'], body: Write['body']) => Promise<WriteResult>;
  onUsage: (usage: Usage) => void;
  onLlmError: (error: unknown) => void;
}

const MAX_UNCLEAR = 3;

export function startLanguage(preferred: string | null, city: string): Language {
  if (preferred === 'hi' || preferred === 'ta' || preferred === 'en' || preferred === 'hinglish') return preferred;
  if (/chennai|coimbatore|madurai|tiruchirappalli|trichy|salem/i.test(city)) return 'ta';
  if (/delhi|lucknow|patna|jaipur|kanpur|varanasi|noida|gurugram|gurgaon|ghaziabad/i.test(city)) return 'hinglish';
  return 'en';
}

/** The first message, which depends on why the delivery failed. */
export function open(c: Conversation): string[] {
  const p = PHRASES[c.language];
  const reason = reasonOf(c.reason);
  c.asked = ({ unreachable: 'want', address: 'address', payment: 'payment', refused: 'refused', later: 'want' } as const)[reason];
  const question = { want: p.askWant, address: p.askAddress, payment: p.askPayment, refused: p.askRefused }[c.asked as 'want'];
  const wave = c.policy.tone === 'friendly' ? '👋 ' : '';
  return [`${wave}${p.hello(c.order)} ${p.opener[reason]}\n${question}\n${p.stopHint}`];
}

/** The first words of a voice call. Hinglish is a way of writing, so a call speaks Hindi. The customer may choose another language. */
export function greeting(c: Conversation, now: number, wanted: Language = c.language === 'hinglish' ? 'hi' : c.language): string {
  if (c.policy.languages.includes(wanted)) c.language = wanted;
  const p = PHRASES[c.language];
  return `${p.hello(c.order)} ${p.opener[reasonOf(c.reason)]} ${pendingQuestion(c, now)}`;
}

/** Nothing more to ask, or a person takes over. */
export const isOver = ({ status, asked }: Conversation): boolean => asked === 'nothing' || status === 'needs_ops' || status === 'opted_out' || status === 'closed';

export function reminder(c: Conversation, now: number): string[] {
  return [`${PHRASES[c.language].reminder} ${pendingQuestion(c, now)}`];
}

/** Handles one customer message and returns our replies. Changes `c`. */
export async function respond(c: Conversation, message: string, tools: Tools): Promise<string[]> {
  if (c.status === 'opted_out') return [];
  if (c.status === 'needs_ops') c.status = 'open';

  const facts = await understand(c, message, tools);
  if (facts.language && c.policy.languages.includes(facts.language)) c.language = facts.language;
  const p = PHRASES[c.language];

  if (facts.stop) {
    c.status = 'opted_out';
    c.draft = {};
    await tools.save('opt-out', {});
    return [p.stopped];
  }

  // "No" to "Do you still want it?" means cancel.
  if (facts.confirm === 'no' && c.asked === 'want' && !facts.date && !facts.slot) facts.cancel = true;

  const problem = await updateDraft(c, message, facts, tools);
  if (problem) return progress(c, problem);

  if (c.asked === 'confirm' && !facts.changed) {
    // Repeating the same request, as in "I don't want it, take it back", confirms it.
    const repeated = (facts.cancel && !!c.draft.cancel)
      || (facts.confirm !== 'no' && !c.draft.cancel && !!(facts.date || facts.slot || facts.payOnline));
    if (facts.confirm === 'yes' || repeated) return progress(c, await commit(c, tools));
  }

  // The brand does not allow this change, so a person has to decide.
  if ((c.draft.cancel && !c.policy.allowCancel) || (c.draft.prepaid && !c.policy.allowPrepaid)) {
    c.draft = {};
    c.status = 'needs_ops';
    return [p.toHuman];
  }

  if (facts.changed) {
    const reply = nextStep(c, tools.now());
    return progress(c, facts.discount ? [p.noPromises, ...reply] : reply);
  }

  if (facts.wantsHuman) {
    c.status = 'needs_ops';
    return [p.toHuman];
  }
  if (facts.discount) {
    c.draft = {};
    c.asked = 'refused';
    return progress(c, [p.noPromises]);
  }
  if (facts.abusive) {
    const alreadyClosed = c.status === 'closed';
    if (c.status !== 'resolved') c.status = 'closed';
    c.draft = {};
    return alreadyClosed ? [] : [p.angry];
  }
  if (facts.asksAboutOrder) return progress(c, [`${p.order(c.order)} ${pendingQuestion(c, tools.now())}`.trim()]);
  if (facts.wrongAddress) {
    c.draft = { ...c.draft, address: c.draft.address ?? {}, cancel: undefined };
    c.asked = 'address';
    return progress(c, [p.askAddress]);
  }
  if (facts.offTopic) return progress(c, [`${p.offTopic} ${pendingQuestion(c, tools.now())}`.trim()]);

  if (facts.confirm === 'no') {
    if (c.asked === 'optionalSlot' || c.asked === 'nothing') {
      c.asked = 'nothing';
      return progress(c, [p.allSet]);
    }
    c.draft = {};
    c.asked = 'change';
    return progress(c, [p.askChange]);
  }
  if (facts.confirm === 'yes') {
    if (c.asked === 'want' || c.asked === 'optionalSlot') {
      c.asked = 'date';
      return progress(c, [say.askDate(c.language, openDates(tools.now()))]);
    }
    return progress(c, [c.asked === 'nothing' ? p.allSet : pendingQuestion(c, tools.now())]);
  }

  c.unclear++;
  if (c.unclear >= MAX_UNCLEAR) {
    c.status = 'needs_ops';
    return [p.toHuman];
  }
  return [`${p.unclear} ${pendingQuestion(c, tools.now())}`.trim()];
}

/** We understood the customer, so a closed chat opens again. */
function progress(c: Conversation, replies: string[]): string[] {
  c.unclear = 0;
  if (c.status === 'closed') c.status = 'open';
  return replies;
}

type MessageFacts = Facts & { changed: boolean };

async function understand(c: Conversation, message: string, tools: Tools): Promise<MessageFacts> {
  const { facts: rules, clear } = readWithRules(message, tools.now());
  const address = parseAddress(message);
  const waitingForAddressText = c.asked === 'line1' || c.asked === 'landmark' || c.asked === 'pincode' || c.asked === 'address';
  // While we wait for an address, unread text may be one, so it stays out of the LLM.
  const mayHoldAddress = waitingForAddressText && !address.line1 && /\d/.test(message);
  if (clear || !tools.llm || mayHoldAddress || (c.asked === 'landmark' && !address.line1)) return { ...rules, changed: false };

  try {
    const safe = maskPersonalData(message, c.order.name);
    const { facts, usage } = await readWithLlm(tools.llm, safe, c.asked, tools.now());
    tools.onUsage(usage);
    return { ...combine(rules, facts), changed: false };
  } catch (error) {
    tools.onLlmError(error);
    return { ...rules, changed: false };
  }
}

/** Adds what the customer asked for to the draft. Returns a reply when a value cannot be accepted. */
async function updateDraft(c: Conversation, message: string, facts: MessageFacts, tools: Tools): Promise<string[] | null> {
  const p = PHRASES[c.language];
  const before = JSON.stringify(c.draft);
  const done = () => {
    facts.changed = JSON.stringify(c.draft) !== before;
    return null;
  };

  if (facts.cancel && !facts.date && !facts.payOnline) {
    c.draft = { cancel: true };
    return done();
  }

  const badAddress = await updateAddress(c, message, facts, tools);
  if (badAddress) return badAddress;

  if (facts.payOnline) c.draft = { ...c.draft, prepaid: true, cancel: undefined };

  if (facts.date || facts.slot) {
    const now = tools.now();
    const date = facts.date ?? c.draft.date;
    const slot = facts.slot ?? c.draft.slot;
    c.draft = { ...c.draft, date, slot, cancel: undefined };
    if (date) {
      const slots = openSlots(date, now);
      if (!slots.length) {
        c.draft.date = undefined;
        c.asked = 'date';
        return [say.dateNotOpen(c.language, openDates(now))];
      }
      if (slot && !slots.includes(slot)) {
        c.draft.slot = undefined;
        c.asked = 'slot';
        return [say.slotNotOpen(c.language, slots)];
      }
    }
  }
  return done();

  async function updateAddress(c: Conversation, message: string, facts: Facts, tools: Tools): Promise<string[] | null> {
    const parts = parseAddress(message);
    const expected = !!c.draft.address || reasonOf(c.reason) === 'address' || ['address', 'line1', 'landmark', 'pincode'].includes(c.asked);
    const plainText = !facts.confirm && !facts.date && !facts.slot && !facts.payOnline && !facts.cancel && !facts.abusive
      && !facts.discount && !facts.offTopic && !facts.wantsHuman && !facts.asksAboutOrder && !facts.wrongAddress;
    if (c.asked === 'line1' && !parts.line1 && !parts.pincode && plainText) parts.line1 = message.trim();
    if (c.asked === 'landmark' && !parts.landmark && !parts.pincode && plainText) parts.landmark = message.trim();

    if (parts.badPincode && !expected && !parts.line1) delete parts.badPincode;
    if (parts.landmark && !expected && !parts.line1 && !parts.pincode) delete parts.landmark;
    if (!parts.line1 && !parts.landmark && !parts.pincode && !parts.badPincode) return null;

    const address: Partial<AddressDraft> = { city: c.address.city, ...c.draft.address };
    if (parts.line1) address.line1 = parts.line1;
    if (parts.landmark) address.landmark = parts.landmark;
    // Only the pincode was wrong: keep the street we already have.
    if (parts.pincode && !address.line1 && /\d/.test(c.address.line1)) address.line1 = c.address.line1;
    c.draft = { ...c.draft, address, cancel: undefined };

    if (parts.badPincode) {
      delete address.pincode;
      c.asked = 'pincode';
      return [p.badPincode];
    }
    if (parts.pincode) {
      if ((await tools.isServiceable(parts.pincode)) === false) {
        delete address.pincode;
        c.asked = 'pincode';
        return [p.notServed(parts.pincode)];
      }
      address.pincode = parts.pincode;
      // The customer may have moved to another city, and often writes it behind the street.
      address.city = cityOf(parts.pincode) || address.city;
      if (address.line1) address.line1 = withoutCity(address.line1, address.city ?? '');
    }
    return null;
  }
}

const withoutCity = (line: string, city: string) => (line.toLowerCase().endsWith(city.toLowerCase()) && line.slice(0, line.length - city.length).replace(/[\s,]+$/, '')) || line;

/** Asks for the next missing detail, or asks the customer to confirm. */
function nextStep(c: Conversation, now: number): string[] {
  const p = PHRASES[c.language];
  const { address, date, slot } = c.draft;
  const ask = (asked: Asked, reply: string) => {
    c.asked = asked;
    return [reply];
  };
  if (address) {
    if (!address.line1) return ask('line1', p.askLine1);
    if (!address.landmark) return ask('landmark', p.askLandmark);
    if (!address.pincode) return ask('pincode', p.askPincode);
  }
  if (slot && !date) return ask('date', say.askDate(c.language, openDates(now)));
  if (date && !slot) return ask('slot', say.askSlot(c.language, openSlots(date, now)));
  return ask('confirm', confirmText(c.language, c.draft));
}

/** Repeats what we are waiting for. */
function pendingQuestion(c: Conversation, now: number): string {
  const p = PHRASES[c.language];
  switch (c.asked) {
    case 'want': return p.askWant;
    case 'address': return p.askAddress;
    case 'line1': return p.askLine1;
    case 'landmark': return p.askLandmark;
    case 'pincode': return p.askPincode;
    case 'payment': return p.askPayment;
    case 'refused': return p.askRefused;
    case 'date': return say.askDate(c.language, openDates(now));
    case 'slot': return say.askSlot(c.language, openSlots(c.draft.date ?? openDates(now)[0], now));
    case 'optionalSlot': return say.askOptionalSlot(c.language, openDates(now));
    case 'confirm': return confirmText(c.language, c.draft);
    case 'change': return p.askChange;
    case 'nothing': return '';
  }
}

/** Writes the confirmed draft to the TMS, one change at a time. */
async function commit(c: Conversation, tools: Tools): Promise<string[]> {
  const p = PHRASES[c.language];
  const { cancel, address, prepaid, date, slot } = c.draft;
  const steps: { outcome: Outcome; action: Write['action']; body: Write['body'] }[] = [];

  if (cancel) {
    steps.push({ outcome: 'rto', action: 'rto', body: { reason: 'Customer does not want the order' } });
  } else {
    if (address) steps.push({ outcome: 'address', action: 'address', body: address as Record<string, string> });
    if (prepaid) steps.push({ outcome: 'prepaid', action: 'payment-mode', body: { mode: 'prepaid' } });
    if (date && slot) {
      const body = { date, slot, note: 'Agreed with the customer' };
      steps.push({ outcome: 'reattempt', action: 'reattempt', body });
    }
  }

  const replies: string[] = [];
  for (const step of steps) {
    const result = await tools.save(step.action, step.body);
    if (result.ok) {
      replies.push(savedText(c.language, step.action, step.body, result.paymentLink));
    } else if (result.pending) {
      if (!replies.includes(p.saving)) replies.push(p.saving);
    } else {
      return [...replies, ...refused(c, step.outcome, result.code, tools.now())];
    }
    if (step.outcome === 'address') c.address = address as AddressDraft;
    c.outcomes = [...c.outcomes.filter((o) => o !== step.outcome), step.outcome];
    c.status = 'resolved';
  }

  c.draft = {};
  c.asked = 'nothing';
  if (!cancel && !date) {
    c.asked = 'optionalSlot';
    replies.push(say.askOptionalSlot(c.language, openDates(tools.now())));
  }
  return replies;
}

/** The TMS said no. Ask for a better value, or pass it to the ops team. */
function refused(c: Conversation, outcome: Outcome, code: string, now: number): string[] {
  const p = PHRASES[c.language];
  if (outcome === 'address' && c.draft.address) {
    const pincode = c.draft.address.pincode ?? '';
    delete c.draft.address.pincode;
    c.asked = 'pincode';
    return [p.notServed(pincode)];
  }
  if (outcome === 'reattempt' && /SUNDAY|DATE|SLOT/.test(code)) {
    c.draft = {};
    c.asked = 'date';
    return [say.dateNotOpen(c.language, openDates(now))];
  }
  c.status = 'needs_ops';
  return [p.toHuman];
}
