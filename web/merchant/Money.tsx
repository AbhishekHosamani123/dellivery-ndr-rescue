/** From sales down to what is left, where the money goes, and what would help most. */

import { useState } from 'react';
import type { Kind } from '../../src/catalogue';
import { RETURN_COST } from '../../src/growth';
import type { Costs, everyHundred, helps, Part, Statement } from '../../src/profit';
import { api, useLive } from './api';
import { DataTable, saveCsv, type Column } from './DataTable';
import { Field, Modal, Note } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { KIND } from './Overview';
import { Badge, Change, Count, DAYS, Do, Icon, Kpi, Loading, PageTitle, rupees, Tabs, Thumb } from './ui';
import { exact, signed, Waterfall, type Fall } from './Waterfall';

type Total = Statement['total'];
type Row = Part & { profitBefore?: number; orders?: number };
interface Data {
  total: Total; before: Total; products: (Part & { kind: Kind; profitBefore: number })[]; kinds: (Part & { profitBefore: number })[]; cities: Statement['cities'];
  hundred: ReturnType<typeof everyHundred>; helps: ReturnType<typeof helps>; costs: Costs; guessed: boolean; samples: boolean;
}

const PARTS: Record<Data['hundred'][number]['id'], string> = { cost: 'Buying products', courier: 'Courier', cash: 'Cash handling', packing: 'Packing', lost: 'Returned parcels', fixed: 'Monthly costs', profit: 'Left for you' };
const HELP: Record<string, { title: (count: number) => string; about: string; link: string; go: string }> = {
  returns: { title: (count) => `Half as many of the ${count} returned parcels`, about: 'Each one costs the courier both ways, and the sale is gone.', link: 'returns', go: 'See your returns' },
  losing: { title: (count) => (count === 1 ? 'A better price for the product that loses money' : `Better prices for ${count} products that lose money`), about: 'This is what they lost after all costs. The table below marks them.', link: 'products', go: 'Change prices' },
  buying: { title: () => 'Buying your products 5% cheaper', about: 'Ask your suppliers for a lower price on what you order most.', link: 'stock/plan', go: 'See what to order' },
  courier: { title: () => 'A courier that is ₹10 cheaper', about: 'Compare offers once a year. You can name how many parcels you send.', link: 'cities', go: 'See where you send' },
};

/** The merchant's own costs. */
function CostForm({ costs, onClose, onSaved }: { costs: Costs; onClose: () => void; onSaved: () => void }) {
  const [typed, setTyped] = useState({ courier: String(costs.courier), cash: String(costs.cash), packing: String(costs.packing), fixed: String(costs.fixed) });
  const box = (key: keyof Costs, label: string, hint: string) => <Field label={label} hint={hint}><span className="number">₹<input type="number" min="0" inputMode="numeric" value={typed[key]} onChange={(event) => setTyped({ ...typed, [key]: event.target.value })} /></span></Field>;
  return (
    <Modal title="Your costs" onClose={onClose} footer={<Do className="main" action={async () => { await api('ops/money/costs', 'PUT', Object.fromEntries(Object.entries(typed).map(([key, value]) => [key, value === '' ? null : Number(value)]))); onSaved(); }} done="Saved. The profit is new.">Save</Do>}>
      <div className="mo-form">
        {box('courier', 'Courier for each parcel', 'Look at your last courier bill.')}
        {box('cash', 'Collecting cash, for each cash parcel', 'What the courier takes to bring you the money.')}
        {box('packing', 'Packing for each parcel', 'Box, tape and label.')}
        {box('fixed', 'Costs for each month', 'Rent, salaries, software and so on, together.')}
      </div>
      <p className="muted">What each product costs you is on the <a href="#/products">Catalogue page</a>. A returned parcel always counts with {rupees(RETURN_COST)}.</p>
    </Modal>
  );
}

/** What every ₹100 that came in was spent on. */
function Hundred({ parts, loss }: { parts: Data['hundred']; loss: boolean }) {
  return (
    <section className="panel">
      <header><h2>{loss ? 'What every ₹100 of your costs is for' : 'Where every ₹100 goes'}</h2><span className="muted">From what shoppers paid, with delivery and cash fees</span></header>
      <div className="mo-hundred" aria-hidden="true">{parts.map(({ id, rupees: amount }) => <i key={id} className={id} style={{ flexGrow: amount }} title={`${PARTS[id]}: ₹${amount}`}>{amount >= 7 && `₹${amount}`}</i>)}</div>
      <ul className="mo-keys">{parts.map(({ id, rupees: amount }) => <li key={id}><i className={id} /><span>{PARTS[id]}</span><b>{amount ? `₹${amount}` : 'Under ₹1'}</b></li>)}</ul>
    </section>
  );
}

