import { useState } from 'react';
import type { Kind } from '../../src/catalogue';
import type { OrderStatus } from '../../src/orders';
import type { TaskList } from '../../src/tasks';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { useMe } from './me';
import { dayName, SalesChart } from './SalesChart';
import { TaskRow } from './Tasks';
import { Change, Count, DAYS, Do, Icon, Kpi, Loading, PageTitle, rupees, shortRupees, Tabs, Thumb } from './ui';

interface Totals { sales: number; orders: number; delivered: number; ended: number }
interface Report {
  days: { date: string; sales: number; orders: number; before: number }[];
  daily: { profit: number; delivered: number; ended: number }[];
  totals: { before: Totals; now: Totals };
  counts: Partial<Record<OrderStatus, number>>;
  kinds: { kind: Kind; sales: number }[];
  best: { id: string; name: string; units: number; sales: number }[];
  lowStock: { id: string; name: string; stock: number }[];
  samples: boolean;
  needsOps: number; rescued: number; contacted: number;
  health: { score: number; parts: { name: string; score: number; note: string }[] };
}

export const KIND: Record<Kind, string> = {
  shirt: 'Shirts', 't-shirt': 'T-Shirts', jeans: 'Denim', jacket: 'Jackets', dress: 'Dresses', sneaker: 'Sneakers', 'formal-shoe': 'Loafers & Boots', bag: 'Bags', watch: 'Watches',
};
const whole = (value: number) => Math.round(value).toLocaleString('en-IN');
const money = (value: number) => (value < 0 ? `−${rupees(-value)}` : rupees(value));
const shortMoney = (value: number) => (value < 0 ? `−${shortRupees(-value)}` : shortRupees(value));

function FixNow() {
  const { data, error, reload } = useLive<TaskList>('ops/tasks');
  return (
    <section className="panel fix-now">
      <header><h2>Fix now {data && <span className="count">{data.open.length}</span>}</h2><a href="#/tasks">All tasks</a></header>
      {!data ? <Loading error={error} /> : <ul className="task-list small-tasks">{data.open.slice(0, 5).map((task) => <TaskRow key={task.key} task={task} small onDone={reload} />)}</ul>}
      {data && !data.open.length && <p className="empty">Nothing waits for you.</p>}
    </section>
  );
}

