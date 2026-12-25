/** What is left after costs, and what comes back. */

import { useState } from 'react';
import type { money as count } from '../../src/growth';
import { useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Change, Count, DAYS, Icon, Kpi, Loading, PageTitle, rupees, Tabs, Thumb } from './ui';

type Report = ReturnType<typeof count> & { before: ReturnType<typeof count>['total'] };

const money = (value: number) => (value < 0 ? `−${rupees(-value)}` : rupees(value));

export function Money() {
  const [days, setDays] = useState('30');
  const { data, error } = useLive<Report>(`ops/money?days=${days}`);
  if (!data) return <Loading error={error} />;
  const { total, before, products, cities } = data;
  const rate = (one: typeof total) => (one.orders ? (one.returns / one.orders) * 100 : 0);
  const margin = (one: typeof total) => (one.sales ? (one.profit / one.sales) * 100 : 0);
  const steps = [['Sales after discounts', total.sales], ['Cost of the products', -total.cost], ['Returned parcels', -total.lost], ['Profit', total.profit]] as const;
  return (
    <>
      <PageTitle title="Profit and returns" about="What is left after product costs and returned parcels."><Tabs label="Time" options={DAYS} chosen={days} onChoose={setDays} /></PageTitle>
      <section className="kpis" aria-label="Figures">
        <Kpi label="Profit" change={<Change now={total.profit} before={before.profit} />}><Count value={total.profit} format={money} /></Kpi>
        <Kpi label="Left of each ₹100 sold" change={<Change points now={margin(total)} before={margin(before)} />}><Count value={margin(total)} format={rupees} /></Kpi>
        <Kpi label="Discounts given" change={<span className="change">Already taken off the sales</span>}><Count value={total.discounts} format={rupees} /></Kpi>
        <Kpi label="Orders that came back" change={<span className="change">{total.returns} returned, {total.cancelled} cancelled</span>}>{Math.round(rate(total))}%</Kpi>
      </section>
      <div className="two">
        <section className="panel"><header><h2>From sales to profit</h2></header>
          <ul className="bars">{steps.map(([name, amount]) => <li key={name}><span>{name}</span><b>{money(amount)}</b><i><i style={{ width: `${total.sales ? Math.min(100, (Math.abs(amount) / total.sales) * 100) : 0}%` }} /></i></li>)}</ul>
          <p className="muted">Each return is counted as ₹175. Product costs start as an estimate of 55% of the price. <a href="#/products">Type your real costs</a>.</p>
        </section>
        <section className="panel"><header><h2>Returns by city</h2></header>
          <ul className="bars">{cities.slice(0, 8).map(({ city, orders, returned }) => <li key={city}><span>{city}</span><b>{Math.round((returned / orders) * 100)}%</b><i><i style={{ width: `${(returned / orders) * 100}%` }} /></i><small>{returned} of {orders}</small></li>)}</ul>
        </section>
      </div>
      <DataTable name="profit" rows={products} id={(one) => one.id} empty="No sales in this time."
        tools={<button className="small" onClick={() => saveCsv(`profit-${days}-days`, [['Product', 'Sold', 'Sales', 'Profit', 'Returned'], ...products.map((one) => [one.name, one.units, one.sales, one.profit, one.returned])])}><Icon name="download" />Download</button>}
        columns={[
          { key: 'name', label: 'Product', value: (one) => one.name, cell: (one) => <div className="cell"><Thumb id={one.id} /><b>{one.name}</b></div> },
          { key: 'units', label: 'Sold', right: true, value: (one) => one.units, cell: (one) => one.units },
          { key: 'sales', label: 'Sales', right: true, value: (one) => one.sales, cell: (one) => rupees(one.sales) },
          { key: 'profit', label: 'Profit', right: true, value: (one) => one.profit, cell: (one) => <b className={one.profit < 0 ? 'low' : ''}>{money(one.profit)}</b> },
          { key: 'returned', label: 'Returned', right: true, value: (one) => one.returned, cell: (one) => one.returned },
        ]} />
    </>
  );
}
