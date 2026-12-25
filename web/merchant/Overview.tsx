/** The first page: how the shop is doing, what needs a person now, and who almost bought. */

import { istDate } from '../../src/dates';
import { useRef, useState, type ReactNode } from 'react';
import type { Kind } from '../../src/catalogue';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { headline } from './headline';
import { Bars, usePeriod } from './kit';
import { useMe } from './me';
import { calm } from './motion';
import { dayName, SalesChart, type Point } from './SalesChart';
import { inSteps } from './steps';
import { Setup } from './Setup';
import { TaskRow, useTasks } from './Tasks';
import { Change, Count, Do, Icon, Kpi, Loading, PageTitle, rupees, shortRupees, Thumb, type IconName } from './ui';

interface Totals { sales: number; orders: number; delivered: number; ended: number }
interface Report {
  days: { date: string; sales: number; orders: number; before: number }[];
  daily: { profit: number; delivered: number; ended: number }[];
  totals: { before: Totals; now: Totals };
  kinds: { kind: Kind; sales: number }[];
  best: { id: string; name: string; units: number; sales: number }[];
  lowStock: { id: string; name: string; stock: number }[];
  samples: boolean;
  needsOps: number; rescued: number; contacted: number;
  health: { score: number; parts: { name: string; score: number; note: string }[] };
}
interface Suggestion { group: string; people: number; ready: number; waiting: number; percent: number }

export const KIND: Record<Kind, string> = {
  shirt: 'Shirts', 't-shirt': 'T-Shirts', jeans: 'Denim', jacket: 'Jackets', dress: 'Dresses', sneaker: 'Sneakers', 'formal-shoe': 'Loafers & Boots', bag: 'Bags', watch: 'Watches',
};
const whole = (value: number) => Math.round(value).toLocaleString('en-IN');
const percent = (value: number) => `${Math.round(value)}%`;
const SHORT_TABLE = 7;
const TOP_KINDS = 5;

function FixNow() {
  const { data, error, reload } = useTasks();
  return (
    <section className="panel fix-now">
      <header><h2>Fix now {data && data.open.length > 0 && <span className="count">{data.open.length}</span>}</h2><a href="#/tasks">All tasks</a></header>
      {!data ? <Loading error={error} /> : <ul className="task-list small-tasks">{data.open.slice(0, 5).map((task) => <TaskRow key={task.key} task={task} small onDone={reload} />)}</ul>}
      {data && !data.open.length && <div className="nothing"><Icon name="check" /><b>Nothing waits for you</b><p>New work shows up here by itself.</p></div>}
    </section>
  );
}

const CLOSE: [group: string, icon: IconName, title: string, about: (worth: number) => string][] = [
  ['interested', 'search', 'Looked again and again', () => 'at the same product'],
  ['cart', 'products', 'Left a cart', (worth) => `with ${rupees(worth)} in it`],
  ['checkout', 'money', 'Left at checkout', (worth) => `with ${rupees(worth)} to pay`],
];
/** Shoppers who almost bought, from far away to very close. Each tile opens its campaign. */
function AlmostBought() {
  const { data } = useLive<{ suggestions: Suggestion[] }>('ops/campaigns');
  return (
    <section className="almost" aria-label="Almost bought">
      <header><h2>Almost bought</h2><p>These shoppers were close. A small offer can bring them back.</p></header>
      <div>{CLOSE.map(([group, icon, title, about]) => {
        const one = data?.suggestions.find((suggestion) => suggestion.group === group);
        return (
          <a key={group} href={`#/campaigns/${group}`} className="panel">
            <span className="task-icon"><Icon name={icon} /></span>
            <span><b>{one ? <><Count value={one.people} format={whole} /> {one.people === 1 ? 'shopper' : 'shoppers'}</> : '…'}</b><strong>{title}</strong><small>{one ? about(one.waiting) : '…'}</small></span>
            <em>{one?.ready ? `Offer ${one.percent}%` : 'Look'}<Icon name="right" /></em>
          </a>
        );
      })}</div>
    </section>
  );
}

