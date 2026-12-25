/** Stands in for the package "ws" inside the WhatsApp library: the same events, over Cloudflare's own WebSocket. */

import { EventEmitter } from 'node:events';

interface Options { origin?: string; headers?: Record<string, string>; handshakeTimeout?: number }

export default class Socket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  #socket?: WebSocket;

  constructor(url: string | URL, options: Options = {}) {
    super();
    void this.#open(String(url), options);
  }

  async #open(url: string, { origin = '', headers, handshakeTimeout = 20_000 }: Options) {
    try {
      const reply = await fetch(url.replace(/^ws/, 'http'), { headers: { ...headers, Upgrade: 'websocket', Origin: origin }, signal: AbortSignal.timeout(handshakeTimeout) });
      const socket = reply.webSocket;
      if (!socket) throw new Error(`WhatsApp answered ${reply.status}`);
      socket.binaryType = 'arraybuffer';
      socket.addEventListener('message', ({ data }) => this.emit('message', typeof data === 'string' ? data : Buffer.from(data as ArrayBuffer)));
      socket.addEventListener('close', ({ code, reason }) => this.#end(code, reason));
      socket.addEventListener('error', ({ error }) => this.emit('error', error ?? new Error('Connection error')));
      socket.accept();
      this.#socket = socket;
      if (this.readyState !== 0) return socket.close(1000); // Closed while it was still opening.
      this.readyState = 1;
      this.emit('open');
    } catch (error) {
      if (this.readyState === 3) return;
      this.emit('error', error);
      this.#end(1006, '');
    }
  }

  #end(code: number, reason: string) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close', code, Buffer.from(reason));
  }

  send(data: ArrayBuffer | Uint8Array | string, done?: (error?: Error) => void) {
    try {
      if (!this.#socket) throw new Error('Not connected');
      this.#socket.send(data);
      done?.();
    } catch (error) {
      done?.(error as Error);
    }
  }

  close() {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    try { this.#socket?.close(1000); } catch { /* It is closed already. */ }
    this.#end(1000, '');
  }
}
