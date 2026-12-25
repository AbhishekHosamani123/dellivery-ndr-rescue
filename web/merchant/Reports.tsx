/** Groups orders any way the merchant likes, for any days. */

import { useState } from 'react';
import { PRODUCTS, type Kind } from '../../src/catalogue';
import { istDate } from '../../src/dates';
import { GROUPINGS, type Grouping, type ReportRow } from '../../src/reports';
import { useLive } from './api';
import { DataTable, saveCsv, type Column } from './DataTable';
import { Bars, LineChart, RangePicker } from './kit';
import { KIND } from './Overview';
import { addDays, daysIn, quickRanges, rangeText } from './ranges';
import { askAi, Icon, Loading, PageTitle, rupees, shortRupees, STATUS, Tabs } from './ui';

interface Report { by: Grouping; samples: boolean; rows: ReportRow[] }
type Measure = 'sales' | 'orders' | 'units' | 'profit' | 'returnRate';
const MEASURES: Record<Measure, string> = { sales: 'Sales', orders: 'Orders', units: 'Pieces', profit: 'Profit', returnRate: 'Return rate' };
const LONGEST = 180;
const MOST_BARS = 12;
const show = (key: Measure | 'average', value: number) => (key === 'returnRate' ? `${Math.round(value * 100)}%` : ['orders', 'units'].includes(key) ? Math.round(value).toLocaleString('en-IN') : rupees(value));
const date = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', options);

/** The name of a row, as it stands in the table. */
function nameOf(by: Grouping, key: string): string {
  switch (by) {
    case 'category': return KIND[key as Kind] ?? key;
    case 'status': return STATUS[key as keyof typeof STATUS];
    case 'day': return date(key, { day: 'numeric', month: 'short', year: 'numeric' });
    case 'week': return `Week from ${date(key, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    case 'month': return date(`${key}-15`, { month: 'long', year: 'numeric' });
    default: return key;
  }
}
const stepName = (by: Grouping, key: string) => (by === 'month' ? date(`${key}-15`, { month: 'short', year: '2-digit' }) : date(key, { day: 'numeric', month: 'short' }));

export function Reports() {
  const today = istDate(Date.now());
  const [by, setBy] = useState<Grouping>('city');
  const [range, setRange] = useState(() => quickRanges(today).find(([name]) => name === 'Last 30 days')![1]);
  const [measure, setMeasure] = useState<Measure>('sales');
  const [filters, setFilters] = useState({ city: '', status: '', product: '' });
  const query = new URLSearchParams({ by, days: String(daysIn({ from: range.from, to: today })), ...(range.to < today && { to: range.to }), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) });
  const { data, error } = useLive<Report>(`ops/report?${query}`);
  const { data: cities } = useLive<Report>(`ops/report?by=city&days=${LONGEST}`);
  if (!data) return <Loading error={error} />;

  const { rows } = data;
  const overTime = data.by === 'day' || data.by === 'week' || data.by === 'month';
  const inOrder = overTime || data.by === 'weekday' || data.by === 'hour';
  // A day without orders has no row, but the line must show it as zero.
  const found = new Map(rows.map((row) => [row.key, row[measure]]));
  const steps = data.by === 'day' ? Array.from({ length: daysIn(range) }, (_, index) => addDays(range.from, index)) : rows.map(({ key }) => key);
  const bars = inOrder ? rows : [...rows].sort((a, b) => b[measure] - a[measure]).slice(0, MOST_BARS);
  const title = `${MEASURES[measure]} by ${GROUPINGS[data.by].toLowerCase()}`;
  const select = (key: keyof typeof filters, label: string, options: [string, string][]) => <select aria-label={label} value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}><option value="">{label}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>;
  const column = (key: Measure | 'average', label: string): Column<ReportRow> => ({ key, label, right: true, value: (row) => row[key], cell: (row) => <span className={row[key] < 0 ? 'low' : ''}>{show(key, row[key])}</span> });
  return (
    <>
      <PageTitle title="Report builder" about="Group your orders any way you like, then download the table."><RangePicker value={range} onChange={setRange} back={LONGEST} /></PageTitle>
      <section className="panel builder">
        <label>Group by<select value={by} onChange={(event) => setBy(event.target.value as Grouping)}>{Object.entries(GROUPINGS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
        <div><span>Only</span>{select('city', 'Every city', (cities?.rows ?? []).map(({ key }): [string, string] => [key, key]).sort())}{select('status', 'Every status', Object.entries(STATUS))}{select('product', 'Every product', PRODUCTS.map(({ id, name }) => [id, name]))}</div>
        <button className="plain" onClick={() => askAi(`Look at my ${title.toLowerCase()}, ${rangeText(range, today).toLowerCase()}. What stands out, and what should I do?`)}><Icon name="spark" />Ask AI about it</button>
      </section>
      <section className="panel report">
        <header><h2>{title}</h2><Tabs label="Show" options={Object.entries(MEASURES)} chosen={measure} onChoose={(value) => setMeasure(value as Measure)} /></header>
        {!rows.length ? <div className="nothing"><Icon name="chart" /><b>No orders fit</b><p>Choose more days or fewer filters.</p></div>
          : overTime ? <LineChart points={steps.map((key) => ({ label: stepName(data.by, key), value: found.get(key) ?? 0, soFar: key === today }))} name={MEASURES[measure]} step={data.by} format={(value) => show(measure, value)} short={['sales', 'profit'].includes(measure) ? shortRupees : undefined} good={measure === 'returnRate' ? 'down' : 'up'} />
            : <Bars rows={bars.map((row) => ({ id: row.key, label: nameOf(data.by, row.key), value: row[measure], tone: row[measure] < 0 ? 'bad' : 'calm' }))} format={(value) => show(measure, value)} />}
        {!inOrder && rows.length > MOST_BARS && <p className="muted">The first {MOST_BARS} of {rows.length}. All of them are in the table.</p>}
      </section>
      <DataTable name="report" rows={rows} id={(row) => row.key} empty="No orders fit."
        tools={<><h2>All rows</h2><button className="small" onClick={() => saveCsv(`report-by-${data.by}-${range.from}-to-${range.to}`, [[GROUPINGS[data.by], 'Orders', 'Pieces', 'Sales', 'Average order', 'Profit', 'Returned', 'Return rate %'], ...rows.map((row) => [nameOf(data.by, row.key), row.orders, row.units, row.sales, row.average, row.profit, row.returned, Math.round(row.returnRate * 100)])])}><Icon name="download" />Download</button></>}
        columns={[{ key: 'key', label: GROUPINGS[data.by], value: (row) => row.key, cell: (row) => <b>{nameOf(data.by, row.key)}</b> }, column('orders', 'Orders'), column('units', 'Pieces'), column('sales', 'Sales'), column('average', 'Average order'), column('profit', 'Profit'), column('returnRate', 'Return rate')]} />
      <p className="samples">Returned and cancelled orders bring no sales. Profit is an estimate from your cost prices. {['product', 'category'].includes(data.by) && 'An order with several products counts once in each. '}{data.samples && 'Made-up sample orders are included.'}</p>
    </>
  );
}
