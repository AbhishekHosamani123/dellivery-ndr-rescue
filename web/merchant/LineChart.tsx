/** A line over time that can be read step by step, with the mouse, a finger or the arrow keys. */

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { cut, smooth, ticks, type Dot } from './curve';
import { calm } from './motion';
import { Change, Digits } from './ui';
import './chart.css';

export interface ChartPoint { label: string; value: number; /** The same step of the time before. */ before?: number; /** This step is not over yet, so it is not compared. */ soFar?: boolean }

const EDGE = { top: 18, right: 18, bottom: 36, left: 58 };
const PARTS = 300;
const MORPH = 560;

/** A curve that flows into its new shape when `data` changes. With `floor` it is the space below the curve. */
function Curve({ dots, data, floor, className, fill }: { dots: Dot[]; data: string; floor?: number; className?: string; fill?: string }) {
  const path = useRef<SVGPathElement>(null);
  const heights = useRef<number[]>(null);
  const close = (line: string) => (floor === undefined ? line : `${line}V${floor}H${dots[0][0]}Z`);
  const final = close(smooth(dots));
  const goal = useRef({ dots, final, close });
  goal.current = { dots, final, close };
  useLayoutEffect(() => {
    const from = heights.current;
    heights.current = cut(dots, PARTS);
    if (!from || calm.matches) return;
    const start = performance.now();
    let frame = 0;
    const step = (time: number) => {
      const part = 1 - (1 - Math.min(1, Math.max(0, time - start) / MORPH)) ** 4;
      const { dots: now, final: end, close: shut } = goal.current;
      const [first, last] = [now[0][0], now.at(-1)![0]];
      heights.current = cut(now, PARTS).map((height, index) => from[index] + (height - from[index]) * part);
      path.current!.setAttribute('d', part < 1 ? shut(`M${heights.current.map((height, index) => `${(first + ((last - first) * index) / (PARTS - 1)).toFixed(1)} ${height.toFixed(1)}`).join('L')}`) : end);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [data]);
  return <path ref={path} d={final} className={className} fill={fill} />;
}

/**
 * `format` writes a figure in full, `short` for the axis. `step` is what one point stands for, like "day".
 * With `percent` a change is given in points. `good` says which way is good news.
 */
export function LineChart({ points, format, short = format, name = 'This time', height = 300, step = 'day', percent, good }: { points: ChartPoint[]; format: (value: number) => string; short?: (value: number) => string; name?: string; height?: number; step?: string; percent?: boolean; good?: 'up' | 'down' }) {
  const box = useRef<HTMLDivElement>(null);
  const shade = useId();
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<number | null>(null);
  const [glide, setGlide] = useState(MORPH);
  const data = JSON.stringify(points);
  const drawn = useRef('');
  useLayoutEffect(() => {
    if (!box.current) return;
    const measure = () => { setGlide(0); setWidth(box.current!.clientWidth); };
    const resized = new ResizeObserver(measure);
    measure();
    resized.observe(box.current);
    return () => resized.disconnect();
  }, [!points.length]);
  useLayoutEffect(() => { drawn.current = data; });
  if (!points.length) return <p className="empty">There are no figures for this time yet.</p>;

  const last = points.length - 1;
  const chosen = Math.min(over ?? last, last);
  const at = points[chosen];
  const compares = points.some(({ before }) => before !== undefined);
  const values = points.flatMap(({ value, before = 0 }) => [value, before]);
  const lines = ticks(Math.min(...values), Math.max(...values));
  const [floor, top] = [lines[0], lines.at(-1)!];
  const inner = Math.max(1, width - EDGE.left - EDGE.right);
  const x = (index: number) => EDGE.left + (last ? index / last : 0.5) * inner;
  const y = (value: number) => EDGE.top + (1 - (value - floor) / (top - floor)) * (height - EDGE.top - EDGE.bottom);
  const now = points.map(({ value }, index): Dot => [x(index), y(value)]);
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 92))));

  function choose(index: number | null) {
    const next = index === null ? last : Math.max(0, Math.min(last, index));
    setGlide(Math.min(260, 80 + Math.abs(x(next) - x(chosen)) * 0.6));
    setOver(index === null ? null : next);
  }
  function follow(event: PointerEvent<HTMLDivElement>) {
    const place = (event.clientX - event.currentTarget.getBoundingClientRect().left - EDGE.left) / inner;
    choose(Math.round(place * last));
  }
  function press(event: KeyboardEvent) {
    const next = { ArrowLeft: chosen - 1, ArrowDown: chosen - 1, ArrowRight: chosen + 1, ArrowUp: chosen + 1, PageUp: chosen - 7, PageDown: chosen + 7, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next);
  }

  const place = { height, '--x': `${x(chosen)}px`, '--y': `${y(at.value)}px`, '--glide': `${drawn.current === data ? glide : MORPH}ms` } as CSSProperties;
  return (
    <div className="line-chart">
      <div className="chart-head">
        <div><small>{at.label}{at.soFar && ', so far'}</small>
          <p><b><Digits text={format(at.value)} /></b>{!at.soFar && chosen > 0 && points[chosen - 1].value > 0 && <span className="against"><Change now={at.value} before={points[chosen - 1].value} points={percent} good={good} /> on the {step} before</span>}</p></div>
        <div className="legend"><span><i />{name}</span>{compares && <span><i className="before" />Time before{over !== null && at.before !== undefined && <b>{format(at.before)}</b>}</span>}</div>
      </div>
      <div className={`chart ${over === null ? '' : 'is-read'}`} ref={box} style={place} tabIndex={0} role="slider" aria-label={`${name}, ${step} by ${step}`} aria-valuemin={0} aria-valuemax={last} aria-valuenow={chosen} aria-valuetext={`${at.label}: ${format(at.value)}`}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); follow(event); }} onPointerMove={follow} onPointerLeave={({ pointerType }) => pointerType === 'mouse' && choose(null)} onKeyDown={press} onBlur={() => choose(null)}>
        {width > 0 && <>
          <svg className="chart-back" width={width} height={height} aria-hidden="true">
            {lines.map((value) => <g key={value} className="chart-line"><line x1={EDGE.left} x2={width - EDGE.right} y1={y(value)} y2={y(value)} className={`grid-line ${value ? '' : 'zero'}`} /><text x={EDGE.left - 10} y={y(value) + 4} textAnchor="end">{short(value)}</text></g>)}
            {points.map(({ label }, index) => (last - index) % every === 0 && <text key={label} x={x(index)} y={height - 11} textAnchor="middle" className={Math.abs(x(index) - x(chosen)) < 62 ? 'near' : ''}>{label}</text>)}
          </svg>
          <div className="chart-drawn">
            <svg width={width} height={height} aria-hidden="true">
              {compares && <Curve dots={points.map(({ before = 0 }, index): Dot => [x(index), y(before)])} data={data} className="before-line" />}
              <Curve dots={now} data={data} className="now-line rest" />
            </svg>
            <svg className="chart-lit" width={width} height={height} aria-hidden="true">
              <defs><linearGradient id={shade} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopOpacity="0.24" /><stop offset="1" stopOpacity="0" /></linearGradient></defs>
              <Curve dots={now} data={data} floor={y(0)} fill={`url(#${shade})`} />
              <Curve dots={now} data={data} className="now-line" />
            </svg>
          </div>
          <i className="chart-hair" /><i className="chart-dot" />
          <span className="chart-stamp" style={{ left: Math.min(Math.max(x(chosen), 34), width - 34) }}>{at.label}</span>
        </>}
      </div>
    </div>
  );
}
