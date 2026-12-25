/** How long the stock lasts, what it is worth, and one next step for each product. */

import { useState } from 'react';
import { BANDS, type Band, type StockRow } from '../../src/restock';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Hero } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { OrderList } from './OrderList';
import { KIND } from './Overview';
import { dayName } from './SalesChart';
import { Do, Icon, Loading, rupees, shortRupees, Thumb } from './ui';

interface Data { samples: boolean; rows: StockRow[]; totals: { pieces: number; cost: number; price: number; soon: number; out: number; slow: number; stuck: number } }

/** "1.6 a day", or "1 in 4 days" for products that sell slowly. */
export const pace = (perDay: number) => (!perDay ? 'None' : perDay > 2 / 3 ? `${perDay.toFixed(1)} a day` : `1 in ${Math.round(1 / perDay)} days`);
const TONE: Record<Band, string> = { out: 'bad', week: 'bad', two: 'warn', month: '', quarter: '', long: 'much' };
const WORD: Record<Band, string> = { out: '', week: 'Very low', two: 'Low', month: 'Good', quarter: 'Good', long: 'Too much' };

/** The days a product lasts, as a bar and a word. A full bar is 120 days or more. */
export function Lasts({ row: { stock, days, band } }: { row: StockRow }) {
  return (
    <span className={`st-lasts ${TONE[band]}`}><b>{!stock ? 'Sold out' : days === null ? 'Over a year' : `${days} ${days === 1 ? 'day' : 'days'}`}</b><small>{stock > 0 && WORD[band]}</small><i><i style={{ width: `${Math.min(1, (days ?? 120) / 120) * 100}%` }} /></i></span>
  );
}

function NextStep({ row, onOrder, reload }: { row: StockRow; onOrder: () => void; reload: () => void }) {
  const me = useMe();
  const { id, name, price, hidden, advice } = row;
  if (hidden) return <span className="muted">Not on sale</span>;
  if (advice.do === 'order') return <div className="st-next"><span>Order {advice.pieces}<small>by {dayName(advice.by)}</small></span>{me.can('POST', '/stock/orders') && <button className="small strong" onClick={(event) => { event.stopPropagation(); onOrder(); }}>Order</button>}</div>;
  if (advice.do === 'wait') return <span>{advice.pieces} on the way<small>expected {dayName(advice.due)}</small></span>;
  if (advice.do === 'cheaper') return <div className="st-next"><span>Try {rupees(advice.price)}<small>10% less than now</small></span>{me.can('PUT', `/products/${id}`) && <Do className="small" action={async () => { await api(`ops/products/${id}`, 'PUT', { price: advice.price }); reload(); }} done={`${name} now costs ${rupees(advice.price)} instead of ${rupees(price)}.`}>Make it cheaper</Do>}</div>;
  return <span className="muted">{advice.do === 'stop' ? 'Do not order more' : 'Fine'}</span>;
}