/** What became of the customers whose delivery failed and who got a message from the AI agent. */
function Rescues({ contacted, rescued, needsOps }: Pick<Report, 'contacted' | 'rescued' | 'needsOps'>) {
  const parts = [['good', 'Rescued', rescued], ['warn', 'Need a person', needsOps], ['calm', 'Still chatting, or cancelled', Math.max(0, contacted - rescued - needsOps)]] as const;
  return (
    <section className="panel rescues">
      <header><h2>Failed deliveries</h2><a href="#/deliveries">Open the chats</a></header>
      {contacted ? <>
        <p className="big"><b><Count value={(rescued / contacted) * 100} format={percent} /></b> rescued by the AI agent</p>
        <div className="split" aria-hidden="true">{parts.map(([tone, label, count]) => count > 0 && <i key={label} className={tone} style={{ flexGrow: count }} />)}</div>
        <dl>{parts.map(([tone, label, count]) => <div key={label}><dt><i className={tone} />{label}</dt><dd>{whole(count)}</dd></div>)}</dl>
      </> : <div className="nothing"><Icon name="truck" /><b>No chats yet</b><p>When a delivery fails, the agent writes to the customer.</p></div>}
    </section>
  );
}

interface Figure { id: string; label: string; total: ReactNode; change: ReactNode; read: (day: Row) => number; format: (value: number) => string; short?: (value: number) => string; percent?: boolean; before?: boolean }
type Row = Report['days'][number] & Report['daily'][number];

