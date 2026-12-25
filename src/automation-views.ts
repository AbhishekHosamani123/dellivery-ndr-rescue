/** What the server sends to the pages Automation, Alerts, Watchlist and Festivals. */

import type { AlertKind } from './alerts.ts';
import type { StepKey } from './festivals.ts';
import type { Group } from './growth.ts';
import type { LogState, Mode, RuleId, Settings } from './rules.ts';
import type { Language } from './understand.ts';
import type { Wish, Wishes, WatchKind } from './watch.ts';

export interface RuleView {
  id: RuleId; mode: Mode; settings: Settings;
  /** When it last did something, and how often in 30 days. */
  last: number | null; month: number;
  /** False while something that it needs is missing. */
  ready: boolean;
}
export interface LogEntry {
  id: number; at: number; rule: RuleId; text: string; why: string; link: string; state: LogState;
  /** Who answered it, or took it back. */
  by: string | null;
  undo: boolean;
}
export interface AutomationsView {
  /** The switch "Stop all rules". */
  stopped: boolean;
  checked: number | null;
  /** What the rules did in the last 7 days. */
  week: number;
  rules: RuleView[];
  questions: LogEntry[];
}
/** `result` says in one sentence what came of the rule in the last 30 days. */
export interface RuleDetails extends RuleView { result: string | null; log: LogEntry[] }

export interface Shown { at?: number; what: string; why: string; link: string; sample: boolean }
export interface Preview {
  now: Shown[];
  /** The newest first. Null when the last 30 days cannot be tried. */
  past: Shown[] | null;
  pastCount: number;
  /** The same two counts without made-up sample orders. */
  real: { now: number; past: number };
}

export interface AlertSettings {
  /** The merchant's own email address, when one is connected. */
  address: string | null;
  stopped: boolean;
  kinds: { kind: AlertKind; on: boolean; email: boolean; settings?: Settings }[];
}

export interface Watched {
  kind: WatchKind; id: string; name: string; wishes: Wishes;
  /** Sales per day of the last 30 days, and of the 30 days before. */
  days: number[]; before: number[];
  /** Some of these sales are made-up samples. */
  sample: boolean;
  /** The wishes that are true now, counted with real orders only. */
  now: Wish[];
  price?: number; stock?: number;
  /** How many days the stock lasts. Null when nothing was sold. */
  left?: number | null;
  last: { at: number; text: string } | null;
}
export interface Watchlist { items: Watched[]; cities: { name: string; orders: number }[] }

export interface FestivalPlan {
  at: number; by: string; language: Language;
  tasks: { step: StepKey; id: number; done: boolean }[];
  /** `later` until the day it is prepared. `none` when nobody could get an offer. */
  offer: { state: 'later' | 'none' | 'waiting' | 'approved' | 'rejected' | 'replaced'; on: number | null; group: Group | null; percent: number | null };
}
export interface FestivalInShop {
  key: string;
  /** Orders of the last 90 days from the states where it matters most. Null when it matters all over India. */
  orders: number | null;
  products: { id: string; name: string; stock: number; need: number }[];
  plan: FestivalPlan | null;
}
/** `orders` counts all orders of the last 90 days from a city that we know. */
export interface FestivalsView { orders: number; sample: boolean; festivals: FestivalInShop[] }
