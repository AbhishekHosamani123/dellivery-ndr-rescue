/** How the stock of a product goes down over the next 60 days: small for a table, and big with its order day. */

import { addDays, plan, type StockRow } from '../../src/restock';
import { dayName } from './SalesChart';
import { useScan } from './scan';

const DAYS = 60;
/** The drawing is 60 wide and 100 high, and stretches to its box. Everything with text sits on top of it. */
const points = (pieces: number[], top: number) => pieces.slice(0, DAYS + 1).map((count, day) => `${day} ${(100 - (count / top) * 100).toFixed(1)}`);
const line = (pieces: number[], top: number) => `M${points(pieces, top).join('L')}`;
const place = (day: number) => `${(day / DAYS) * 100}%`;
/** The days without any stock, as a line on the floor. */
const empty = (pieces: number[]) => pieces.slice(1, DAYS + 1).map((count, day) => (count || pieces[day] ? '' : `M${day} 100h1`)).join('');
const highest = (pieces: number[]) => Math.max(1, ...pieces.slice(0, DAYS + 1));
const daysTo = (today: string, date: string) => (Date.parse(date) - Date.parse(today)) / 86_400_000;

export function MiniRun({ row, week, today }: { row: StockRow; week: number[]; today: string }) {
  const { left } = plan(row, week, today, DAYS);
  const shape = line(left, highest(left));
  return (
    <span className="st-mini">
      <svg viewBox={`0 0 ${DAYS} 100`} preserveAspectRatio="none" aria-hidden="true"><path className="st-fill" d={`${shape}V100H0Z`} /><path className="st-line" d={shape} /><path className="st-gone" d={empty(left)} /></svg>
      {row.pieces > 0 && <i style={{ left: place(daysTo(today, row.by!)) }} title={`Last day to order: ${dayName(row.by!)}`} />}
    </span>
  );
}

export function RunDown({ row, week, today, cover }: { row: StockRow; week: number[]; today: string; cover: number }) {
  const { over, scan } = useScan(DAYS + 1);
  const { stock, days, early, late, by, lead, pieces, coming } = row;
  const { left } = plan(row, week, today, cover);
  const ordered = pieces ? plan({ ...row, coming: [...coming, { pieces, due: addDays(by!, lead) }] }, week, today, cover).left : null;
  const top = Math.max(highest(left), highest(ordered ?? [])) * 1.06;
  /** A straight way down to zero, for the early and the late guess. */
  const edge = (end: number) => points(left.map((_, day) => stock * Math.max(0, 1 - day / Math.max(1, end))), top);
  const fan = !coming.length && early !== null && stock ? `M${[...edge(early), ...edge(late ?? 365).reverse()].join('L')}Z` : '';
  const day = over ?? 0;
  const mark = (at: number, kind: string, text: string) => at <= DAYS && <span className={`st-mark ${kind}`} style={{ left: place(at) }}><em className={at > DAYS / 2 ? 'left' : ''}>{text}</em></span>;
  return (
    <div className="st-run">
      <p aria-live="polite"><b>{over ? dayName(addDays(today, day)) : 'Today'}</b> {over ? 'about ' : ''}{Math.round(left[day])} in stock{over && ordered && Math.round(ordered[day]) !== Math.round(left[day]) ? `, or ${Math.round(ordered[day])} with the order` : ''}</p>
      <div className="st-chart" role="group" aria-label="Stock over the next 60 days. Use the left and right arrow keys." {...scan}>
        <svg viewBox={`0 0 ${DAYS} 100`} preserveAspectRatio="none" aria-hidden="true">
          {fan && <path className="st-fan" d={fan} />}
          {ordered && <path className="st-ordered" d={line(ordered, top)} />}
          <path className="st-line" d={line(left, top)} />
          <path className="st-gone" d={empty(left)} />
        </svg>
        {pieces > 0 && mark(daysTo(today, by!), 'by', `Last day to order: ${by === today ? 'today' : dayName(by!)}`)}
        {days ? mark(days, 'out', `Sold out: ${dayName(addDays(today, days))}`) : null}
        {over !== null && <span className="st-mark here" style={{ left: place(day) }} />}
      </div>
      <div className="st-axis" aria-hidden="true">{[0, 20, 40, 60].map((step) => <span key={step}>{step ? dayName(addDays(today, step)) : 'Today'}</span>)}</div>
      <p className="legend"><span><i />What we expect</span>{fan && <span><i className="fan" />From an early to a late guess</span>}{ordered && <span><i className="before" />With the order</span>}</p>
    </div>
  );
}
