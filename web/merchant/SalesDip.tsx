/** Why sales went up or down: the steps that make the change, the days, and the products behind it. */

import { useState } from 'react';
import type { Cause, Mover, SalesChange, Step } from '../../src/dip';
import { useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Note, usePeriod } from './kit';
import { pageFor } from './nav';
import { dayName, SalesChart } from './SalesChart';
import { inSteps } from './steps';
import { Icon, Loading, PageTitle, rupees, shortRupees, Tabs, Thumb } from './ui';
import './money.css';
import { signed, Waterfall } from './Waterfall';

interface Data extends SalesChange { verdict: string; movers: Mover[]; daily: { date: string; sales: number; before: number }[]; onTheWay: number; viewsSince: string | null; samples: boolean }

const STEP: Record<Step, { name: string; about: (data: Data) => string }> = {
  orders: { name: 'Number of orders', about: ({ now, before }) => `${before.orders} before, ${now.orders} now` },
  size: { name: 'Size of an order', about: ({ now, before }) => `${rupees(before.gross / (before.orders || 1))} before, ${rupees(now.gross / (now.orders || 1))} now` },
  discounts: { name: 'Discounts', about: ({ now, before }) => `${rupees(before.discounts)} before, ${rupees(now.discounts)} now` },
  cancelled: { name: 'Cancelled orders', about: ({ now, before }) => `${rupees(before.cancelled)} before, ${rupees(now.cancelled)} now` },
  returned: { name: 'Returned orders', about: ({ now, before }) => `${rupees(before.returned)} before, ${rupees(now.returned)} now` },
};
const CAUSE: Record<Cause, (was: number, is: number) => string> = {
  out: (was, is) => (is > was ? `Sold out on ${is} ${is === 1 ? 'day' : 'days'}` : `Back in stock. It was sold out on ${was} ${was === 1 ? 'day' : 'days'} before`),
  price: (was, is) => `Price ${is > was ? 'up' : 'down'} from ${rupees(was)} to ${rupees(is)}`,
  returns: (was, is) => `${is} ${is === 1 ? 'piece' : 'pieces'} came back, ${was} before`,
  views: (was, is) => `Looked at ${is} times, ${was} before`,
};
/** What to do, by the first thing we found, when sales fell and when they rose. */
const NEXT: Record<Cause, [string, string]> = { out: ['Order more', 'stock/plan'], price: ['Check the price', 'products'], returns: ['See the returns', 'returns'], views: ['Put it in an offer', 'campaigns'] };

function found({ causes, chance, units: [was, is] }: Mover): string[] {
  if (causes.length) return causes.map((cause) => CAUSE[cause.id](cause.was, cause.is));
  if (chance) return [was === is ? 'As many pieces, at other prices' : `Only ${Math.abs(is - was)} ${Math.abs(is - was) === 1 ? 'piece' : 'pieces'} ${is > was ? 'more' : 'fewer'}. That can be chance`];
  return ['We see no reason in price, stock or returns'];
}
function nextStep({ id, causes, chance, change }: Mover): [string, string] | null {
  if (change > 0) return chance ? null : ['Keep it in stock', `stock/plan/${id}`];
  if (causes.length) return causes[0].id === 'out' ? ['Order more', `stock/plan/${id}`] : NEXT[causes[0].id];
  return chance ? null : ['Put it in an offer', 'campaigns'];
}

