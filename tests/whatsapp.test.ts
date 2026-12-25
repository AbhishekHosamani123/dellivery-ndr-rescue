import { describe, expect, it } from 'vitest';
import type { Env } from '../src/desk.ts';
import type { Link, Sent } from '../src/link.ts';
import { GatewayError, linkStatus, readIncoming, send, TIMED_OUT } from '../src/whatsapp.ts';
import { phoneOf, readMessage, readReceipt, type RawMessage } from '../whatsapp/src/read.ts';
import { CHECK_EVERY, CHECK_FOR, duty, HEARTBEAT, next, SCAN_TIME, STAY_ONLINE, type Step } from '../whatsapp/src/state.ts';

describe('the link', () => {
  const after = (...steps: Step[]) => steps.reduce<Link>(next, { state: 'disconnected' });
  const start: Step = { type: 'start', now: 1000 };
  const code: Step = { type: 'code', qr: 'ref-1', now: 2000 };
  const open: Step = { type: 'open', phone: '919876543210' };

  it('always shows the newest code', () => {
    expect(after(start)).toEqual({ state: 'connecting', until: 1000 + SCAN_TIME });
    expect(after(start, code, { type: 'code', qr: 'ref-2', now: 60_000 })).toMatchObject({ state: 'connecting', qr: 'ref-2', madeAt: 60_000 });
  });
  it('hides the code after the scan, and lives through the restart that WhatsApp asks for', () => {
    expect(after(start, code, { type: 'scanned' }, { type: 'closed', code: 515 })).toEqual({ state: 'connecting', scanned: true });
    expect(after(start, code, { type: 'scanned' }, { type: 'closed', code: 515 }, open)).toEqual({ state: 'connected', phone: '919876543210' });
  });
  it('ends when nobody scans, and says so when WhatsApp gave no code at all', () => {
    expect(after(start, code, { type: 'closed', code: 408 })).toEqual({ state: 'expired' });
    expect(after(start, { type: 'closed', code: 1006 })).toMatchObject({ state: 'disconnected', problem: expect.stringContaining('did not answer') });
  });
  it('keeps the number while it gets a lost connection back', () => {
    expect(after(start, open, { type: 'closed', code: 428 })).toEqual({ state: 'reconnecting', phone: '919876543210' });
    expect(after(start, open, { type: 'closed', code: 440 }, open)).toEqual({ state: 'connected', phone: '919876543210' });
  });
  it('knows when the phone removed the shop, or WhatsApp blocked the number', () => {
    expect(after(start, open, { type: 'closed', code: 401 })).toEqual({ state: 'logged_out' });
    expect(after(start, open, { type: 'closed', code: 403 })).toMatchObject({ state: 'logged_out', problem: expect.stringContaining('blocked') });
    expect(after(start, code, { type: 'scanned' }, { type: 'closed', code: 401 })).toEqual({ state: 'logged_out' });
    expect(after(start, open, { type: 'unlinked' })).toEqual({ state: 'disconnected' });
  });
});

describe('being online', () => {
  it('stays online while it is in use, with an alarm every minute', () => {
    expect(duty({ online: true, until: STAY_ONLINE }, 0)).toEqual({ online: true, until: STAY_ONLINE, next: HEARTBEAT });
    expect(duty({ online: true, until: 90_000 }, 60_000).next).toBe(90_000);
  });
  it('then closes, and looks for new messages now and then', () => {
    const closed = duty({ online: true, until: 100 }, 100);
    expect(closed).toEqual({ online: false, until: 100, next: 100 + CHECK_EVERY });
    const check = duty(closed, closed.next);
    expect(check).toEqual({ online: true, until: closed.next + CHECK_FOR, next: closed.next + CHECK_FOR });
    expect(duty(check, check.next).online).toBe(false);
  });
  it('costs a small part of the free 13,000 GB-seconds when nobody uses it', () => {
    expect((86_400_000 / (CHECK_EVERY + CHECK_FOR)) * (CHECK_FOR / 1000) * 0.128).toBeLessThan(500);
  });
});

