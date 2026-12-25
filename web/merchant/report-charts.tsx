/** Charts for the owner report and the score. Their sizes are in percent, so they fit a phone and a sheet of paper. */

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { dayWord, share, sum } from '../../src/figures';
import { show, type Chart } from '../../src/insight-report';
import { Bars } from './kit';
import { smooth } from './ui';
import './report-charts.css';

const compact = (value: number) => (value >= 100_000 ? `₹${+(value / 100_000).toFixed(1)}L` : value >= 10_000 ? `₹${Math.round(value / 1000)}k` : value >= 1000 ? `₹${+(value / 1000).toFixed(1)}k` : `₹${Math.round(value)}`);

/** A round number that no value goes above. */
function ceiling(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value || 1));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((step) => step * size).find((top) => top >= value)!;
}

export interface DayPoint { date: string; value: number; before?: number; note?: string | null }

/** One value for each day as a line. Until someone points at a day, it shows the day `rest`. Without a zero at the bottom, there is no colour under the line. */
export function DayLine({ points, name, format, axis = compact, top = ceiling(Math.max(1, ...points.flatMap(({ value, before = 0 }) => [value, before]))), bottom = 0, rest, restLabel, beforeName }: {
  points: DayPoint[]; name: string; format: (value: number) => string; axis?: (value: number) => string; top?: number; bottom?: number; rest: number; restLabel: string; beforeName?: string;
}) {
  const [over, setOver] = useState<number | null>(null);
  const last = points.length - 1;
  const chosen = Math.min(over ?? rest, last);
  const at = points[chosen];
  const x = (index: number) => (last ? (index / last) * 100 : 50);
  const y = (value: number) => ((top - value) / (top - bottom)) * 100;
  const line = (read: (point: DayPoint) => number) => smooth(points.map((point, index) => [x(index) * 10, y(read(point)) * 3]));
  const now = line(({ value }) => value);
  const every = Math.ceil(points.length / 7);

  function follow(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setOver(Math.max(0, Math.min(last, Math.round(((event.clientX - left) / width) * last))));
  }
  function press(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setOver(Math.max(0, Math.min(last, chosen + move)));
  }
  return (
    <div className="rc-line">
      <div className="rc-read">
        <p aria-live="polite"><small>{over === null ? restLabel : dayWord(at.date, { weekday: 'long', day: 'numeric', month: 'long' })}</small><b>{format(at.value)}</b>{over !== null && beforeName && <span>{format(at.before ?? 0)} on that day before</span>}{over !== null && at.note && <span>{at.note}</span>}</p>
        {beforeName && <div className="legend"><span><i />{name}</span><span><i className="before" />{beforeName}</span></div>}
      </div>
      <div className="rc-frame">
        {[1, 0.5, 0].map((part) => <span key={part} className="rc-grid" style={{ top: `${(1 - part) * 100}%` }}><small>{axis(bottom + (top - bottom) * part)}</small></span>)}
        <div className="rc-plot" tabIndex={0} role="group" aria-label={`${name} for each day. Use the left and right arrow keys.`} onPointerMove={follow} onPointerLeave={() => setOver(null)} onKeyDown={press} onBlur={() => setOver(null)}>
          <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
            {!bottom && <path className="rc-fill" d={`${now}L${x(last) * 10} 300L${x(0) * 10} 300Z`} />}
            {beforeName && <path className="rc-before" d={line(({ before = 0 }) => before)} />}
            <path className="rc-now" d={now} />
          </svg>
          <i className="rc-cross" style={{ left: `${x(chosen)}%` }} />
          <i className="rc-spot" style={{ left: `${x(chosen)}%`, top: `${y(at.value)}%` }} />
        </div>
        <ol className="rc-dates" aria-hidden="true">{points.map(({ date }, index) => (last - index) % every === 0 && <li key={date} style={{ left: `${x(index)}%` }}>{dayWord(date, { day: 'numeric', month: 'short' })}</li>)}</ol>
      </div>
    </div>
  );
}

type Rows = Exclude<Chart, { kind: 'days' }>;

/** Columns with their value on top. An estimate is lighter, and a thin line shows its low and high value. */
function Columns({ rows, unit }: Rows) {
  const top = Math.max(1, ...rows.flatMap(({ value, high = 0 }) => [value, high]));
  const part = (value: number) => `${(value / top) * 100}%`;
  return (
    <>
      <ol className={`rc-columns ${rows.length > 8 ? 'many' : ''}`}>
        {rows.map(({ label, value, low, high }) => (
          <li key={label} className={low === undefined ? '' : 'guess'} aria-label={`${label}: ${show(value, unit)}${low === undefined ? '' : `, as an estimate between ${show(low, unit)} and ${show(high!, unit)}`}`}>
            <span><i style={{ height: part(value) }} />{low !== undefined && <em style={{ bottom: part(low), height: part(high! - low) }} />}<b style={{ bottom: part(high ?? value) }}>{compact(value)}</b></span>
            <small>{label}</small>
          </li>
        ))}
      </ol>
      {rows.some(({ low }) => low !== undefined) && <p className="legend rc-key"><span><i className="past" />Past weeks, by their first day</span><span><i className="guess" />Estimate. The thin line goes from the low to the high value</span></p>}
    </>
  );
}

const TONES: Record<string, string> = { 'Product costs': 'rc-cost', Discounts: 'rc-discount', 'Returned parcels': 'rc-returned', 'First orders': 'rc-cost' };

/** One bar that is split into its parts. Every part is named below, with its amount. */
function Split({ rows, unit }: Rows) {
  const total = sum(rows.map(({ value }) => value));
  return (
    <div className="rc-split">
      <div aria-hidden="true">{rows.map(({ label, value }) => <i key={label} className={TONES[label]} style={{ flexGrow: value }}>{share(value, total) >= 9 && `${Math.round(share(value, total))}%`}</i>)}</div>
      <ul>{rows.map(({ label, value }) => <li key={label}><i className={TONES[label]} /><span>{label}</span><b>{show(value, unit)}</b><small>{share(value, total) < 1 ? 'less than ₹1' : show(share(value, total), 'rupees')} of every ₹100</small></li>)}</ul>
    </div>
  );
}

export function ReportChart({ chart, days }: { chart: Chart; days: number }) {
  const best = chart.kind === 'days' ? chart.points.reduce((most, { value }, index) => (value > chart.points[most].value ? index : most), 0) : 0;
  return (
    <figure className="rc">
      <figcaption>{chart.title}</figcaption>
      {chart.kind === 'days'
        ? <DayLine points={chart.points} name={`These ${days} days`} beforeName={`The ${days} days before`} format={(value) => show(value, 'rupees')} rest={best} restLabel={`Best day: ${dayWord(chart.points[best].date, { weekday: 'long', day: 'numeric', month: 'long' })}`} />
        : chart.kind === 'columns' ? <Columns {...chart} /> : chart.kind === 'split' ? <Split {...chart} />
        : <Bars rows={chart.rows.map(({ label, value }) => ({ id: label, label, value }))} format={(value) => show(value, chart.unit)} />}
    </figure>
  );
}
