/** Reads WhatsApp's own messages. Their shape is written down here, so that this file needs no WhatsApp package and can be tested. */

import type { Incoming } from '../../src/link.ts';

interface Content {
  conversation?: string | null;
  extendedTextMessage?: { text?: string | null } | null;
  imageMessage?: { caption?: string | null } | null;
  videoMessage?: { caption?: string | null } | null;
  documentMessage?: { caption?: string | null } | null;
  audioMessage?: object | null;
  stickerMessage?: object | null;
  locationMessage?: object | null;
  contactMessage?: object | null;
  ephemeralMessage?: { message?: Content | null } | null;
  viewOnceMessage?: { message?: Content | null } | null;
  viewOnceMessageV2?: { message?: Content | null } | null;
  documentWithCaptionMessage?: { message?: Content | null } | null;
}

interface Key {
  remoteJid?: string | null;
  /** The address with the phone number, when `remoteJid` hides it (…@lid). */
  remoteJidAlt?: string;
  fromMe?: boolean | null;
  id?: string | null;
}

export interface RawMessage {
  key: Key;
  message?: Content | null;
  pushName?: string | null;
}

/** `919876543210:4@s.whatsapp.net` is a person's phone number and device. Groups, channels and hidden numbers have other endings. */
export const phoneOf = (address?: string | null) => /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(address ?? '')?.[1];

/** The words of a message, empty for a voice note or a picture without words. Null for everything a person did not write, such as reactions. */
function wordsOf(message?: Content | null): string | null {
  if (!message) return null;
  const inner = message.ephemeralMessage ?? message.viewOnceMessage ?? message.viewOnceMessageV2 ?? message.documentWithCaptionMessage;
  if (inner) return wordsOf(inner.message);
  const written = message.conversation ?? message.extendedTextMessage?.text;
  if (written) return written;
  const file = message.imageMessage ?? message.videoMessage ?? message.documentMessage;
  if (file) return file.caption ?? '';
  return message.audioMessage || message.stickerMessage || message.locationMessage || message.contactMessage ? '' : null;
}

/** Null when it is not a message from a person to the shop. Without `phone`, WhatsApp hid the number and it must be looked up. */
export function readMessage({ key, message, pushName }: RawMessage): { id: string; phone?: string; name: string; text: string } | null {
  const phone = phoneOf(key.remoteJid) ?? phoneOf(key.remoteJidAlt);
  if (key.fromMe || !key.id || (!phone && !key.remoteJid?.endsWith('@lid'))) return null;
  const text = wordsOf(message);
  return text === null ? null : { id: key.id, phone, name: (pushName ?? '').slice(0, 40), text: text.trim().slice(0, 1000) };
}

/** 3 is two grey ticks, 4 is two blue ticks, 5 is a voice note that was played. */
export function readReceipt({ key, update }: { key: Key; update: { status?: number | null } }): Extract<Incoming, { kind: 'receipt' }> | null {
  const status = update.status ?? 0;
  if (!key.fromMe || !key.id || status < 3) return null;
  return { kind: 'receipt', id: key.id, seen: status === 3 ? 'delivered' : 'read' };
}