describe('reading WhatsApp', () => {
  const key = { remoteJid: '919876543210@s.whatsapp.net', fromMe: false, id: 'A1' };
  const read = (part: Partial<RawMessage>) => readMessage({ key, message: { conversation: ' Where is it? ' }, pushName: 'Asha', ...part });

  it('reads a text from a person', () => {
    expect(read({})).toEqual({ id: 'A1', phone: '919876543210', name: 'Asha', text: 'Where is it?' });
    expect(read({ message: { extendedTextMessage: { text: 'With a link' } } })?.text).toBe('With a link');
    expect(read({ message: { ephemeralMessage: { message: { extendedTextMessage: { text: 'Gone tomorrow' } } } } })?.text).toBe('Gone tomorrow');
    expect(read({ key: { ...key, remoteJid: '919876543210:7@s.whatsapp.net' }, pushName: undefined })).toMatchObject({ phone: '919876543210', name: '' });
  });
  it('gives a picture its words, and a voice note no words', () => {
    expect(read({ message: { imageMessage: { caption: 'This one' } } })?.text).toBe('This one');
    expect(read({ message: { audioMessage: {} } })?.text).toBe('');
  });
  it('finds the phone number behind a hidden address', () => {
    expect(read({ key: { ...key, remoteJid: '123456789012345@lid', remoteJidAlt: '919876543210@s.whatsapp.net' } })?.phone).toBe('919876543210');
    const hidden = read({ key: { ...key, remoteJid: '123456789012345@lid' } });
    expect(hidden).toMatchObject({ id: 'A1', text: 'Where is it?' });
    expect(hidden?.phone).toBeUndefined();
    expect(phoneOf('123456789012345@lid')).toBeUndefined();
  });
  it('leaves out groups, channels, status posts and what we wrote ourselves', () => {
    for (const remoteJid of ['120363021234567890@g.us', 'status@broadcast', '120363021234567890@newsletter', '1765@broadcast', undefined]) expect(read({ key: { ...key, remoteJid } })).toBeNull();
    expect(read({ key: { ...key, fromMe: true } })).toBeNull();
  });
  it('leaves out reactions and other signals', () => {
    for (const message of [null, {}, { reactionMessage: { text: 'x' } }, { protocolMessage: {} }]) expect(read({ message: message as RawMessage['message'] })).toBeNull();
  });
  it('cuts a very long text', () => {
    expect(read({ message: { conversation: 'a'.repeat(5000) } })?.text).toHaveLength(1000);
  });
  it('reads the ticks of our own messages only', () => {
    const mine = { ...key, fromMe: true };
    expect(readReceipt({ key: mine, update: { status: 3 } })).toEqual({ kind: 'receipt', id: 'A1', seen: 'delivered' });
    expect(readReceipt({ key: mine, update: { status: 4 } })?.seen).toBe('read');
    for (const status of [undefined, null, 0, 1, 2]) expect(readReceipt({ key: mine, update: { status } })).toBeNull();
    expect(readReceipt({ key, update: { status: 4 } })).toBeNull();
  });
});

describe('the shop and its WhatsApp Worker', () => {
  const env = (object: object) => ({ SESSION_SECRET: 's', WHATSAPP: { idFromName: () => 'id', get: () => object } }) as unknown as Env;
  const sending = (sent: Sent) => send(env({ send: async () => sent }), '919876543210', 'Hello');

  it('sends, and says whether another try is safe', async () => {
    expect(await sending({ id: 'B2' })).toBe('B2');
    const status = (sent: Sent) => sending(sent).catch((error: GatewayError) => error.status);
    expect(await status({ problem: 'Not reached', again: true })).not.toBe(TIMED_OUT);
    expect(await status({ problem: 'Not confirmed', again: false })).toBe(TIMED_OUT);
  });
  it('works on without that Worker', async () => {
    expect(await linkStatus(env({ status: async () => { throw new Error('No such Worker'); } }))).toEqual({ state: 'off' });
  });
  it('takes only what it knows', () => {
    const message = { kind: 'message', id: 'A1', phone: '919876543210', name: '', text: '' };
    for (const good of [message, { kind: 'receipt', id: 'A1', seen: 'read' }, { kind: 'number', phone: '', removed: true }]) expect(readIncoming(good)).toEqual(good);
    for (const bad of [null, 'x', {}, { ...message, phone: '12' }, { ...message, phone: '' }, { ...message, id: '' }, { ...message, text: 5 }, { kind: 'receipt', id: 'A1', seen: 'sent' }, { kind: 'number', phone: '<b>' }]) expect(readIncoming(bad)).toBeNull();
  });
});