export function Overview() {
  const { can } = useMe();
  const [days, setDays] = useState('30');
  const [measure, setMeasure] = useState('sales');
  const { data, error, reload } = useLive<Report>(`ops/overview?days=${days}`);
  if (!data) return <Loading error={error} />;
  const { now, before } = data.totals;
  const average = (one: Totals) => (one.orders ? one.sales / one.orders : 0);
  const success = (one: Totals) => (one.ended ? (one.delivered / one.ended) * 100 : 0);
  const profit = data.daily.reduce((sum, day) => sum + day.profit, 0);
  const rows = data.days.map((day, index) => ({ ...day, ...data.daily[index], average: day.orders ? day.sales / day.orders : 0 }));
  const points = rows.map((day) => ({ date: day.date, value: measure === 'sales' ? day.sales : measure === 'orders' ? day.orders : day.profit, before: measure === 'sales' ? day.before : undefined }));
  const most = Math.max(1, ...data.kinds.map(({ sales }) => sales));
  const all = data.kinds.reduce((sum, { sales }) => sum + sales, 0);
  return (
    <>
      <PageTitle title="Overview" about="How the shop is doing, and what needs you now."><Tabs label="Time" options={DAYS} chosen={days} onChoose={setDays} /></PageTitle>
      <section className="kpis" aria-label="Figures">
        <Kpi label="Sales" href="#/reports" change={<Change now={now.sales} before={before.sales} />} spark={rows.map(({ sales }) => sales)}><Count value={now.sales} format={rupees} /></Kpi>
        <Kpi label="Orders" href="#/orders" change={<Change now={now.orders} before={before.orders} />} spark={rows.map(({ orders }) => orders)}><Count value={now.orders} format={whole} /></Kpi>
        <Kpi label="Average order" change={<Change now={average(now)} before={average(before)} />} spark={rows.map((day) => day.average)}><Count value={average(now)} format={rupees} /></Kpi>
        <Kpi label="Profit" href="#/money" change={<span className="change">{now.sales ? `${Math.round((profit / now.sales) * 100)}% of sales` : 'No sales yet'}</span>} spark={rows.map((day) => day.profit)}><Count value={profit} format={money} /></Kpi>
        <Kpi label="Delivered" change={<Change points now={success(now)} before={success(before)} />} spark={rows.map(({ delivered }) => delivered)}>{now.ended ? <Count value={success(now)} format={(value) => `${Math.round(value)}%`} /> : '–'}</Kpi>
        <Kpi label="Parcels rescued by AI" href="#/deliveries" change={<span className="change">{data.contacted ? `${Math.round((data.rescued / data.contacted) * 100)}% of ${whole(data.contacted)} contacted` : 'No chats yet'}</span>}><Count value={data.rescued} format={whole} /></Kpi>
      </section>

      <div className="two wide">
        <section className="panel">
          <Tabs label="Show" options={[['sales', 'Sales'], ['orders', 'Orders'], ['profit', 'Profit']]} chosen={measure} onChoose={setMeasure} />
          <SalesChart points={points} name={{ sales: 'Sales', orders: 'Orders', profit: 'Profit' }[measure]!} format={measure === 'orders' ? whole : money} short={measure === 'orders' ? whole : shortMoney} />
        </section>
        <FixNow />
      </div>

      <section className="panel health">
        <div><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" pathLength="100" strokeDasharray={`${data.health.score} 100`} /></svg><b>{data.health.score}</b><span>Shop health<small>out of 100</small></span></div>
        <ul>{data.health.parts.map(({ name, score, note }) => <li key={name}><span>{name}</span><b>{score}</b><i><i style={{ width: `${score}%` }} /></i><small>{note}</small></li>)}</ul>
      </section>

      <div className="three">
        <section className="panel">
          <header><h2>Sales by category</h2></header>
          <ul className="bars">{data.kinds.map(({ kind, sales }) => <li key={kind}><span>{KIND[kind]}</span><b>{rupees(sales)}</b><i><i style={{ width: `${(sales / most) * 100}%` }} /></i><small>{Math.round((sales / all) * 100)}%</small></li>)}</ul>
          {!data.kinds.length && <p className="empty">No sales in this time.</p>}
        </section>
        <section className="panel">
          <header><h2>Best sellers</h2><a href="#/products">All products</a></header>
          <ul className="rows">{data.best.map(({ id, name, units, sales }) => <li key={id}><Thumb id={id} /><span>{name}<small>{units} sold</small></span><b>{rupees(sales)}</b></li>)}</ul>
        </section>
        <section className="panel">
          <header><h2>Running out</h2><a href="#/products/low">Add stock</a></header>
          <ul className="rows">{data.lowStock.slice(0, 5).map(({ id, name, stock }) => <li key={id}><Thumb id={id} /><span>{name}</span><b className="low">{stock ? `${stock} left` : 'Sold out'}</b></li>)}</ul>
          {!data.lowStock.length && <p className="empty">Every product has enough stock.</p>}
        </section>
      </div>

      <DataTable name="days" rows={[...rows].reverse()} id={(day) => day.date} empty="No days."
        tools={<><h2>Day by day</h2><button className="small" onClick={() => saveCsv(`days-${days}`, [['Day', 'Sales', 'Orders', 'Average order', 'Profit', 'Sales in the period before'], ...rows.map((day) => [day.date, day.sales, day.orders, Math.round(day.average), day.profit, day.before])])}><Icon name="download" />Download</button></>}
        columns={[
          { key: 'date', label: 'Day', value: (day) => day.date, cell: (day) => <b>{dayName(day.date)}</b> },
          { key: 'sales', label: 'Sales', right: true, value: (day) => day.sales, cell: (day) => <>{rupees(day.sales)}<Change now={day.sales} before={day.before} /></> },
          { key: 'orders', label: 'Orders', right: true, value: (day) => day.orders, cell: (day) => day.orders },
          { key: 'average', label: 'Average order', right: true, value: (day) => day.average, cell: (day) => rupees(day.average) },
          { key: 'profit', label: 'Profit', right: true, value: (day) => day.profit, cell: (day) => <span className={day.profit < 0 ? 'low' : ''}>{money(day.profit)}</span> },
          { key: 'before', label: 'Sales before', right: true, extra: true, value: (day) => day.before, cell: (day) => rupees(day.before) },
        ]} />

      <p className="samples">
        Sales are what shoppers paid for the products, without delivery fees. Returned and cancelled orders are not counted. {data.samples ? 'These figures include made-up sample orders, so the charts have something to show.' : 'Only real orders from the shop are shown.'}{' '}
        {can('PUT', '/samples') && <Do className="link" action={async () => { await api('ops/samples', 'PUT', { on: !data.samples }); await reload(); }}>{data.samples ? 'Hide sample orders' : 'Show sample orders'}</Do>}
      </p>
    </>
  );
}
