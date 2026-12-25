/** Where orders go, how well they arrive, and where they come back from. */

import { useCallback, useState } from 'react';
import { RETURN_COST } from '../../src/growth';
import { REASONS, type CityRow } from '../../src/parcels';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Bars, Note, Switch, usePeriod } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { Badge, Change, Drawer, go, Icon, Loading, PageTitle, rupees, Tabs, Thumb, toast } from './ui';
import './money.css';

type City = CityRow & { noCash: boolean };
interface Data { samples: boolean; rows: City[] }
interface Detail { city: string; products: { id: string; name: string; units: number; sales: number }[]; problems: { id: string; count: number }[]; pincodes: { pincode: string; orders: number; returned: number }[] }

const percent = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : '–');
const MEASURES: Record<string, { name: string; value: (row: City) => number; format: (value: number) => string; note: (row: City) => string }> = {
  sales: { name: 'Sales', value: (row) => row.sales, format: rupees, note: (row) => `${percent(row.share, 1)} of your sales` },
  orders: { name: 'Orders', value: (row) => row.orders, format: String, note: (row) => (row.orders === row.ordersBefore ? 'As many as before' : `${Math.abs(row.orders - row.ordersBefore)} ${row.orders > row.ordersBefore ? 'more' : 'fewer'} than before`) },
  first: { name: 'First try', value: (row) => (row.ended ? (row.firstTry / row.ended) * 100 : 0), format: (value) => `${Math.round(value)}%`, note: (row) => `${row.firstTry} of ${row.ended} finished parcels` },
  returned: { name: 'Came back', value: (row) => (row.ended ? (row.returned / row.ended) * 100 : 0), format: (value) => `${Math.round(value)}%`, note: (row) => `${row.returned} of ${row.ended} finished parcels` },
};

async function payFirst(city: string, on: boolean, reload: () => void) {
  try {
    await api(`ops/cities/${encodeURIComponent(city)}`, 'PUT', { noCash: on });
    toast(on ? `${city} is marked: pay before sending.` : `Cash on delivery is allowed in ${city} again.`);
    reload();
  } catch (problem) { toast((problem as Error).message, true); }
}

function CityPlan({ row, days, query, onClose, reload }: { row: City; days: number; query: string; onClose: () => void; reload: () => void }) {
  const { data, error } = useLive<Detail>(`ops/cities/${encodeURIComponent(row.city)}?${query}`);
  const may = useMe().can('PUT', '/cities/x');
  return (
    <Drawer title={row.city} onClose={onClose}>
      <div className="order">
        <p className="muted">{row.orders} orders and {rupees(row.sales)} in {days} days. {row.returned} came back.</p>
        <div className="next mo-switch"><span><b>Ask for payment first</b><p>{row.risky ? 'This city sends clearly more parcels back than the others. Shoppers who pay first rarely refuse a parcel.' : 'For cities where parcels often come back.'} Some shoppers may not order without cash on delivery.</p></span><Switch on={row.noCash} disabled={!may} label={`Payment first in ${row.city}`} onChange={(on) => payFirst(row.city, on, reload)} /></div>
        {!data ? <Loading error={error} /> : <>
          <section><h3>What this city buys</h3>{!data.products.length ? <p className="muted">Nothing in this time.</p> : <ul className="rows">{data.products.map((product) => <li key={product.id}><Thumb id={product.id} /><span>{product.name}<small>{product.units} sold</small></span><b>{rupees(product.sales)}</b></li>)}</ul>}</section>
          <section><h3>Why deliveries fail</h3>{data.problems.length ? <Bars rows={data.problems.map(({ id, count }) => ({ id, label: REASONS[id]?.name ?? 'No reason known', value: count, note: REASONS[id]?.help }))} /> : <p className="muted">{row.returned ? 'No reason known. Reasons are written down when a delivery is marked as failed.' : 'No failed delivery in this time.'}</p>}</section>
          <section><h3>Pincodes</h3>{data.pincodes.length ? <ul className="rows">{data.pincodes.map(({ pincode, orders, returned }) => <li key={pincode}><Icon name="pin" /><span>{pincode}</span><span className="muted">{returned ? `${returned} came back` : ''}</span><b>{orders} {orders === 1 ? 'order' : 'orders'}</b></li>)}</ul> : <p className="muted">No shopper from here typed a pincode yet.</p>}</section>
        </>}
      </div>
    </Drawer>
  );
}

