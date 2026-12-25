/** What is left after costs, and what comes back. */

import { useState } from 'react';
import type { money } from '../../src/growth';
import { useLive } from './api';
import { Change } from './Overview';
import { Loading, rupees, Tabs, Thumb } from './ui';

type Report = ReturnType<typeof money> & { before: ReturnType<typeof money>['total'] };

export function Money() {
  const [days, setDays] = useState('30');
  const { data, error } = useLive<Report>(`ops/money?days=${days}`);
  if (!data) return <Loading error={error} />;
  const { total, before, products, cities } = data;
  const rate = (one: typeof total) => (one.orders ? (one.returns / one.orders) * 100 : 0);
  const steps = [['Sales after discounts', total.sales], ['Cost of the products', -total.cost], ['Returned parcels', -total.lost], ['Profit', total.profit]] as const;
  return (
    <>
      <div className="page-title"><div><h1>Profit and returns</h1><p>What is left after product costs and returned parcels.</p></div>
        <Tabs label="Time" options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} chosen={days} onChoose={setDays} /></div>
      <section className="figures" aria-label="Figures">
        <div><span>Profit</span><b>{rupees(total.profit)}</b><Change now={total.profit} before={before.profit} /></div>
        <div><span>Left of each ₹100 sold</span><b>{rupees(total.sales ? (total.profit / total.sales) * 100 : 0)}</b><Change points now={total.sales ? (total.profit / total.sales) * 100 : 0} before={before.sales ? (before.profit / before.sales) * 100 : 0} /></div>
        <div><span>Discounts given</span><b>{rupees(total.discounts)}</b></div>
        <div><span>Orders that came back</span><b>{Math.round(rate(total))}%</b><small>{total.returns} returned, {total.cancelled} cancelled</small></div>
      </section>
      <div className="two">
        <section className="panel"><header><h2>From sales to profit</h2></header>
          <ul className="bars">{steps.map(([name, amount]) => <li key={name}><span>{name}</span><b>{amount < 0 ? `−${rupees(-amount)}` : rupees(amount)}</b><i><i style={{ width: `${total.sales ? Math.min(100, (Math.abs(amount) / total.sales) * 100) : 0}%` }} /></i></li>)}</ul>
          <p className="muted">Each return is counted as ₹175. Product costs start as an estimate of 55% of the price. <a href="#/products">Type your real costs</a>.</p>
        </section>
        <section className="panel"><header><h2>Returns by city</h2></header>
          <ul className="bars">{cities.slice(0, 8).map(({ city, orders, returned }) => <li key={city}><span>{city}</span><b>{Math.round((returned / orders) * 100)}%</b><i><i style={{ width: `${(returned / orders) * 100}%` }} /></i><small>{returned} of {orders}</small></li>)}</ul>
        </section>
      </div>
      <section className="panel table-panel">
        <table className="table products-table">
          <thead><tr><th>Product</th><th>Sold</th><th>Sales</th><th>Profit</th><th>Returned</th></tr></thead>
          <tbody>{products.map((one) => (
            <tr key={one.id}><td><div className="cell"><Thumb id={one.id} /><b>{one.name}</b></div></td><td data-label="Sold">{one.units}</td><td data-label="Sales">{rupees(one.sales)}</td>
              <td data-label="Profit"><b className={one.profit < 0 ? 'low' : ''}>{one.profit < 0 ? `−${rupees(-one.profit)}` : rupees(one.profit)}</b></td><td data-label="Returned">{one.returned}</td></tr>
          ))}</tbody>
        </table>
        {!products.length && <p className="empty">No sales in this time.</p>}
      </section>
    </>
  );
}
