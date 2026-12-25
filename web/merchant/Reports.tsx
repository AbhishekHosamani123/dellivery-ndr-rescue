/** Groups orders any way the merchant likes. */

import { useState } from 'react';
import { PRODUCTS, type Kind } from '../../src/catalogue';
import { GROUPINGS, type Grouping, type ReportRow } from '../../src/reports';
import { useLive } from './api';
import { DataTable, saveCsv, type Column } from './DataTable';
import { KIND } from './Overview';
import { DAYS, Icon, Loading, PageTitle, rupees, STATUS, Tabs } from './ui';

interface Report { by: Grouping; samples: boolean; rows: ReportRow[] }
type Measure = 'sales' | 'orders' | 'units' | 'profit' | 'returnRate';
const MEASURES: Record<Measure, string> = { sales: 'Sales', orders: 'Orders', units: 'Pieces', profit: 'Profit', returnRate: 'Return rate' };
const show = (key: Measure | 'average', value: number) => (key === 'returnRate' ? `${Math.round(value * 100)}%` : ['orders', 'units'].includes(key) ? value.toLocaleString('en-IN') : value < 0 ? `−${rupees(-value)}` : rupees(value));

export function Reports() {
  const [by, setBy] = useState<Grouping>('city');
  const [days, setDays] = useState('30');
  const [measure, setMeasure] = useState<Measure>('sales');
  const [filters, setFilters] = useState({ city: '', status: '', product: '' });
  const query = new URLSearchParams({ by, days, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) });
  const { data, error } = useLive<Report>(`ops/report?${query}`);
  const { data: cities } = useLive<Report>('ops/report?by=city&days=180');
  if (!data) return <Loading error={error} />;
  const name = (key: string) => (data.by === 'category' ? KIND[key as Kind] : data.by === 'status' ? STATUS[key as keyof typeof STATUS] : data.by === 'day' || data.by === 'week' ? `${data.by === 'week' ? 'Week from ' : ''}${new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : data.by === 'month' ? new Date(`${key}-15`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : key) ?? key;
  const inTime = ['day', 'week', 'month', 'weekday', 'hour'].includes(data.by);
  const bars = inTime ? data.rows : [...data.rows].sort((a, b) => b[measure] - a[measure]).slice(0, 12);
  const most = Math.max(0.0001, ...bars.map((row) => Math.abs(row[measure])));
  const select = (key: keyof typeof filters, label: string, options: [string, string][]) => <select aria-label={label} value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}><option value="">{label}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>;
  const column = (key: Measure | 'average', label: string): Column<ReportRow> => ({ key, label, right: true, value: (row) => row[key], cell: (row) => <span className={row[key] < 0 ? 'low' : ''}>{show(key, row[key])}</span> });
  return (
    <>
      <PageTitle title="Report builder" about="Group your orders any way you like, then download the table."><Tabs label="Time" options={[...DAYS, ['180', '180 days']]} chosen={days} onChoose={setDays} /></PageTitle>
      <section className="panel builder">
        <label>Group by<select value={by} onChange={(event) => setBy(event.target.value as Grouping)}>{Object.entries(GROUPINGS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
        <div><span>Only</span>{select('city', 'Every city', (cities?.rows ?? []).map(({ key }): [string, string] => [key, key]).sort())}{select('status', 'Every status', Object.entries(STATUS))}{select('product', 'Every product', PRODUCTS.map(({ id, name }) => [id, name]))}</div>
        <a className="plain" href="#/ai/money"><Icon name="spark" />Ask AI about it</a>
      </section>
      <section className="panel">
        <header><h2>{MEASURES[measure]} by {GROUPINGS[data.by].toLowerCase()}</h2><Tabs label="Show" options={Object.entries(MEASURES)} chosen={measure} onChoose={(value) => setMeasure(value as Measure)} /></header>
        <ul className={`report-bars ${bars.length > 31 ? 'scrolls' : ''}`}>{bars.map((row) => <li key={row.key}><span>{name(row.key)}</span><i><i className={row[measure] < 0 ? 'minus' : ''} style={{ width: `${(Math.abs(row[measure]) / most) * 100}%` }} /></i><b>{show(measure, row[measure])}</b></li>)}</ul>
        {!bars.length && <p className="empty">No orders fit. Choose a longer time or fewer filters.</p>}
        {!inTime && data.rows.length > 12 && <p className="muted">The first 12 of {data.rows.length}. All of them are in the table.</p>}
      </section>
      <DataTable name="report" rows={data.rows} id={(row) => row.key} empty="No orders fit."
        tools={<><h2>All rows</h2><button className="small" onClick={() => saveCsv(`report-by-${data.by}-${days}-days`, [[GROUPINGS[data.by], 'Orders', 'Pieces', 'Sales', 'Average order', 'Profit', 'Returned', 'Return rate %'], ...data.rows.map((row) => [name(row.key), row.orders, row.units, row.sales, row.average, row.profit, row.returned, Math.round(row.returnRate * 100)])])}><Icon name="download" />Download</button></>}
        columns={[{ key: 'key', label: GROUPINGS[data.by], value: (row) => row.key, cell: (row) => <b>{name(row.key)}</b> }, column('orders', 'Orders'), column('units', 'Pieces'), column('sales', 'Sales'), column('average', 'Average order'), column('profit', 'Profit'), column('returnRate', 'Return rate')]} />
      <p className="samples">Returned and cancelled orders bring no sales. {['product', 'category'].includes(data.by) && 'An order with several products counts once in each. '}{data.samples && 'Made-up sample orders are included.'}</p>
    </>
  );
}