export function StockOverview() {
  const [band, setBand] = useState<Band | ''>('');
  const [q, setQ] = useState('');
  const [ordering, setOrdering] = useState<StockRow | null>(null);
  const costs = useMe().can('GET', '/money'); // The order team gets the stock without what it costs.
  const { data, error, reload } = useLive<Data>('ops/stock');
  if (!data) return <Loading error={error} />;
  const { totals } = data;
  const onSale = data.rows.filter(({ hidden }) => !hidden);
  const bands = (Object.keys(BANDS) as Band[]).map((id) => { const rows = onSale.filter((row) => row.band === id); return { id, count: rows.length, size: rows.reduce((sum, { stock, cost }) => sum + stock * (costs ? cost : 1), 0) }; });
  const most = Math.max(1, ...bands.map(({ count }) => count));
  /** What runs out first is on top. */
  const order = ({ hidden, stock, days }: StockRow) => (hidden ? 2000 : stock ? days ?? 1000 : -1);
  const rows = data.rows.filter((row) => (!band || (!row.hidden && row.band === band)) && row.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => order(a) - order(b));
  const { label, about } = pageFor('stock');
  return (
    <>
      <Hero icon="box" title={label} about={about} tiles={[
        ...(costs ? [{ label: 'What you paid for it', value: rupees(totals.cost), note: `${totals.pieces.toLocaleString('en-IN')} pieces in stock` }] : [{ label: 'In stock', value: `${totals.pieces.toLocaleString('en-IN')} pieces` }]),
        { label: 'Worth at your prices', value: rupees(totals.price), note: 'If everything sells without a discount' },
        { label: 'Run out within 14 days', value: totals.soon, note: totals.out ? `And ${totals.out} sold out already` : 'Nothing is sold out', tone: totals.soon + totals.out ? 'warn' : 'good', href: '#/stock/plan' },
        ...(costs ? [{ label: 'Stuck in slow products', value: rupees(totals.stuck), note: `${totals.slow} products, ${Math.round((totals.stuck / (totals.cost || 1)) * 100)}% of your stock money`, tone: totals.stuck > totals.cost / 3 ? 'warn' as const : 'calm' as const }] : [{ label: 'Slow products', value: totals.slow }]),
      ]}><a className="main" href="#/stock/plan">Plan your next order</a></Hero>
      <section className="panel">
        <header><h2>How many days your products last</h2>{band ? <button className="small" onClick={() => setBand('')}><Icon name="close" />Show all products</button> : <span className="muted">Press a bar to see its products.</span>}</header>
        <div className="st-bands">
          {bands.map(({ id, count, size }) => (
            <button key={id} className={TONE[id]} aria-pressed={band === id} disabled={!count} onClick={() => setBand(band === id ? '' : id)}>
              <b>{count}</b><i style={{ height: `${(count / most) * 110}px` }} /><span>{BANDS[id]}</span><small>{!size ? '–' : costs ? shortRupees(size) : `${size} pieces`}</small>
            </button>
          ))}
        </div>
        <p className="muted">{costs && 'Below each bar: what you paid for these products. '}Slow products are those that nobody bought for 30 days, or that last more than 120 days.</p>
      </section>
      <DataTable name="stock" rows={rows} id={(row) => row.id} empty="No product fits. Choose another bar, or search for less."
        tools={<>
          <label className="search"><Icon name="search" /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search a product" aria-label="Search products" /></label>
          <button className="small" onClick={() => saveCsv('stock', [['Product', 'In stock', 'Sold in 7 days', 'Sold in 30 days', 'Pieces a day', 'Days it lasts', 'Order', 'Order by', ...(costs ? ['What you paid'] : [])], ...rows.map((row) => [row.name, row.stock, row.sold7, row.sold30, row.perDay.toFixed(2), row.days ?? 'more than 365', row.pieces, row.pieces ? row.by! : '', ...(costs ? [row.stock * row.cost] : [])])])}><Icon name="download" />Download</button>
        </>}
        columns={[
          { key: 'name', label: 'Product', value: (row) => row.name, cell: (row) => <div className="cell"><Thumb id={row.id} /><div><a href={`#/stock/plan/${row.id}`}>{row.name}</a><small>{KIND[row.kind]}</small></div></div> },
          { key: 'stock', label: 'In stock', right: true, value: (row) => row.stock, cell: (row) => row.stock },
          { key: 'sold7', label: 'Sold in 7 days', right: true, value: (row) => row.sold7, cell: (row) => row.sold7 },
          { key: 'sold30', label: 'In 30 days', right: true, value: (row) => row.sold30, cell: (row) => row.sold30 },
          { key: 'pace', label: 'Sells', right: true, value: (row) => row.perDay, cell: (row) => pace(row.perDay) },
          { key: 'days', label: 'Lasts', value: (row) => (row.stock ? row.days ?? 9999 : -1), cell: (row) => <Lasts row={row} /> },
          ...(costs ? [{ key: 'worth', label: 'You paid', right: true, value: (row: StockRow) => row.stock * row.cost, cell: (row: StockRow) => rupees(row.stock * row.cost) }] : []),
          { key: 'next', label: 'Next step', cell: (row) => <NextStep row={row} reload={reload} onOrder={() => setOrdering(row)} /> },
        ]} />
      <p className="samples">“Sells” and “Lasts” are estimates from the last 8 weeks. {data.samples && 'Made-up sample orders are included. They do not change your stock.'}</p>
      {ordering && <OrderList rows={[ordering]} onClose={() => setOrdering(null)} onDone={() => { setOrdering(null); reload(); }} />}
    </>
  );
}
