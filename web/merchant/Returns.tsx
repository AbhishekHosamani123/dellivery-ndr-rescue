/** Which parcels come back, what that costs, and what would save most. */

import { useState } from 'react';
import { RETURN_COST } from '../../src/growth';
import { REASONS, type returnsReport } from '../../src/parcels';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Bars, Empty } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { Change, Count, DAYS, Do, Icon, Kpi, Loading, PageTitle, rupees, Tabs, Thumb } from './ui';
import './money.css';

type Report = ReturnType<typeof returnsReport>;
type Named<Row> = Row & { name: string };
interface Data extends Omit<Report, 'products' | 'savings'> { products: Named<Report['products'][number]>[]; savings: Named<Report['savings'][number]>[]; before: Report['total']; noCash: string[]; samples: boolean }

const percent = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : '–');
const oneIn = (share: number) => (share ? `1 in ${Math.round(1 / share)}` : 'none');

/** One of the three steps that save most, with a button that does it. */
function Saving({ one, noCash, reload }: { one: Data['savings'][number]; noCash: string[]; reload: () => void }) {
  const may = useMe().can('PUT', '/cities/x');
  const text = {
    city: { title: `Ask for payment first in ${one.name}`, about: `${one.returned} of ${one.ended} parcels came back, ${oneIn(one.returned / one.ended)}. Elsewhere it is ${oneIn(one.others)}.` },
    product: { title: `Find out what is wrong with ${one.name}`, about: `${one.returned} of ${one.ended} parcels with it came back, ${oneIn(one.returned / one.ended)}. With your other products it is ${oneIn(one.others)}. Check its photos, sizes and text.` },
    reason: { title: REASONS[one.id]?.help ?? one.id, about: `${one.returned} ${one.returned === 1 ? 'parcel' : 'parcels'} came back because: ${REASONS[one.id]?.name.toLowerCase()}.` },
  }[one.kind];
  return (
    <li><b>{rupees(one.rupees)}</b><div><strong>{text.title}</strong><p>{text.about}</p>
      {one.kind === 'product' && <a href="#/products/writer">Improve its text</a>}
      {one.kind === 'reason' && <a href="#/deliveries">Open the rescue desk</a>}
      {one.kind === 'city' && (noCash.includes(one.id) ? <span className="muted">Done. Payment first is on.</span> : may && <Do className="small strong" action={async () => { await api(`ops/cities/${encodeURIComponent(one.id)}`, 'PUT', { noCash: true }); await reload(); }} done={`${one.id} is marked: pay before sending.`}>Payment first in {one.name}</Do>)}
    </div></li>
  );
}

export function Returns({ argument: _argument }: { argument: string }) {
  const [days, setDays] = useState('30');
  const { data, error, reload } = useLive<Data>(`ops/returns?days=${days}`);
  if (!data) return <Loading error={error} />;
  const { total, before, products, cities, reasons, savings } = data;
  const { label, about } = pageFor('returns');
  return (
    <>
      <PageTitle title={label} about={about}><Tabs label="Time" options={DAYS} chosen={days} onChoose={setDays} /></PageTitle>
      <div className="kpis">
        <Kpi label="Parcels that came back" change={<Change now={total.returned} before={before.returned} good="down" />}><Count value={total.returned} format={(value) => String(Math.round(value))} /><small className="mo-of">{percent(total.returned, total.ended)} of all finished</small></Kpi>
        <Kpi label="Paid for the way back" change={<small>{rupees(RETURN_COST)} for each parcel</small>}><Count value={total.courier} format={rupees} /></Kpi>
        <Kpi label="Sales that are gone" change={<Change now={total.sales} before={before.sales} good="down" />}><Count value={total.sales} format={rupees} /></Kpi>
        <Kpi label="Missing from your profit" change={<Change now={total.loss} before={before.loss} good="down" />}><span className={total.loss ? 'low' : ''}><Count value={total.loss} format={rupees} /></span></Kpi>
      </div>
      {!total.returned ? <section className="panel"><Empty icon="check" title="No parcel came back">Nothing to do in these {days} days. Choose more days to look further back.</Empty></section> : <>
        <section className="panel">
          <header><h2>What would have saved most</h2><span className="muted">In these {days} days</span></header>
          <ul className="mo-help mo-three">{savings.map((one) => <Saving key={one.kind + one.id} one={one} noCash={data.noCash} reload={reload} />)}</ul>
          {!savings.length && <p className="empty">The few returns are spread evenly. No city, product or reason stands out. Choose more days to see more.</p>}
          <p className="muted">How we count: what you would have kept if this city or product sent back as few parcels as the others. One parcel can count in two steps.</p>
        </section>
        <div className="two">
          <section className="panel"><header><h2>By city</h2><a href="#/cities">All cities</a></header>
            <Bars format={rupees} rows={cities.slice(0, 8).map((one) => ({ id: one.id, label: one.id, value: one.loss, href: `#/cities/${encodeURIComponent(one.id)}`, note: `${one.returned} of ${one.ended} came back, ${percent(one.returned, one.ended)}` }))} />
          </section>
          <section className="panel"><header><h2>By reason</h2></header>
            <Bars format={rupees} rows={reasons.map((one) => ({ id: one.id || 'none', label: REASONS[one.id]?.name ?? 'No reason known', value: one.loss, note: `${one.returned} ${one.returned === 1 ? 'parcel' : 'parcels'}${REASONS[one.id] ? `. ${REASONS[one.id].help}` : ''}` }))} />
            {reasons.some(({ id }) => !id) && <p className="muted mo-gap">A reason is written down when you mark a delivery as failed. {data.samples && 'Sample orders have none.'}</p>}
          </section>
        </div>
        <DataTable name="returns" rows={products} id={(row) => row.id} empty="No product came back."
          tools={<><h2>By product</h2><button className="small" onClick={() => saveCsv(`returns-${days}-days`, [['Product', 'Finished parcels', 'Came back', 'Share %', 'Missing from your profit'], ...products.map((row) => [row.name, row.ended, row.returned, Math.round((row.returned / row.ended) * 100), row.loss])])}><Icon name="download" />Download</button></>}
          columns={[
            { key: 'name', label: 'Product', value: (row) => row.name, cell: (row) => <div className="cell"><Thumb id={row.id} /><b>{row.name}</b></div> },
            { key: 'ended', label: 'Finished parcels', right: true, value: (row) => row.ended, cell: (row) => row.ended },
            { key: 'returned', label: 'Came back', right: true, value: (row) => row.returned, cell: (row) => row.returned },
            { key: 'share', label: 'Share', right: true, value: (row) => row.returned / row.ended, cell: (row) => percent(row.returned, row.ended) },
            { key: 'loss', label: 'Missing from your profit', right: true, value: (row) => row.loss, cell: (row) => <b>{rupees(row.loss)}</b> },
          ]} />
      </>}
      <p className="samples">“Missing from your profit” is {rupees(RETURN_COST)} for each parcel, plus what you would have earned if the shopper had kept it. The products themselves are back in your stock. {data.samples && 'Made-up sample orders are included.'}</p>
    </>
  );
}
