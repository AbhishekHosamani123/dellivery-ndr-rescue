/** WhatsApp chats with customers, and the switch between the AI and a person. */

import { Hono } from 'hono';
import type { Ops, Words } from '../http.ts';

export const inbox = new Hono<Ops>();

export const inboxWords: Words = {};
