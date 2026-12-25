/** Days for the range picker. A day is a text like 2026-12-25, in the Indian calendar. */

export interface Range { from: string; to: string }

const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (at: number) => new Date(at).toISOString().slice(0, 10);

export const addDays = (day: string, count: number) => text(time(day) + count * DAY);
/** Both ends count. */
export const daysIn = ({ from, to }: Range) => Math.round((time(to) - time(from)) / DAY) + 1;

/** A month is a text like 2026-12. */
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number);
  return text(Date.UTC(year, number - 1 + count, 1)).slice(0, 7);
}
const monthOf = (month: string): Range => ({ from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) });

/** The days of a month. Null fills the first week up to its first day. Weeks begin on Monday. */
export function monthDays(month: string): (string | null)[] {
  const all = monthOf(month);
  const blanks = (new Date(time(all.from)).getUTCDay() + 6) % 7;
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: daysIn(all) }, (_, index) => addDays(all.from, index))];
}

export const QUICK = [7, 14, 30, 90];
export function quickRanges(today: string): [string, Range][] {
  const month = today.slice(0, 7);
  return [
    ...QUICK.map((days): [string, Range] => [`Last ${days} days`, { from: addDays(today, 1 - days), to: today }]),
    ['This month', { from: `${month}-01`, to: today }],
    ['Last month', monthOf(addMonths(month, -1))],
  ];
}

/** The range after a click on `day`. The first click starts a new one, the second one ends it, in either direction. */
export function pick(range: { from: string; to: string | null }, day: string): { from: string; to: string | null } {
  if (range.to) return { from: day, to: null };
  return day < range.from ? { from: day, to: range.from } : { from: range.from, to: day };
}

const show = (day: string, options: Intl.DateTimeFormatOptions) => new Date(time(day)).toLocaleDateString('en-IN', { timeZone: 'UTC', ...options });
export const dayText = (day: string) => show(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const monthText = (month: string) => show(`${month}-01`, { month: 'long', year: 'numeric' });

/** Last 30 days, or 3 Dec to 17 Dec. */
export function rangeText(range: Range, today: string): string {
  const quick = quickRanges(today).find(([, { from, to }]) => from === range.from && to === range.to);
  if (quick) return quick[0];
  const year = range.from.slice(0, 4) === today.slice(0, 4) && range.to.slice(0, 4) === today.slice(0, 4) ? undefined : '2-digit';
  const [from, to] = [range.from, range.to].map((day) => show(day, { day: 'numeric', month: 'short', year }));
  return from === to ? from : `${from} to ${to}`;
}
