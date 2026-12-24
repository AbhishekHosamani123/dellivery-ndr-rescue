/** Sales per day or week, with the time before as a dashed line. */

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { rupees, shortRupees } from './ui';

export interface Day { date: string; sales: number; orders: number; before: number }

const HEIGHT = 380;
const EDGE = { top: 14, right: 14, bottom: 30, left: 54 };
const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** Full weeks that end today. Days left over at the start are dropped, so every point covers seven days. */
function toWeeks(days: Day[]): Day[] {
  const weeks: Day[] = [];
  for (let end = days.length; end >= 7; end -= 7) {
    const week = days.slice(end - 7, end);
    const sum = (key: 'sales' | 'orders' | 'before') => week.reduce((total, day) => total + day[key], 0);
    weeks.unshift({ date: week[0].date, sales: sum('sales'), orders: sum('orders'), before: sum('before') });
  }
  return weeks;
}

function roundTop(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value || 1));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 6, 8, 10].map((step) => step * size).find((top) => top >= value)!;
}

export function SalesChart({ days, weekly }: { days: Day[]; weekly: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    const resized = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    resized.observe(box.current!);
    return () => resized.disconnect();
  }, []);
  const points = weekly ? toWeeks(days) : days;
  const top = roundTop(Math.max(1000, ...points.flatMap((point) => [point.sales, point.before])));
  const inner = width - EDGE.left - EDGE.right;
  const x = (index: number) => EDGE.left + (points.length > 1 ? (index / (points.length - 1)) * inner : inner / 2);
  const y = (value: number) => EDGE.top + (1 - value / top) * (HEIGHT - EDGE.top - EDGE.bottom);
  const line = (key: 'sales' | 'before') => points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(point[key]).toFixed(1)}`).join('');
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 90))));
  const at = over === null ? null : points[Math.min(over, points.length - 1)];
  const label = (point: Day) => (weekly ? `Week from ${dayName(point.date)}` : dayName(point.date));

  function follow(event: PointerEvent<HTMLDivElement>) {
    const place = event.clientX - event.currentTarget.getBoundingClientRect().left - EDGE.left;
    setOver(Math.max(0, Math.min(points.length - 1, Math.round((place / inner) * (points.length - 1)))));
  }

  return (
    <>
      <div className="legend"><span><i className="now" />This period</span><span><i className="before" />Period before</span></div>
      <div className="chart" ref={box} onPointerMove={follow} onPointerLeave={() => setOver(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={`Sales ${weekly ? 'per week' : 'per day'}. The table below has every figure.`}>
          <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0a6fd1" stopOpacity="0.18" /><stop offset="1" stopColor="#0a6fd1" stopOpacity="0" /></linearGradient></defs>
          {[0, 0.25, 0.5, 0.75, 1].map((part) => (
            <g key={part}><line x1={EDGE.left} x2={width - EDGE.right} y1={y(top * part)} y2={y(top * part)} className="grid-line" />
              <text x={EDGE.left - 10} y={y(top * part) + 4} textAnchor="end">{shortRupees(top * part)}</text></g>
          ))}
          {points.map((point, index) => (points.length - 1 - index) % every === 0 && (
            <text key={point.date} x={x(index)} y={HEIGHT - 8} textAnchor={index === points.length - 1 ? 'end' : 'middle'}>{dayName(point.date)}</text>
          ))}
          <g key={`${points.length}${weekly}`} className="drawn">
            <path d={`${line('sales')}L${x(points.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill="url(#fade)" />
            <path d={line('before')} className="before-line" />
            <path d={line('sales')} className="now-line" />
          </g>
          {at && <g><line x1={x(over!)} x2={x(over!)} y1={EDGE.top} y2={y(0)} className="cross" /><circle cx={x(over!)} cy={y(at.sales)} r="5" className="spot" /></g>}
        </svg>
        {at && (
          <div className="tip" style={{ left: Math.min(Math.max(x(over!), 90), width - 90) }}>
            <small>{label(at)}</small><b>{rupees(at.sales)}</b><span>{at.orders} orders</span><span>Before: {rupees(at.before)}</span>
          </div>
        )}
      </div>
      <details className="as-table">
        <summary>Show as table</summary>
        <div><table><thead><tr><th>{weekly ? 'Week' : 'Day'}</th><th>Orders</th><th>Sales</th><th>Period before</th></tr></thead>
          <tbody>{[...points].reverse().map((point) => <tr key={point.date}><td>{label(point)}</td><td>{point.orders}</td><td>{rupees(point.sales)}</td><td>{rupees(point.before)}</td></tr>)}</tbody></table></div>
      </details>
    </>
  );
}
