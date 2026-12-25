/** The line chart for one figure per day. */

import { istDate } from '../../src/dates';
import { LineChart } from './LineChart';
import type { Step } from './steps';

export interface Point { date: string; value: number; before?: number }

export const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

const monthName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export function SalesChart({ points, step = 'day', name, format, short, percent }: { points: Point[]; step?: Step; name: string; format: (value: number) => string; short: (value: number) => string; percent?: boolean }) {
  const today = istDate(Date.now());
  return <LineChart points={points.map(({ date, value, before }) => ({ label: step === 'month' ? monthName(date) : dayName(date), value, before, soFar: step === 'month' ? date.slice(0, 7) === today.slice(0, 7) : date === today }))} step={step} name={name} format={format} short={short} percent={percent} />;
}
