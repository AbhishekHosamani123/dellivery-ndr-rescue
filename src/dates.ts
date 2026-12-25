import type { Slot } from './tms.ts';

const IST_OFFSET = 5.5 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS_AHEAD = 3;

/** Hour (IST) after which a slot can no longer be booked for today. */
const SLOT_ENDS: Record<Slot, number> = { morning: 12, afternoon: 16, evening: 20 };
export const SLOTS: Slot[] = ['morning', 'afternoon', 'evening'];

/** Today's date in India as YYYY-MM-DD, plus an optional number of days. */
export function istDate(now: number, plusDays = 0): string {
  return new Date(now + IST_OFFSET + plusDays * DAY).toISOString().slice(0, 10);
}

/** 0 is Sunday. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Slots that can be booked on a date: today to 3 days ahead, no Sundays, nothing already past. */
export function openSlots(date: string, now: number): Slot[] {
  const today = istDate(now);
  if (date < today || date > istDate(now, MAX_DAYS_AHEAD) || weekday(date) === 0) return [];
  if (date > today) return SLOTS;
  const hour = new Date(now + IST_OFFSET).getUTCHours();
  return SLOTS.filter((slot) => hour < SLOT_ENDS[slot]);
}

/** We never start a message at night. From 9 in the evening it waits until 9 in the morning. */
export function daytime(at: number): number {
  const hour = new Date(at + IST_OFFSET).getUTCHours();
  return hour >= 9 && hour < 21 ? at : Date.parse(`${istDate(at, hour < 9 ? 0 : 1)}T09:00:00+05:30`);
}

export function openDates(now: number): string[] {
  const dates = [];
  for (let n = 0; n <= MAX_DAYS_AHEAD; n++) {
    const date = istDate(now, n);
    if (openSlots(date, now).length) dates.push(date);
  }
  return dates;
}

/** Midnight in India at the start of the last `days` days. Today is the last of them. Every report starts here, so their figures agree. */
export const daysStart = (days: number, now = Date.now()): number => Date.parse(`${istDate(now, 1 - days)}T00:00:00+05:30`);

/** How far back the shop's history goes for a report. */
export const MOST_DAYS = 730;
/** The days a report covers: how many, and the moment it ends. */
export interface Span { days: number; now: number }
/** Reads `from` and `to` as days like 2026-12-25, both included, or `days` up to today. Without a sensible choice it is the last 30 days. */
export function readSpan({ from = '', to = '', days = '' }: Record<string, string | undefined>, now = Date.now()): Span {
  const midnight = (day: string) => (/^\d{4}-\d\d-\d\d$/.test(day) ? Date.parse(`${day}T00:00:00+05:30`) : NaN);
  const today = daysStart(1, now);
  const last = Math.min(Number.isNaN(midnight(to)) ? today : midnight(to), today);
  const whole = (count: number) => (Number.isInteger(count) && count >= 1 && count <= MOST_DAYS ? count : 30);
  return { days: whole(from ? Math.round((last - midnight(from)) / 86_400_000) + 1 : Number(days)), now: last === today ? now : last + 86_400_000 - 1 };
}
