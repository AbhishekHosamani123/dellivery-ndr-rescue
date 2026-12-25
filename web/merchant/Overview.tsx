import { useState } from 'react';
import type { Kind } from '../../src/catalogue';
import type { OrderStatus } from '../../src/orders';
import { api, useLive } from './api';
import { SalesChart, type Day } from './SalesChart';
import { Do, Icon, Loading, rupees, Tabs, Thumb } from './ui';

interface Totals { sales: number; orders: number; delivered: number; ended: number }
interface Report {
  days: Day[];
  totals: { before: Totals; now: Totals };
  counts: Partial<Record<OrderStatus, number>>;
  kinds: { kind: Kind; sales: number }[];
  best: { id: string; name: string; units: number; sales: number }[];
  lowStock: { id: string; name: string; stock: number }[];
  samples: boolean;
  needsOps: number;
  health: { score: number; parts: { name: string; score: number; note: string }[] };
}

export const KIND: Record<Kind, string> = {
  shirt: 'Shirts', 't-shirt': 'T-Shirts', jeans: 'Denim', jacket: 'Jackets', dress: 'Dresses', sneaker: 'Sneakers', 'formal-shoe': 'Loafers & Boots', bag: 'Bags', watch: 'Watches',
};

/** `points` compares percentages, which are never shown as a change in per cent. */
export function Change({ now, before, points }: { now: number; before: number; points?: boolean }) {
  if (!before) return <span className="change">No earlier data</span>;
  const change = Math.round(points ? now - before : ((now - before) / before) * 100);
  return <span className={`change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>{change > 0 ? '▲' : change < 0 ? '▼' : '='} {Math.abs(change)}{points ? (Math.abs(change) === 1 ? ' point' : ' points') : '%'} <em>vs before</em></span>;
}

export function Overview() {
  const [days, setDays] = useState('30');
  const [weekly, setWeekly] = useState(false);
  const { data, error, reload } = useLive<Report>(`ops/overview?days=${days}`);
  if (!data) return <Loading error={error} />;
  const { now, before } = data.totals;
  const average = (one: Totals) => (one.orders ? one.sales / one.orders : 0);
  const success = (one: Totals) => (one.ended ? (one.delivered / one.ended) * 100 : 0);
  const todo = [
    { count: data.counts.new ?? 0, title: 'Orders to pack', link: 'orders/new', icon: 'box', kind: 'blue' },
    { count: data.counts.packed ?? 0, title: 'Orders to hand over', link: 'orders/packed', icon: 'truck', kind: 'blue' },
    { count: data.counts.failed ?? 0, title: 'Failed deliveries', link: 'orders/failed', icon: 'alert', kind: 'red' },
    { count: data.lowStock.length, title: 'Low on stock', link: 'products/low', icon: 'products', kind: 'amber' },
  ] as const;
  const most = Math.max(1, ...data.kinds.map(({ sales }) => sales));
  const all = data.kinds.reduce((sum, { sales }) => sum + sales, 0);
  return (
    <>
      <div className="page-title">
        <div><h1>Overview</h1><p>What needs you now, and how the shop is doing.</p></div>
        <Tabs label="Time" options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} chosen={days} onChoose={(value) => { setDays(value); if (value === '7') setWeekly(false); }} />
      </div>

      <section className="todo" aria-label="To do">
        {todo.map(({ count, title, link, icon, kind }) => (
          <a key={title} href={`#/${link}`} className={count ? kind : 'none'}>
            <span className="todo-icon"><Icon name={count ? icon : 'check'} /></span><b>{count}</b><span>{title}</span><Icon name="right" />
          </a>
        ))}
      </section>

      <section className="figures" aria-label="Figures">
        <div><span>Sales</span><b>{rupees(now.sales)}</b><Change now={now.sales} before={before.sales} /></div>
        <div><span>Orders</span><b>{now.orders}</b><Change now={now.orders} before={before.orders} /></div>
        <div><span>Average order</span><b>{rupees(average(now))}</b><Change now={average(now)} before={average(before)} /></div>
        <div><span>Delivered successfully</span><b>{now.ended ? `${Math.round(success(now))}%` : '–'}</b><Change points now={success(now)} before={success(before)} /></div>
      </section>

      <div className="two wide">
        <section className="panel">
          <header><h2>Sales</h2>{days !== '7' && <Tabs label="Group sales by" options={[['d', 'Daily'], ['w', 'Weekly']]} chosen={weekly ? 'w' : 'd'} onChoose={(value) => setWeekly(value === 'w')} />}</header>
          <SalesChart days={data.days} weekly={weekly} />
        </section>
        <section className="panel">
          <header><h2>Sales by category</h2></header>
          <ul className="bars">
            {data.kinds.map(({ kind, sales }) => (
              <li key={kind}><span>{KIND[kind]}</span><b>{rupees(sales)}</b><i><i style={{ width: `${(sales / most) * 100}%` }} /></i><small>{Math.round((sales / all) * 100)}%</small></li>
            ))}
          </ul>
          {!data.kinds.length && <p className="empty">No sales in this time.</p>}
        </section>
      </div>

      <section className="panel health">
        <div><b>{data.health.score}</b><span>Shop health<small>out of 100</small></span></div>
        <ul>{data.health.parts.map(({ name, score, note }) => <li key={name}><span>{name}</span><b>{score}</b><i><i style={{ width: `${score}%` }} /></i><small>{note}</small></li>)}</ul>
      </section>

      <div className="two">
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

      <p className="samples">
        {data.samples ? 'These figures include made-up sample orders, so the charts have something to show.' : 'Only real orders from the shop are shown.'}{' '}
        <Do className="link" action={async () => { await api('ops/samples', 'PUT', { on: !data.samples }); await reload(); }}>{data.samples ? 'Hide sample orders' : 'Show sample orders'}</Do>
      </p>
    </>
  );
}