export function Money() {
  const [days, setDays] = useState('30');
  const [by, setBy] = useState<'products' | 'kinds' | 'cities'>('products');
  const [typing, setTyping] = useState(false);
  const { data, error, reload } = useLive<Data>(`ops/money?days=${days}`);
  const may = useMe().can('PUT', '/money/costs');
  if (!data) return <Loading error={error} />;
  const { total, before, costs, guessed, hundred, helps: help } = data;
  const income = total.sales + total.fees;
  const spent = income - total.profit;
  const share = (part: Total) => (part.sales + part.fees ? (part.profit / (part.sales + part.fees)) * 100 : 0);
  const steps: { id: string; label: string; now: number; before: number; note: string; total?: boolean }[] = [
    { id: 'gross', label: 'Products at full price', now: total.gross, before: before.gross, note: `${total.orders - total.cancelled - total.returns} orders`, total: true },
    { id: 'discounts', label: 'Discounts', now: -total.discounts, before: -before.discounts, note: 'Coupons and offers' },
    { id: 'sales', label: 'Sales', now: total.sales, before: before.sales, note: 'What the products brought', total: true },
    { id: 'fees', label: 'Fees shoppers paid', now: total.fees, before: before.fees, note: 'Delivery and cash fee' },
    { id: 'cost', label: 'Buying products', now: -total.cost, before: -before.cost, note: 'At today’s product costs' },
    { id: 'courier', label: 'Courier', now: -total.courier, before: -before.courier, note: `${rupees(costs.courier)} a parcel` },
    { id: 'cash', label: 'Cash handling', now: -total.cash, before: -before.cash, note: `${rupees(costs.cash)} a cash parcel` },
    { id: 'packing', label: 'Packing', now: -total.packing, before: -before.packing, note: costs.packing ? `${rupees(costs.packing)} a parcel` : 'Not set yet' },
    { id: 'lost', label: 'Returned parcels', now: -total.lost, before: -before.lost, note: `${total.returns} × ${rupees(RETURN_COST)}` },
    { id: 'fixed', label: 'Monthly costs', now: -total.fixed, before: -before.fixed, note: costs.fixed ? `${rupees(costs.fixed)} a month, for ${days} days` : 'Not set yet' },
    { id: 'profit', label: 'Left for you', now: total.profit, before: before.profit, note: 'Your profit', total: true },
  ];
  const falls: Fall[] = steps.filter((step) => step.total || step.now).filter(({ id }) => total.discounts || !['gross', 'discounts'].includes(id)).map(({ id, label, now, note, total: whole }) => ({ id, label, amount: now, note, total: whole }));
  const rows: Row[] = by === 'cities' ? data.cities.map((city) => ({ id: city.city, name: city.city, units: 0, returned: city.returned, sales: city.sales, profit: city.profit, orders: city.orders })) : data[by];
  const losing = rows.filter(({ profit }) => profit < 0).length;
  const { label, about } = pageFor('money');
  const columns: Column<Row>[] = [
    { key: 'name', label: { products: 'Product', kinds: 'Kind', cities: 'City' }[by], value: (row) => row.name, cell: (row) => <div className="cell mo-name">{by === 'products' && <Thumb id={row.id} />}<div><b>{by === 'kinds' ? KIND[row.id as Kind] : row.name}</b>{row.profit < 0 && <Badge kind="failed">Loses money</Badge>}</div></div> },
    by === 'cities' ? { key: 'orders', label: 'Orders', right: true, value: (row) => row.orders!, cell: (row) => row.orders } : { key: 'units', label: 'Sold', right: true, value: (row) => row.units, cell: (row) => row.units },
    { key: 'sales', label: 'Sales', right: true, value: (row) => row.sales, cell: (row) => rupees(row.sales) },
    { key: 'returned', label: by === 'cities' ? 'Parcels back' : 'Pieces back', right: true, value: (row) => row.returned, cell: (row) => row.returned || '–' },
    { key: 'profit', label: 'Left', right: true, value: (row) => row.profit, cell: (row) => <span className="mo-num"><b className={row.profit < 0 ? 'low' : ''}>{exact(row.profit)}</b>{row.profitBefore !== undefined && row.profitBefore !== row.profit && <small>{signed(row.profit - row.profitBefore)} on before</small>}</span> },
    { key: 'share', label: 'Of ₹100 sales', right: true, value: (row) => (row.sales ? row.profit / row.sales : -9), cell: (row) => (row.sales ? exact((row.profit / row.sales) * 100) : '–') },
  ];
  return (
    <>
      <PageTitle title={label} about={about}><Tabs label="Time" options={DAYS} chosen={days} onChoose={setDays} />{may && <button className="plain" onClick={() => setTyping(true)}><Icon name="edit" />Your costs</button>}</PageTitle>
      {guessed && <div className="mo-note"><Note tone="warn" icon="edit" title="Some costs are our guesses">We count {rupees(costs.courier)} for the courier, {rupees(costs.cash)} for collecting cash, and 55% of the price for products without a cost of your own. {may && <button className="link" onClick={() => setTyping(true)}>Type your real costs</button>}</Note></div>}
      <div className="kpis mo-top">
        <Kpi label="Sales" change={<Change now={total.sales} before={before.sales} />}><Count value={total.sales} format={rupees} /></Kpi>
        <Kpi label="All costs" change={<Change now={spent} before={before.sales + before.fees - before.profit} good="down" />}><Count value={spent} format={rupees} /></Kpi>
        <Kpi label={total.profit < 0 ? 'Lost' : 'Left for you'} change={<Change now={total.profit} before={before.profit} />}><span className={total.profit < 0 ? 'low' : ''}><Count value={total.profit} format={exact} /></span></Kpi>
        <Kpi label="Left of every ₹100" change={<Change points now={share(total)} before={share(before)} />}>{exact(share(total))}</Kpi>
      </div>
      <Hundred parts={hundred} loss={total.profit < 0} />
      <div className="two wide">
        <section className="panel"><header><h2>From sales to what is left</h2><span className="muted">Last {days} days</span></header>
          <Waterfall costs label="From sales to what is left" rows={falls} />
          <p className="muted">Orders on their way count as if they arrive. {!costs.fixed && 'Rent and salaries are not in here yet. Add them under “Your costs”.'}</p>
        </section>
        <section className="panel"><header><h2>What would help most</h2></header>
          <ul className="mo-help">{help.map(({ id, count, rupees: amount }) => <li key={id}><b>{rupees(amount)}</b><div><strong>{HELP[id].title(count)}</strong><p>{HELP[id].about}</p><a href={`#/${HELP[id].link}`}>{HELP[id].go}</a></div></li>)}</ul>
          {!help.length && <p className="empty">Once you have orders, you see here what would leave you more.</p>}
          <p className="muted">What each step would have left you more in these {days} days, if everything else stayed the same.</p>
        </section>
      </div>
      <section className="panel table-panel mo-statement">
        <div className="tools"><h2>The full statement</h2><button className="small" onClick={() => saveCsv(`profit-${days}-days`, [['', `Last ${days} days`, `${days} days before`], ...steps.map(({ label: name, now, before: old }) => [name, now, old])])}><Icon name="download" />Download</button></div>
        <table className="table"><thead><tr><th>Line</th><th className="right">Last {days} days</th><th className="right">{days} days before</th><th className="right">Change</th></tr></thead>
          <tbody>{steps.map(({ id, label: name, now, before: old, note, total: whole }) => <tr key={id} className={whole ? 'whole' : ''}><td>{name}<small>{note}</small></td><td className="right" data-label={`Last ${days} days`}>{exact(now)}</td><td className="right" data-label="Before">{exact(old)}</td><td className="right" data-label="Change">{now === old ? '–' : signed(now - old)}</td></tr>)}</tbody></table>
      </section>
      <DataTable key={by} name={`money-${by}`} rows={rows} id={(row) => row.id} empty="No sales in this time."
        tools={<><Tabs label="Group" options={[['products', 'By product'], ['kinds', 'By kind'], ['cities', 'By city']]} chosen={by} onChoose={(value) => setBy(value as typeof by)} /><button className="small" onClick={() => saveCsv(`profit-by-${by}-${days}-days`, [['Name', by === 'cities' ? 'Orders' : 'Sold', 'Sales', 'Back', 'Left'], ...rows.map((row) => [row.name, row.orders ?? row.units, row.sales, row.returned, row.profit])])}><Icon name="download" />Download</button>{losing > 0 && <span className="low">{losing} {losing === 1 ? 'loses' : 'lose'} money</span>}</>}
        columns={columns} />
      <p className="samples">{by !== 'cities' && 'Costs of a parcel are shared between its products by price. '}Monthly costs are not in this table. {data.samples && 'Made-up sample orders are included.'}</p>
      {typing && <CostForm costs={costs} onClose={() => setTyping(false)} onSaved={() => { setTyping(false); reload(); }} />}
    </>
  );
}
