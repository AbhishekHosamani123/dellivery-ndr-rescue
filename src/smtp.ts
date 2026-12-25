/**
 * A small mail client (SMTP). It logs in to the merchant's mail server and hands over one letter.
 *
 * The connection is passed in, so a test can play the server without a network.
 * An error carries only its kind, never the server's words, because these can hold an address.
 */

import { isAddress, oneLine, type Account, type Trouble } from './mailbox.ts';

/** The parts of a Cloudflare socket that we use. */
export type Line = Pick<Socket, 'readable' | 'writable' | 'opened' | 'close'> & { startTls(): Line };
export type Dial = (address: { hostname: string; port: number }, options: SocketOptions) => Line;

/** For everything from the first word to the last. */
const TIME_LIMIT = 30_000;
const LONGEST_ANSWER = 20_000;

export class MailError extends Error {
  kind: Trouble;
  constructor(kind: Trouble) {
    super(`Mail: ${kind}`);
    this.kind = kind;
  }
}

// The letter as text

export interface Message {
  from: { name: string; address: string };
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where one click ends the offers. Mail programs show it as their own button. */
  stop?: string;
  at: number;
  id: string;
}

const base64 = (text: string) => btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''));

/** The head of a letter may hold only plain letters. Hindi, Tamil and very long texts go into it as short encoded pieces, and no letter is cut in two. */
export function encodeWords(value: string): string {
  const text = oneLine(value);
  if (text.length <= 60 && /^[ -~]*$/.test(text) && !text.includes('=?')) return text;
  const pieces = [''];
  for (const letter of text) {
    const piece = pieces.at(-1)! + letter;
    if (new TextEncoder().encode(piece).length > 39) pieces.push(letter);
    else pieces[pieces.length - 1] = piece;
  }
  return pieces.map((piece) => `=?UTF-8?B?${base64(piece)}?=`).join('\r\n ');
}

/** Writes the whole letter. Nothing that is put in can start a new line, so nothing can add a line to the head. */
export function writeMessage({ from, to, subject, text, html, stop, at, id }: Message): string {
  const edge = `shopi-${id}`;
  const name = encodeWords(from.name.replace(/["\\]/g, ''));
  const part = (type: string, content: string) => [
    `--${edge}`, `Content-Type: text/${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '',
    base64(content.replace(/\r?\n/g, '\r\n')).replace(/.{76}(?=.)/g, '$&\r\n'),
  ];
  return [
    `From: ${name.startsWith('=?') ? name : `"${name}"`} <${oneLine(from.address)}>`,
    `To: <${oneLine(to)}>`,
    `Subject: ${encodeWords(subject)}`,
    `Date: ${new Date(at).toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${oneLine(from.address).split('@')[1]}>`,
    ...(stop ? [`List-Unsubscribe: <${oneLine(stop)}>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click'] : []),
    'Auto-Submitted: auto-generated', // Keeps holiday replies away.
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${edge}"`,
    '',
    ...part('plain', text),
    ...part('html', html),
    `--${edge}--`,
  ].join('\r\n');
}

// The talk with the server

interface Answer { code: number; text: string }
/** "250-" means that more lines follow. "250 " is the last one. */
const WHOLE_ANSWER = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*|\r?)\n/;

/** Codes that start with 2 or 3 are good. 4 means later, and so does 5.4.5, the daily limit of Gmail. */
function expect({ code, text }: Answer, otherwise: Trouble): void {
  if (code < 400) return;
  throw new MailError(code < 500 || /^\d{3}[- ]5\.4\.5/m.test(text) ? 'busy' : otherwise);
}

class Talk {
  opened = false;
  /** From the moment the letter itself is on its way. After that, only the server knows whether it has it. */
  handed = false;
  private line: Line;
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private waiting = '';

  constructor(line: Line) {
    this.line = line;
    this.reader = line.readable.getReader();
    this.writer = line.writable.getWriter();
  }

  close(): void {
    this.line.close().catch(() => {});
  }

  private async answer(): Promise<Answer> {
    for (;;) {
      const whole = this.waiting.match(WHOLE_ANSWER);
      if (whole) {
        this.waiting = this.waiting.slice(whole[0].length);
        return { code: Number(whole[1]), text: whole[0] };
      }
      const { value, done } = await this.reader.read();
      if (done || this.waiting.length > LONGEST_ANSWER) throw new MailError('silent');
      this.waiting += new TextDecoder().decode(value);
    }
  }

  private send = (text: string) => this.writer.write(new TextEncoder().encode(text));

  /** One command and its answer. A line break would make two commands out of it. */
  private async ask(command: string): Promise<Answer> {
    if (/[\r\n]/.test(command)) throw new MailError('refused');
    await this.send(`${command}\r\n`);
    return this.answer();
  }

  /** Returns what the server can do. The name is what other mail programs say when a computer has none. */
  private async hello(): Promise<string> {
    const answer = await this.ask('EHLO [127.0.0.1]');
    expect(answer, 'refused');
    return answer.text;
  }

  /** Anyone could have sent what came before the encryption, so it is thrown away. */
  private encrypt(): void {
    this.reader.releaseLock();
    this.writer.releaseLock();
    this.line = this.line.startTls();
    this.reader = this.line.readable.getReader();
    this.writer = this.line.writable.getWriter();
    this.waiting = '';
  }

  private async logIn({ address, password }: Account, offers: string): Promise<void> {
    if (/^250[- ]AUTH[ =].*\bPLAIN\b/im.test(offers)) return expect(await this.ask(`AUTH PLAIN ${base64(`\0${address}\0${password}`)}`), 'password');
    for (const word of ['AUTH LOGIN', base64(address), base64(password)]) expect(await this.ask(word), 'password');
  }

  async hand(account: Account, to: string, message: string): Promise<void> {
    await this.line.opened;
    this.opened = true;
    expect(await this.answer(), 'refused');
    let offers = await this.hello();
    if (account.port !== 465 && !account.plain) {
      if (!/^250[- ]STARTTLS\s*$/im.test(offers) || (await this.ask('STARTTLS')).code !== 220) throw new MailError('safety');
      this.encrypt();
      offers = await this.hello();
    }
    await this.logIn(account, offers);
    expect(await this.ask(`MAIL FROM:<${account.address}>`), 'refused');
    expect(await this.ask(`RCPT TO:<${to}>`), 'address');
    expect(await this.ask('DATA'), 'refused');
    this.handed = true;
    await this.send(`${message.replace(/^\./gm, '..')}\r\n.\r\n`); // A line with one dot ends the letter, so its own dots are doubled.
    expect(await this.answer(), 'refused');
    await this.send('QUIT\r\n').catch(() => {}); // The server has the letter. Nothing after this matters.
  }
}

/** Hands one letter to the merchant's mail server. Throws a `MailError` when the server did not take it. */
export async function deliver(dial: Dial, account: Account, to: string, message: string): Promise<void> {
  if (![account.address, to].every(isAddress)) throw new MailError('address');
  const talk = new Talk(dial({ hostname: account.host, port: account.port }, { secureTransport: account.plain ? 'off' : account.port === 465 ? 'on' : 'starttls', allowHalfOpen: false }));
  let timer = null as ReturnType<typeof setTimeout> | null;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new MailError('silent')), TIME_LIMIT); });
  try {
    await Promise.race([talk.hand(account, to, message), late]);
  } catch (error) {
    const kind = error instanceof MailError ? error.kind : talk.opened ? 'silent' : 'server';
    throw new MailError(kind === 'silent' && talk.handed ? 'unsure' : kind);
  } finally {
    clearTimeout(timer);
    talk.close();
  }
}
