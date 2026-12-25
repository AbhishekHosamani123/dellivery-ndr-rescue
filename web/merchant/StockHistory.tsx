/** Which products ran out, on which days, and what that cost. */

import { useState, type CSSProperties } from 'react';
import { istDate } from '../../src/dates';
import { addDays } from '../../src/restock';
import type { HistoryRow, Move, Why } from '../../src/stocklog';
import { useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Note } from './kit';
import { pageFor } from './nav';
import { dayName } from './SalesChart';
import { useScan } from './scan';
import { DAYS, Icon, Kpi, Loading, PageTitle, rupees, Tabs, Thumb, when } from './ui';

interface Data { samples: boolean; today: string; /** The day we began to write down every change. */ since: string; rows: HistoryRow[]; log: (Move & { name: string })[] }

const LEVEL: Record<string, string> = { o: 'sold out', l: 'few left', i: 'in stock' };
const WHY: Record<Why, string> = { order: 'Sold', back: 'Came back', merchant: 'You changed it', arrived: 'New stock arrived' };
/** So many products are shown at first. Those that ran out are on top. */
const FIRST = 12;
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** One box for each day. Pointing at a box tells what was there and what was sold. */
function Strip({ row, today, since }: { row: HistoryRow; today: string; since: string }) {
  const { over, scan } = useScan(row.levels.length);
  const date = (index: number) => addDays(today, index - row.levels.length + 1);
  const result = row.out ? <><b className="low">{days(row.out)} sold out</b><small>About {Math.round(row.lostPieces * 10) / 10} pieces, {rupees(row.lost)}</small></> : !row.stock ? <><b className="low">Sold out today</b><small>{days(row.low)} with few left</small></> : row.low ? <><b>{days(row.low)} with few left</b><small>Never sold out</small></> : <span className="muted">Always in stock</span>;
  return (
    <li>
      <div className="cell"><Thumb id={row.id} /><div><a href={`#/stock/plan/${row.id}`}>{row.name}</a><small>{row.stock ? `${row.stock} in stock` : 'Sold out now'}{row.hidden && ', not on sale'}</small></div></div>
      <div className="st-strip" role="group" aria-label={`${row.name}, day by day. Use the left and right arrow keys.`} style={{ '--gap': row.levels.length > 40 ? '1px' : '3px' } as CSSProperties} {...scan}>
        {[...row.levels].map((level, index) => <i key={index} className={`${level} ${date(index) < since ? 'guess' : ''} ${index === over ? 'here' : ''}`} />)}
      </div>
      <p aria-live="polite">{over === null ? result : <><b>{dayName(date(over))}: {LEVEL[row.levels[over]]}</b><small>{row.left[over]} left, {row.sold[over]} sold{date(over) < since && ' (estimate)'}</small></>}</p>
    </li>
  );
}

export function StockHistory() {
  const [span, setSpan] = useState('30');
  const [show, setShow] = useState('all');
  const [whole, setWhole] = useState(false);
  const { data, error } = useLive<Data>(`ops/stock/history?days=${span}`);
  if (!data) return <Loading error={error} />;
  const { rows, log, today, since } = data;
  const [out, low] = [rows.filter((row) => row.out), rows.filter((row) => row.low && !row.out)];
  const shown = (show === 'out' ? out : show === 'low' ? low : rows).toSorted((a, b) => b.lost - a.lost || b.out - a.out || Number(!b.stock) - Number(!a.stock) || b.low - a.low);
  const worst = shown[0];
  const { label, about } = pageFor('stock/history');
  const longest = Math.max(...rows.map(({ levels }) => levels.length));
  return (
    <>
      <PageTitle title={label} about={about}><Tabs label="Time" options={DAYS} chosen={span} onChoose={setSpan} /></PageTitle>
      <div className="kpis">
        <Kpi label="Sales lost while sold out">{rupees(rows.reduce((sum, row) => sum + row.lost, 0))}<small className="st-under">An estimate, from the usual pace</small></Kpi>
        <Kpi label="Products that sold out">{out.length}<small className="st-under">of {rows.length}</small></Kpi>
        <Kpi label="Days sold out">{out.reduce((sum, row) => sum + row.out, 0)}<small className="st-under">All products together</small></Kpi>
        <Kpi label="Products with few left">{low.length}<small className="st-under">5 pieces or fewer, but not sold out</small></Kpi>
      </div>
      {addDays(today, 1 - Number(span)) < since && <div className="st-note"><Note tone="warn" icon="clock" title={`Before ${dayName(since)} this is an estimate`}>We began to write down every change on {dayName(since)}. For the days before, we worked the stock back from your sales. New stock that came in that time is not known, so there may have been fewer pieces than shown here.</Note></div>}
      <section className="panel st-history">
        <header><h2>Day by day</h2><Tabs label="Products" options={[['all', 'All', rows.length], ['out', 'Sold out', out.length], ['low', 'Few left', low.length]]} chosen={show} onChoose={setShow} /></header>
        {worst?.lost > 0 && <p className="st-next-step"><Icon name="idea" /><span><b>{worst.name}</b> cost you most: {days(worst.out)} without stock, about {rupees(worst.lost)} of sales.</span><a className="small strong" href={`#/stock/plan/${worst.id}`}>Plan its next order</a></p>}
        <ul>
          <li className="st-dates" aria-hidden="true"><span /><div><span>{dayName(addDays(today, 1 - longest))}</span><span>{dayName(addDays(today, -Math.floor(longest / 2)))}</span><span>Today</span></div><span /></li>
          {shown.slice(0, whole ? undefined : FIRST).map((row) => <Strip key={row.id} row={row} today={today} since={since} />)}
        </ul>
        {shown.length > FIRST && !whole && <button className="plain st-more" onClick={() => setWhole(true)}>Show all {shown.length} products</button>}
        {!shown.length && <p className="empty">{show === 'out' ? 'Nothing was sold out in this time. Well planned.' : 'No product had few pieces left.'}</p>}
        <p className="st-legend"><span><i className="i" />In stock</span><span><i className="l" />5 pieces or fewer</span><span><i className="o" />Sold out all day</span><span><i className="i guess" />Paler: estimate</span></p>
      </section>
      <DataTable name="stock-log" rows={log} id={(move) => String(move.id)} empty="No changes yet. Every sale, return and change of stock will be listed here."
        tools={<><h2>Every change of your stock</h2><button className="small" onClick={() => saveCsv(`stock-log-${span}-days`, [['Day', 'Product', 'Change', 'Left', 'Why'], ...log.map((move) => [istDate(move.at), move.name, move.change, move.stock, WHY[move.why]])])}><Icon name="download" />Download</button></>}
        columns={[
          { key: 'name', label: 'Product', value: (move) => move.name, cell: (move) => <div className="cell"><Thumb id={move.product} /><b>{move.name}</b></div> },
          { key: 'at', label: 'When', value: (move) => move.at, cell: (move) => when(move.at) },
          { key: 'why', label: 'Why', value: (move) => WHY[move.why], cell: (move) => WHY[move.why] },
          { key: 'change', label: 'Change', right: true, value: (move) => move.change, cell: (move) => <b>{move.change > 0 ? '+' : '−'}{Math.abs(move.change)}</b> },
          { key: 'stock', label: 'Left after it', right: true, value: (move) => move.stock, cell: (move) => move.stock },
        ]} />
      {data.samples && <p className="samples">Made-up sample orders are used for the days before {dayName(since)}. They never change your real stock.</p>}
    </>
  );
}