/** `argument` is the city that is open. */
export function Cities({ argument }: { argument: string }) {
  const period = usePeriod();
  const { days } = period;
  const [measure, setMeasure] = useState('sales');
  const { data, error, reload } = useLive<Data>(`ops/cities?${period.query}`);
  const close = useCallback(() => go('cities'), []);
  const may = useMe().can('PUT', '/cities/x');
  if (!data) return <Loading error={error} />;
  const { rows } = data;
  const { name, value, format, note } = MEASURES[measure];
  const risky = rows.filter((row) => row.risky || row.noCash);
  const ranked = [...rows].filter((row) => row.orders).sort((a, b) => value(b) - value(a));
  const most = [...rows].filter((row) => row.returned > 1).sort((a, b) => b.returned / b.ended - a.returned / a.ended)[0];
  const open = rows.find(({ city }) => city === argument);
  const { label, about } = pageFor('cities');
  return (
    <>
      <PageTitle title={label} about={about}>{period.picker}</PageTitle>
      <div className="two wide">
        <section className="panel">
          <header><h2>{name} by city</h2><Tabs label="Show" options={Object.entries(MEASURES).map(([id, one]): [string, string] => [id, one.name])} chosen={measure} onChoose={setMeasure} /></header>
          <Bars format={format} rows={ranked.slice(0, 10).map((row) => ({ id: row.city, label: row.city, value: value(row), note: note(row), href: `#/cities/${encodeURIComponent(row.city)}`, tone: measure === 'returned' && row.risky ? 'bad' : 'calm' }))} />
          {!ranked.length && <p className="empty">No orders in this time. Choose more days.</p>}
          {ranked.length > 10 && <p className="muted">The first 10 of {ranked.length} cities. All of them are in the table.</p>}
        </section>
        <section className="panel">
          <header><h2>Where to ask for payment first</h2></header>
          {!risky.length && <p className="mo-calm"><b>Nothing to do.</b> No city sends clearly more parcels back than the others.{most && ` The highest share is in ${most.city}, ${most.returned} of ${most.ended}. With so few parcels, that can be chance.`}</p>}
          <ul className="rows">{risky.map((row) => (
            <li key={row.city}><span><a className="link" href={`#/cities/${encodeURIComponent(row.city)}`}>{row.city}</a><small>{row.returned} of {row.ended} came back ({percent(row.returned, row.ended)})</small></span><small>{row.noCash ? 'Payment first' : 'Cash allowed'}</small><Switch on={row.noCash} disabled={!may} label={`Payment first in ${row.city}`} onChange={(on) => payFirst(row.city, on, reload)} /></li>
          ))}</ul>
          <Note icon="idea">A parcel that comes back costs you about {rupees(RETURN_COST)}. Shoppers who pay before the parcel leaves rarely refuse it, but some will not order without cash on delivery.</Note>
        </section>
      </div>
      <DataTable name="cities" rows={rows} id={(row) => row.city} onOpen={(row) => go(`cities/${encodeURIComponent(row.city)}`)} empty="No orders in this time."
        tools={<><h2>All cities</h2><button className="small" onClick={() => saveCsv(`cities-${days}-days`, [['City', 'Orders', 'Sales', 'Share of sales %', 'Sales before', 'Finished', 'Delivered on first try', 'Failed at least once', 'Came back', 'Cancelled', 'Payment first'], ...rows.map((row) => [row.city, row.orders, row.sales, Math.round(row.share * 100), row.salesBefore, row.ended, row.firstTry, row.failed, row.returned, row.cancelled, row.noCash ? 'yes' : 'no'])])}><Icon name="download" />Download</button></>}
        columns={[
          { key: 'city', label: 'City', value: (row) => row.city, cell: (row) => <div className="cell mo-name"><div><a href={`#/cities/${encodeURIComponent(row.city)}`} onClick={(event) => event.stopPropagation()}>{row.city}</a>{row.noCash ? <Badge kind="packed">Payment first</Badge> : row.risky && <Badge kind="failed">Many come back</Badge>}</div></div> },
          { key: 'orders', label: 'Orders', right: true, value: (row) => row.orders, cell: (row) => row.orders },
          { key: 'sales', label: 'Sales', right: true, value: (row) => row.sales, cell: (row) => <><b>{rupees(row.sales)}</b><Change now={row.sales} before={row.salesBefore} /></> },
          { key: 'share', label: 'Share', right: true, value: (row) => row.share, cell: (row) => percent(row.share, 1) },
          { key: 'first', label: 'First try', right: true, value: (row) => row.firstTry / (row.ended || 1), cell: (row) => percent(row.firstTry, row.ended) },
          { key: 'failed', label: 'Failed once', right: true, value: (row) => row.failed, cell: (row) => row.failed || '–' },
          { key: 'returned', label: 'Came back', right: true, value: (row) => row.returned / (row.ended || 1), cell: (row) => (row.returned ? <span className={row.risky ? 'low' : ''}>{row.returned}<small>{percent(row.returned, row.ended)}</small></span> : '–') },
          { key: 'cancelled', label: 'Cancelled', right: true, value: (row) => row.cancelled, cell: (row) => row.cancelled || '–' },
        ]} />
      <p className="samples">Sales are compared with the {days} days before. Shares of parcels count only finished ones, not those on their way. {data.samples && 'Made-up sample orders are included.'}</p>
      {open && <CityPlan key={open.city} row={open} days={days} query={period.query} onClose={close} reload={reload} />}
    </>
  );
}
