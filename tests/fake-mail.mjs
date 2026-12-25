/**
 * A mail server for tests. It listens on this computer only, keeps every letter in memory and sends nothing on.
 *
 *   node tests/fake-mail.mjs           SMTP on 127.0.0.1:2525, and the letters on http://127.0.0.1:8025
 *   GET    http://127.0.0.1:8025       the letters as JSON, oldest first: from, to, subject, head, text, html
 *   DELETE http://127.0.0.1:8025       forgets them
 *
 * In the dashboard choose "Another provider", the server localhost, the port 2525 and any password.
 * The shop accepts that only while it runs on localhost itself.
 * To see problems: the password "wrong" is refused, and so is a customer address that starts with "refuse".
 * An address that starts with "busy" is told to come back later.
 */

import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';

const decode = (text) => Buffer.from(text, 'base64').toString('utf8');
const words = (text) => text.replace(/\r\n[ \t]+/g, ' ').replace(/(?<=\?=) (?==\?)/g, '').replace(/=\?UTF-8\?B\?([^?]*)\?=/gi, (_, piece) => `\0${piece}\0`)
  .replace(/\0[^\0]*\0(?:\0[^\0]*\0)*/g, (pieces) => Buffer.concat(pieces.split('\0').filter(Boolean).map((piece) => Buffer.from(piece, 'base64'))).toString('utf8'));

/** Takes a letter apart again, the way a mail program does. */
export function readLetter(raw) {
  const [top, ...rest] = raw.split('\r\n\r\n');
  const head = Object.fromEntries(top.split(/\r\n(?![ \t])/).map((line) => [line.slice(0, line.indexOf(':')).toLowerCase(), words(line.slice(line.indexOf(':') + 1).trim())]));
  const edge = head['content-type']?.match(/boundary="([^"]+)"/)?.[1];
  const parts = rest.join('\r\n\r\n').split(`--${edge}`);
  const part = (type) => decode(parts.find((one) => one.includes(`Content-Type: ${type}`))?.split('\r\n\r\n')[1] ?? '');
  return { subject: head.subject, head, text: part('text/plain'), html: part('text/html'), raw };
}

function answer(socket, server) {
  let waiting = '';
  let step = 'command';
  let name = '';
  let letter = {};
  const say = (line) => socket.write(`${line}\r\n`);
  const logIn = (address, password) => {
    step = 'command';
    name = password === 'wrong' || server.trouble === 'password' ? '' : address;
    say(name ? '235 2.7.0 Welcome' : '535 5.7.8 Wrong password');
  };

  function command(line) {
    if (step === 'name') { name = decode(line); step = 'password'; return say('334 UGFzc3dvcmQ6'); }
    if (step === 'password') return logIn(name, decode(line));
    const [, from] = line.match(/^MAIL FROM:<([^>]*)>/i) ?? [];
    const [, to] = line.match(/^RCPT TO:<([^>]*)>/i) ?? [];
    if (/^(EHLO|HELO) /i.test(line)) return say('250-fake-mail\r\n250-AUTH LOGIN PLAIN\r\n250 SIZE 10000000');
    if (/^AUTH PLAIN /i.test(line)) return logIn(...decode(line.slice(11)).split('\0').slice(1));
    if (/^AUTH LOGIN$/i.test(line)) { step = 'name'; return say('334 VXNlcm5hbWU6'); }
    if (/^QUIT$/i.test(line)) { say('221 Bye'); return socket.end(); }
    if (!name) return say('530 5.7.0 Log in first');
    if (server.trouble === 'busy') return say('451 4.3.0 Come back later');
    if (from) { letter = { from }; return say(from === name ? '250 2.1.0 Ok' : '553 5.7.1 This is not your address'); }
    if (to?.startsWith('refuse')) return say('550 5.1.1 Nobody has this address');
    if (to?.startsWith('busy')) return say('451 4.3.0 Come back later');
    if (to) { letter.to = to; return say('250 2.1.5 Ok'); }
    if (/^DATA$/i.test(line) && letter.to) { step = 'letter'; return say('354 Go on'); }
    return say('500 5.5.1 What?');
  }

  say('220 fake-mail ready');
  socket.setEncoding('latin1').on('error', () => {}).on('data', (text) => {
    waiting += text;
    for (;;) {
      const stop = step === 'letter' ? '\r\n.\r\n' : '\r\n';
      const end = waiting.indexOf(stop);
      if (end < 0) return;
      const whole = waiting.slice(0, end);
      waiting = waiting.slice(end + stop.length);
      if (step !== 'letter') command(whole);
      else {
        server.letters.push({ ...letter, at: Date.now(), ...readLetter(whole.replace(/^\.\./gm, '.')) });
        step = 'command';
        say('250 2.0.0 Kept');
      }
    }
  });
}

/** Port 0 takes any free port. Set `trouble` to "password" or "busy" to let the server refuse everything. */
export async function startFakeMail({ smtp = 2525, http = 8025 } = {}) {
  const server = { letters: [], trouble: '' };
  const mail = createSocketServer((socket) => answer(socket, server));
  const list = createServer((request, response) => {
    if (request.method === 'DELETE') server.letters.length = 0;
    response.setHeader('Content-Type', 'application/json; charset=utf-8').end(JSON.stringify(server.letters, null, 2));
  });
  await Promise.all([[mail, smtp], [list, http]].map(([one, port]) => new Promise((done, fail) => one.on('error', fail).listen(port, '127.0.0.1', done))));
  return Object.assign(server, { smtp: mail.address().port, http: list.address().port, stop: () => { mail.close(); list.close(); } });
}

if (import.meta.main) {
  const { smtp, http } = await startFakeMail();
  console.log(`The mail server listens on 127.0.0.1:${smtp}. The letters are on http://127.0.0.1:${http}`);
}
