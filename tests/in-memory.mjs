/** What Cloudflare gives to a Durable Object, made from parts of Node. With it, a test can run the shop's own classes. */

import { once } from 'node:events';
import { connect as open } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { Readable, Writable } from 'node:stream';

export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}

/** For `cloudflare:sockets`. It reaches only a test server on this computer. */
export function connect({ port }) {
  const socket = open(port, '127.0.0.1');
  socket.on('error', () => {});
  return { readable: Readable.toWeb(socket), writable: Writable.toWeb(socket), opened: once(socket, 'connect'), close: async () => { socket.destroy(); } };
}

/** The storage of one object. `alarm` is the time at which it wants to be woken, and `told` is what it said to an open dashboard. */
export function memory() {
  const db = new DatabaseSync(':memory:');
  const exec = (query, ...values) => {
    if (/;\s*\S/.test(query)) return db.exec(query);
    const rows = db.prepare(query).all(...values);
    return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  const ctx = {
    alarm: null, told: [], waitUntil: () => {}, getWebSockets: () => [{ send: (text) => ctx.told.push(JSON.parse(text)) }],
    storage: { sql: { exec }, sync: async () => {}, setAlarm: async (time) => { ctx.alarm = time; }, transactionSync: (run) => run() },
  };
  return ctx;
}
