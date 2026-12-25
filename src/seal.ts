/** Locks the email password before it is stored, and signs the links in our letters. Each use has its own key, made from SESSION_SECRET. */

const bytesOf = (text: string) => new TextEncoder().encode(text);
const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

async function keyFor(secret: string, use: 'password' | 'links'): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', bytesOf(secret), 'HKDF', false, ['deriveKey']);
  const how = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: bytesOf(`shopi mail ${use}`) };
  return use === 'password'
    ? crypto.subtle.deriveKey(how, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    : crypto.subtle.deriveKey(how, base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign', 'verify']);
}

export async function lock(secret: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const hidden = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(secret, 'password'), bytesOf(text));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(hidden))}`;
}

/** Returns null when it was changed, or locked with another secret. */
export async function unlock(secret: string, locked: string): Promise<string | null> {
  const [iv, hidden] = locked.split('.').map(fromBase64);
  const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyFor(secret, 'password'), hidden).catch(() => null);
  return text && new TextDecoder().decode(text);
}

/** `stop` also starts the offers again. A ticket for one use does not work for another. */
export type TicketUse = 'open' | 'confirm' | 'stop';

/** The end of a link in one letter: the letter's number, signed so that nobody can make up another one. */
export async function ticketFor(secret: string, use: TicketUse, id: number): Promise<string> {
  const mark = await crypto.subtle.sign('HMAC', await keyFor(secret, 'links'), bytesOf(`${use}:${id}`));
  return `${id}.${toBase64(new Uint8Array(mark)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
}

/** Returns the letter's number, or null when we did not sign this ticket. */
export async function readTicket(secret: string, use: TicketUse, ticket: string): Promise<number | null> {
  const [, id, mark] = ticket.match(/^(\d{1,12})\.([\w-]{43})$/) ?? [];
  if (!mark) return null;
  const signature = fromBase64(mark.replaceAll('-', '+').replaceAll('_', '/'));
  return (await crypto.subtle.verify('HMAC', await keyFor(secret, 'links'), signature, bytesOf(`${use}:${id}`))) ? Number(id) : null;
}
