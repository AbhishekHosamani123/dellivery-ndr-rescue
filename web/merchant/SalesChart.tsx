/** The line chart for one figure per day. */

import { istDate } from '../../src/dates';
import { LineChart } from './LineChart';

export interface Point { date: string; value: number; before?: number }

export const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function SalesChart({ points, name, format, short, percent }: { points: Point[]; name: string; format: (value: number) => string; short: (value: number) => string; percent?: boolean }) {
  const today = istDate(Date.now());
  return <LineChart points={points.map(({ date, value, before }) => ({ label: dayName(date), value, before, soFar: date === today }))} name={name} format={format} short={short} percent={percent} />;
}