export function Overview() {
  const { can } = useMe();
  const period = usePeriod();
  const { days } = period;
  const [shown, setShown] = useState('sales');
  const [everyDay, setEveryDay] = useState(false);
  const chart = useRef<HTMLElement>(null);
  const { data, error, reload } = useLive<Report>(`ops/overview?${period.query}`);
  if (!data) return <Loading error={error} />;
  const { now, before } = data.totals;
  const average = ({ sales, orders }: { sales: number; orders: number }) => (orders ? sales / orders : 0);
  const success = ({ delivered, ended }: { delivered: number; ended: number }) => (ended ? (delivered / ended) * 100 : 0);
  const profit = data.daily.reduce((sum, day) => sum + day.profit, 0);
  const rows: Row[] = data.days.map((day, index) => ({ ...day, ...data.daily[index] }));
  const { step, rows: chartRows } = inSteps(rows);
  const figures: Figure[] = [
    { id: 'sales', label: 'Sales', total: <Count value={now.sales} format={rupees} />, change: <Change now={now.sales} before={before.sales} />, read: ({ sales }) => sales, format: rupees, short: shortRupees, before: true },
    { id: 'orders', label: 'Orders', total: <Count value={now.orders} format={whole} />, change: <Change now={now.orders} before={before.orders} />, read: ({ orders }) => orders, format: whole },
    { id: 'average', label: 'Average order', total: <Count value={average(now)} format={rupees} />, change: <Change now={average(now)} before={average(before)} />, read: average, format: rupees, short: shortRupees },
    { id: 'profit', label: 'Profit', total: <Count value={profit} format={rupees} />, change: <span className="change">{now.sales ? `${Math.round((profit / now.sales) * 100)}% of sales` : 'No sales yet'}</span>, read: (day) => day.profit, format: rupees, short: shortRupees },
    { id: 'delivered', label: 'Delivered', total: now.ended ? <Count value={success(now)} format={percent} /> : '–', change: <Change points now={success(now)} before={success(before)} />, read: success, format: percent, percent: true },
  ];
  const figure = figures.find(({ id }) => id === shown)!;
  // A day without a finished delivery has no rate, so the line leaves it out.
  const pointsOf = ({ read, percent: rate, before: compares }: Figure): Point[] => chartRows.filter(({ ended }) => !rate || ended).map((day) => ({ date: day.date, value: read(day), before: compares ? day.before : undefined }));
  const show = (id: string) => {
    setShown(id);
    if (innerWidth <= 700) chart.current!.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  };
  const all = data.kinds.reduce((sum, { sales }) => sum + sales, 0);
  return (
    <>
      <PageTitle {...headline(data.days, before.sales, period.range.to < istDate(Date.now()) ? period : undefined)}>{period.picker}</PageTitle>
      <Setup />
      <section className="kpis press" aria-label="Choose what the chart shows">
        {figures.map((one) => <Kpi key={one.id} label={one.label} change={one.change} spark={pointsOf(one).map(({ value }) => value)} pressed={one.id === shown} onPress={() => show(one.id)}>{one.total}</Kpi>)}
      </section>

      <div className="two wide">
        <section className="panel" ref={chart}>
          <header><h2>{figure.label} {step} by {step}</h2><a href="#/reports">Build a report</a></header>
          <SalesChart step={step} points={pointsOf(figure)} name={figure.label} format={figure.format} short={figure.short ?? figure.format} percent={figure.percent} />
        </section>
        <FixNow />
      </div>

      {can('GET', '/campaigns') && <AlmostBought />}

      <div className="three">
        <Rescues {...data} />
        <section className="panel">
          <header><h2>Best sellers</h2><a href="#/products">All products</a></header>
          <ul className="rows">{data.best.map(({ id, name, units, sales }) => <li key={id}><Thumb id={id} /><span>{name}<small>{units} sold</small></span><b>{rupees(sales)}</b></li>)}</ul>
          {!data.best.length && <div className="nothing"><Icon name="products" /><b>Nothing sold in this time</b><p>Choose a longer time to see your best sellers.</p></div>}
        </section>
        <section className="panel">
          <header><h2>Running out</h2><a href="#/stock">Stock</a></header>
          <ul className="rows">{data.lowStock.slice(0, 5).map(({ id, name, stock }) => <li key={id}><Thumb id={id} /><span>{name}</span><b className="low">{stock ? `${stock} left` : 'Sold out'}</b></li>)}</ul>
          {!data.lowStock.length && <div className="nothing"><Icon name="box" /><b>Enough of everything</b><p>Products with little stock show up here.</p></div>}
        </section>
      </div>

      <div className="two">
        <section className="panel">
          <header><h2><a href="#/reports/score">Shop score</a></h2>{data.health.parts.length > 0 && <span className="score"><b><Count value={data.health.score} format={whole} /></b> of 100</span>}</header>
          {!data.health.parts.length && <p className="empty">No score yet. It starts with your first order.</p>}
          <Bars rows={data.health.parts.map(({ name, score, note }) => ({ id: name, label: name, value: score, note, tone: score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad' }))} of={100} />
        </section>
        <section className="panel">
          <header><h2>Sales by category</h2>{data.kinds.length > TOP_KINDS && <a href="#/reports">All {data.kinds.length} in a report</a>}</header>
          <Bars rows={data.kinds.slice(0, TOP_KINDS).map(({ kind, sales }) => ({ id: kind, label: KIND[kind], value: sales, note: `${Math.round((sales / all) * 100)}% of sales` }))} format={rupees} />
          {!data.kinds.length && <p className="empty">No sales in this time.</p>}
        </section>
      </div>

      <DataTable name="days" rows={[...rows].reverse().slice(0, everyDay ? undefined : SHORT_TABLE)} id={(day) => day.date} empty="No days."
        tools={<><h2>Day by day</h2><button className="small" onClick={() => saveCsv(`days-${days}`, [['Day', 'Sales', 'Orders', 'Average order', 'Profit', 'Sales in the time before'], ...rows.map((day) => [day.date, day.sales, day.orders, Math.round(average(day)), day.profit, day.before])])}><Icon name="download" />Download</button></>}
        footer={rows.length > SHORT_TABLE && <button className="link" onClick={() => setEveryDay(!everyDay)}>{everyDay ? 'Show fewer days' : `Show all ${rows.length} days`}</button>}
        columns={[
          { key: 'date', label: 'Day', value: (day) => day.date, cell: (day) => <b>{dayName(day.date)}</b> },
          { key: 'sales', label: 'Sales', right: true, value: (day) => day.sales, cell: (day) => <>{rupees(day.sales)}<Change now={day.sales} before={day.before} /></> },
          { key: 'orders', label: 'Orders', right: true, value: (day) => day.orders, cell: (day) => day.orders },
          { key: 'average', label: 'Average order', right: true, value: average, cell: (day) => rupees(average(day)) },
          { key: 'profit', label: 'Profit', right: true, value: (day) => day.profit, cell: (day) => <span className={day.profit < 0 ? 'low' : ''}>{rupees(day.profit)}</span> },
          { key: 'before', label: 'Sales before', right: true, extra: true, value: (day) => day.before, cell: (day) => rupees(day.before) },
        ]} />

      <p className="samples">
        Sales are what shoppers paid for the products, without delivery fees. Returned and cancelled orders are not counted. Profit is an estimate from your cost prices. {data.samples ? 'These figures include made-up sample orders, so the charts have something to show.' : 'Only real orders from the shop are shown.'}{' '}
        {can('PUT', '/samples') && <Do className="link" action={async () => { await api('ops/samples', 'PUT', { on: !data.samples }); await reload(); }}>{data.samples ? 'Hide sample orders' : 'Show sample orders'}</Do>}
      </p>
    </>
  );
}
