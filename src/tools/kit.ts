/** What every tool file shares. */

import { z } from 'zod';

export type Call = (path: string, init?: RequestInit) => Response | Promise<Response>;
export type Row = Record<string, any>;

/** `careful` marks what cannot be undone or reaches customers, so the AI asks the merchant first. */
export type Kind = 'look' | 'change' | 'careful';
export interface Table { title: string; columns: string[]; rows: (string | number)[][] }
export interface Tool {
  kind: Kind; name: string; title: string; about: string; shape: z.ZodRawShape; run: (input: any) => Promise<unknown>;
  /** The chat in the dashboard shows this result itself, so the model never sees the personal data in it. */
  table?: (result: any) => Table;
}

/** Collects tools, and calls the shop's routes for them. */
export function toolbox(call: Call) {
  const tools: Tool[] = [];
  return {
    tools,
    tool<Shape extends z.ZodRawShape>(kind: Kind, name: string, title: string, about: string, shape: Shape, run: (input: z.infer<z.ZodObject<Shape>>) => Promise<unknown>, table?: Tool['table']) {
      tools.push({ kind, name, title, about, shape, run, table });
    },
    async send(path: string, method = 'GET', body?: unknown) {
      const response = await call(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = (await response.json()) as any;
      if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
      return data;
    },
  };
}
export type Toolbox = ReturnType<typeof toolbox>;

export const query = (values: Row) => new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]));
/** For ids inside a route, so that an id cannot lead to another route. */
export const at = encodeURIComponent;
export const date = (time: number) => new Date(time).toISOString();

export const PAGE = z.number().int().min(1).optional().describe('Page number, from 1');
export const DAYS = z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe('Period in days. The default is 30');
export const LANGUAGES = ['en', 'hinglish', 'hi', 'ta'] as const;
