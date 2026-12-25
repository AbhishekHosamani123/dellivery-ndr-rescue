/** One figure per day as a soft area, with the time before as a dashed line. Works with the mouse, a finger and the arrow keys. */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { smooth } from './ui';

export interface Point { date: string; value: number; before?: number }

const HEIGHT = 300;
const EDGE = { top: 16, right: 16, bottom: 34, left: 58 };
export const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function roundTop(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value || 1));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 6, 8, 10].map((step) => step * size).find((top) => top >= value)!;
}

export function SalesChart({ points, name, format, short }: { points: Point[]; name: string; format: (value: number) => string; short: (value: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    const resized = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    resized.observe(box.current!);
    return () => resized.disconnect();
  }, []);
  const last = points.length - 1;
  const chosen = Math.min(over ?? last, last);
  const at = points[chosen];
  const hasBefore = points.some(({ before }) => before !== undefined);
  const values = points.flatMap(({ value, before = 0 }) => [value, before]);
  const top = roundTop(Math.max(4, ...values));
  const low = Math.min(0, ...values);
  const floor = low < 0 ? -roundTop(-low) : 0;
  const inner = width - EDGE.left - EDGE.right;
  const x = (index: number) => EDGE.left + (last ? (index / last) * inner : inner / 2);
  const y = (value: number) => EDGE.top + (1 - (value - floor) / (top - floor)) * (HEIGHT - EDGE.top - EDGE.bottom);
  const line = (read: (point: Point) => number) => smooth(points.map((point, index) => [x(index), y(read(point))]));
  const now = line(({ value }) => value);
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 100))));
  const change = at.before ? Math.round(((at.value - at.before) / at.before) * 100) : null;

  function follow(event: PointerEvent<HTMLDivElement>) {
    const place = event.clientX - event.currentTarget.getBoundingClientRect().left - EDGE.left;
    setOver(Math.max(0, Math.min(last, Math.round((place / inner) * last))));
  }
  function press(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setOver(Math.max(0, Math.min(last, chosen + move)));
  }

  return (
    <>
      <div className="chart-head">
        <div aria-live="polite"><small>{dayName(at.date)}{over === null && ', today so far'}</small><p><b>{format(at.value)}</b> {change !== null && over !== null && <span className={`chip ${change >= 0 ? 'up' : 'down'}`}>{change >= 0 ? '▲ +' : '▼ '}{change}%</span>}</p></div>
        <div className="legend"><span><i className="now" />{name}</span>{hasBefore && <span><i className="before" />Period before{over !== null && at.before !== undefined && `: ${format(at.before)}`}</span>}</div>
      </div>
      <div className="chart" ref={box} tabIndex={0} role="group" aria-label={`${name} per day. Use the left and right arrow keys.`} onPointerMove={follow} onPointerLeave={() => setOver(null)} onKeyDown={press} onBlur={() => setOver(null)}>
        <svg width={width} height={HEIGHT} aria-hidden="true">
          <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4b3f9e" stopOpacity="0.3" /><stop offset="1" stopColor="#4b3f9e" stopOpacity="0.02" /></linearGradient></defs>
          {[0, 1 / 3, 2 / 3, 1].map((part) => { const value = floor + (top - floor) * part; return (
            <g key={part}><line x1={EDGE.left} x2={width - EDGE.right} y1={y(value)} y2={y(value)} className="grid-line" /><text x={EDGE.left - 10} y={y(value) + 4} textAnchor="end">{short(value)}</text></g>
          ); })}
          {points.map(({ date }, index) => (last - index) % every === 0 && index !== chosen && Math.abs(x(index) - x(chosen)) > 60 && <text key={date} x={x(index)} y={HEIGHT - 10} textAnchor="middle">{dayName(date)}</text>)}
          <g key={`${name}${points.length}`} className="drawn">
            <path d={`${now}L${x(last)} ${y(floor)}L${x(0)} ${y(floor)}Z`} fill="url(#fade)" />
            {hasBefore && <path d={line(({ before = 0 }) => before)} className="before-line" />}
            <path d={now} className="now-line" />
          </g>
          <g className="cursor" style={{ transform: `translateX(${x(chosen)}px)` }}>
            <line y1={EDGE.top} y2={y(floor)} className="cross" /><circle cy={y(at.value)} r="9" className="halo" /><circle cy={y(at.value)} r="5" className="spot" />
          </g>
        </svg>
        <span className="day-tag" style={{ left: Math.min(Math.max(x(chosen), 40), width - 32) }}>{dayName(at.date)}</span>
      </div>
      <p className="muted">Move along the chart, or use the arrow keys, to read each day.</p>
    </>
  );
}
