/** Puts the days of a chart into weeks or months. */

export type Step = 'day' | 'week' | 'month';
/** More than three months are easier to read by week, and more than a year by month. Weeks are counted back from the last day. A first week or month that is not whole is left out, because it would look like a fall. */
export function inSteps<Row extends { date: string }>(rows: Row[]): { step: Step; rows: Row[] } {
  const step: Step = rows.length <= 92 ? 'day' : rows.length <= 400 ? 'week' : 'month';
  if (step === 'day') return { step, rows };
  const groups = new Map<string | number, Row>();
  rows.forEach((row, index) => {
    const key = step === 'month' ? row.date.slice(0, 7) : Math.floor((rows.length - 1 - index) / 7);
    const sum = groups.get(key);
    if (!sum) groups.set(key, { ...row });
    else for (const [name, value] of Object.entries(row)) if (typeof value === 'number') (sum as Record<string, unknown>)[name] = ((sum as Record<string, unknown>)[name] as number) + value;
  });
  const whole = step === 'month' ? rows[0].date.endsWith('-01') : rows.length % 7 === 0;
  return { step, rows: [...groups.values()].slice(whole ? 0 : 1) };
}
