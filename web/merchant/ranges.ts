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

/** 0 is Monday, because weeks begin there. */
const weekdayOf = (day: string) => (new Date(time(day)).getUTCDay() + 6) % 7;

/** The days of a month. Null fills the first week up to its first day. */
export function monthDays(month: string): (string | null)[] {
  const all = monthOf(month);
  return [...Array<null>(weekdayOf(all.from)).fill(null), ...Array.from({ length: daysIn(all) }, (_, index) => addDays(all.from, index))];
}

/** The same date in another month, or its last day when that month is shorter. */
function inMonth(day: string, count: number): string {
  const { to } = monthOf(addMonths(day.slice(0, 7), count));
  const same = `${to.slice(0, 8)}${day.slice(8)}`;
  return same > to ? to : same;
}
/** Where a key leads from a day in the calendar. */
export function walk(day: string, key: string): string | undefined {
  switch (key) {
    case 'ArrowLeft': return addDays(day, -1);
    case 'ArrowRight': return addDays(day, 1);
    case 'ArrowUp': return addDays(day, -7);
    case 'ArrowDown': return addDays(day, 7);
    case 'Home': return addDays(day, -weekdayOf(day));
    case 'End': return addDays(day, 6 - weekdayOf(day));
    case 'PageUp': return inMonth(day, -1);
    case 'PageDown': return inMonth(day, 1);
  }
}

export const QUICK = [7, 14, 30, 90, 180, 365];
export function quickRanges(today: string): [string, Range][] {
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const before = String(Number(year) - 1);
  return [
    ['Today', { from: today, to: today }],
    ['Yesterday', { from: addDays(today, -1), to: addDays(today, -1) }],
    ...QUICK.map((days): [string, Range] => [`Last ${days} days`, { from: addDays(today, 1 - days), to: today }]),
    ['This month', { from: `${month}-01`, to: today }],
    ['Last month', monthOf(addMonths(month, -1))],
    ['This year', { from: `${year}-01-01`, to: today }],
    ['Last year', { from: `${before}-01-01`, to: `${before}-12-31` }],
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

/** Last 30 days, or 3 Dec to 17 Dec. Without `quick` always the dates. */
export function rangeText(range: Range, today: string, quick = true): string {
  const known = quick ? quickRanges(today).find(([, { from, to }]) => from === range.from && to === range.to) : undefined;
  if (known) return known[0];
  const year = range.from.slice(0, 4) === today.slice(0, 4) && range.to.slice(0, 4) === today.slice(0, 4) ? undefined : '2-digit';
  const [from, to] = [range.from, range.to].map((day) => show(day, { day: 'numeric', month: 'short', year }));
  return from === to ? from : `${from} to ${to}`;
}

/** The same number of days before it. */
export const rangeBefore = (range: Range): Range => ({ from: addDays(range.from, -daysIn(range)), to: addDays(range.from, -1) });
/** All months between two days, the newest first. */
export function monthsBetween(from: string, to: string): string[] {
  const months = [to.slice(0, 7)];
  while (months.at(-1)! > from.slice(0, 7)) months.push(addMonths(months.at(-1)!, -1));
  return months;
}
