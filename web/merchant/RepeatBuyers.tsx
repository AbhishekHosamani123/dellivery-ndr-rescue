/** How many customers come back, after how long, and who should order again about now. */

import { percent, type repeatReport } from '../../src/insights';
import { useLive } from './api';
import { saveCsv } from './DataTable';
import './insights.css';
import { Bars, Empty } from './kit';
import { pageFor } from './nav';
import { ShortTable } from './ShortTable';
import { Avatar, Count, Icon, Kpi, Loading, PageTitle, rupees, shortRupees } from './ui';

type Report = ReturnType<typeof repeatReport> & { samples: boolean };

const monthName = (month: string, length: 'short' | 'long') => new Date(`${month}-15`).toLocaleDateString('en-IN', { month: length, year: length === 'short' ? 'numeric' : undefined });

export function RepeatBuyers() {
  const { data, error } = useLive<Report>('ops/insights/repeat');
  const { label, about } = pageFor('customers/repeat');
  if (!data) return <Loading error={error} />;
  const { customers, again, months, second, sales, due, samples } = data;
  const longest = Math.max(...months.map((one) => one.again.length));
  const example = months.reduce((most, one) => (one.again.length && one.people > most.people ? one : most), months[0]);
  return (
    <>
      <PageTitle title={label} about={about} />
      {!customers ? <section className="panel"><Empty icon="people" title="No customers yet"><p>This page fills up after your first orders.</p><a className="main" href="#/campaigns/coupons">Make a coupon to share</a></Empty></section> : <>
        <section className="kpis" aria-label="Figures">
          <Kpi label="Customers who came back" change={<span className="change">{again.toLocaleString('en-IN')} of {customers.toLocaleString('en-IN')}</span>}><Count value={percent(again, customers)} format={(value) => `${Math.round(value)}%`} /></Kpi>
          <Kpi label="Their share of your sales" change={<span className="change">{shortRupees(sales.repeat)} of {shortRupees(sales.all)} in 90 days</span>}><Count value={percent(sales.repeat, sales.all)} format={(value) => `${Math.round(value)}%`} /></Kpi>
          <Kpi label="Until the second order" change={<span className="change">Half of them are faster</span>}>{second.half === null ? 'Not known yet' : <Count value={second.half} format={(value) => `${Math.round(value)} days`} />}</Kpi>
          <Kpi label="Due for an order now" change={<span className="change">See the list below</span>}><Count value={due.length} format={(value) => String(Math.round(value))} /></Kpi>
        </section>
        <div className="two wide">
          <section className="panel"><header><h2>Who ordered again, by month of the first order</h2></header>
            {!longest ? <p className="empty">Come back next month. It takes two months to compare.</p> : <>
              <p className="in-answer">For example, <b>{Math.round(percent(example.again.at(-1)!, example.people))}%</b> of the people who first ordered in {monthName(example.month, 'long')} have ordered again by now.</p>
              <table className="in-months">
                <thead><tr><th scope="col">First order</th><th scope="col">People</th>{Array.from({ length: longest }, (_, index) => <th key={index} scope="col">{index ? <><span>After </span>{index + 1}</> : <><span>After </span>1<span> month</span></>}</th>)}</tr></thead>
                <tbody>{months.map(({ month, people, again: back }) => (
                  <tr key={month}><th scope="row">{monthName(month, 'short')}</th><td>{people}</td>
                    {back.map((count, index) => <td key={index} data-level={Math.min(5, Math.ceil(percent(count, people) / 12))} className={index === back.length - 1 ? 'is-open' : ''} title={`${count} of ${people}`}>{Math.round(percent(count, people))}%</td>)}
                  </tr>
                ))}</tbody>
              </table>
              <p className="muted">Read a row from left to right: more and more of the same people come back. The last figure can still grow, because this month is not over.</p>
            </>}
          </section>
          <section className="panel"><header><h2>Days until the second order</h2></header>
            {second.half === null ? <p className="empty">Nobody has ordered twice yet.</p> : <Bars rows={second.groups.map(({ label: name, count }) => ({ id: name, label: name, value: count }))} />}
            <p className="in-answer">{(customers - again).toLocaleString('en-IN')} customers have ordered only once. A small thank-you can bring them back.</p>
            <a className="plain" href="#/campaigns/once">Make them an offer</a>
          </section>
        </div>
        <ShortTable name="due" rows={due} id={(one) => one.last} empty="Nobody is due right now."
          tools={<><div><h2>Due for their next order</h2><small>They would usually have ordered again by now. After 60 days without an order they count as gone quiet.</small></div>
            {due.length > 0 && <><a className="main" href="#/campaigns/repeat">Make them an offer</a><button className="small" onClick={() => saveCsv('due-customers', [['Customer', 'City', 'Orders', 'Spent', 'Usual days between orders', 'Days since the last order'], ...due.map((one) => [one.name, one.city, one.orders, one.spent, one.usual, one.since])])}><Icon name="download" />Download</button></>}</>}
          columns={[
            { key: 'name', label: 'Customer', value: (one) => one.name, cell: (one) => <div className="cell"><Avatar name={one.name} /><div><b>{one.name}</b><small>{one.city}</small></div></div> },
            { key: 'orders', label: 'Orders', right: true, value: (one) => one.orders, cell: (one) => one.orders },
            { key: 'spent', label: 'Spent', right: true, value: (one) => one.spent, cell: (one) => rupees(one.spent) },
            { key: 'usual', label: 'Usually orders after', right: true, value: (one) => one.usual, cell: (one) => `${one.usual} days` },
            { key: 'since', label: 'Last order', right: true, value: (one) => one.since, cell: (one) => <a href={`#/orders/${one.last}`}>{one.since} days ago</a> },
          ]} />
      </>}
      {samples && <p className="samples">Made-up sample customers are included. Nothing is ever sent to them.</p>}
    </>
  );
}