export function SalesDip({ argument: _argument }: { argument: string }) {
  const period = usePeriod();
  const { days } = period;
  const [way, setWay] = useState('all');
  const { data, error } = useLive<Data>(`ops/dip?${period.query}`);
  if (!data) return <Loading error={error} />;
  const { now, before, change, steps, usual, movers, onTheWay, viewsSince } = data;
  const [down, up] = [movers.filter((one) => one.change < 0), movers.filter((one) => one.change > 0)];
  const rows = way === 'down' ? down : way === 'up' ? up : movers;
  const difference = now.orders - before.orders;
  const normal = Math.abs(difference) <= usual;
  const { label, about } = pageFor('dip');
  const byStep = inSteps(data.daily);
  return (
    <>
      <PageTitle title={label} about={about}>{period.picker}</PageTitle>
      <section className={`panel mo-verdict ${change < 0 ? 'fell' : change > 0 ? 'rose' : ''}`}>
        <span aria-hidden="true">{change < 0 ? '▼' : change > 0 ? '▲' : '='}</span>
        <div><h2 aria-live="polite">{data.verdict}</h2>
          <p>{rupees(before.sales)} before, {rupees(now.sales)} now. The {days} days before are counted up to the same time of day.</p></div>
      </section>
      <div className="two wide">
        <section className="panel">
          <header><h2>Step by step</h2><span className="muted">The steps add up to the rupee</span></header>
          <Waterfall label="From the sales before to the sales now" rows={[
            { id: 'before', label: `${days} days before`, amount: before.sales, total: true }, ...steps.map(({ id, rupees: amount }) => ({ id, label: STEP[id].name, amount, note: STEP[id].about(data) })), { id: 'now', label: `${period.name}`, amount: now.sales, total: true },
          ]} />
        </section>
        <section className="panel mo-notes">
          <header><h2>Read it right</h2></header>
          <Note tone={normal ? 'calm' : 'warn'} icon="chart" title={normal ? 'The number of orders is normal' : 'This is more than the usual up and down'}>{difference ? `${Math.abs(difference)} orders ${difference > 0 ? 'more' : 'fewer'} than before. ` : 'As many orders as before. '}For a shop of your size, up to {usual} more or fewer can be chance.</Note>
          {onTheWay > 0 && <Note icon="truck" title={`${onTheWay} parcels are still on their way`}>Some of them may come back. Then the sales of these {days} days go down a little.</Note>}
          {viewsSince && <Note icon="clock" title="Product views cannot be compared yet">We count them since {dayName(viewsSince)}. Until then, this page looks at price, stock and returns.</Note>}
        </section>
      </div>
      <section className="panel"><header><h2>When it happened</h2></header><SalesChart name="Sales" step={byStep.step} points={byStep.rows.map(({ date, sales, before: old }) => ({ date, value: sales, before: old }))} format={rupees} short={(value) => shortRupees(Math.round(value))} /></section>
      <DataTable name="movers" rows={rows} id={(row) => row.id} empty="No product changed."
        tools={<><h2>Products behind it</h2><Tabs label="Direction" options={[['all', 'All', movers.length], ['down', 'Down', down.length], ['up', 'Up', up.length]]} chosen={way} onChoose={setWay} />
          <button className="small" onClick={() => saveCsv(`sales-change-${days}-days`, [['Product', 'Change', 'Sales now', 'Sales before', 'Pieces now', 'Pieces before', 'What we see'], ...rows.map((row) => [row.name, row.change, row.sales, row.salesBefore, row.units[1], row.units[0], found(row).join('. ')])])}><Icon name="download" />Download</button></>}
        columns={[
          { key: 'name', label: 'Product', value: (row) => row.name, cell: (row) => <div className="cell"><Thumb id={row.id} /><b>{row.name}</b></div> },
          { key: 'change', label: 'Change', right: true, value: (row) => row.change, cell: (row) => <b className={`mo-num ${row.change < 0 ? 'low' : 'mo-up'}`}>{row.change < 0 ? '▼' : '▲'} {signed(row.change)}</b> },
          { key: 'sales', label: 'Sales now', right: true, value: (row) => row.sales, cell: (row) => <span className="mo-num">{rupees(row.sales)}<small>{rupees(row.salesBefore)} before</small></span> },
          { key: 'units', label: 'Pieces', right: true, value: (row) => row.units[1], cell: (row) => <span className="mo-num">{row.units[1]}<small>{row.units[0]} before</small></span> },
          { key: 'why', label: 'What we see', cell: (row) => <ul className="mo-found">{found(row).map((text) => <li key={text} className={row.causes.length ? 'clear' : ''}>{text}</li>)}</ul> },
          { key: 'next', label: 'Next step', cell: (row) => { const next = nextStep(row); return next ? <a className="small" href={`#/${next[1]}`}>{next[0]}</a> : <span className="muted">Wait and see</span>; } },
        ]} />
      <p className="samples">All product changes together make the whole change of {signed(change)}. {data.samples && 'Made-up sample orders are included.'}</p>
    </>
  );
}
