/** What to order, how much, and by which day. */

import { useCallback, useState } from 'react';
import { istDate } from '../../src/dates';
import { NEEDS, RULE, SEEN_DAYS, type Need, type StockRow } from '../../src/restock';
import { api, useLive } from './api';
import { DataTable, saveCsv } from './DataTable';
import { Field, Hero, Modal, Note } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { OrderList } from './OrderList';
import { MiniRun, RunDown } from './RunDown';
import { dayName } from './SalesChart';
import { Lasts, pace } from './StockOverview';
import { Badge, Do, Drawer, go, Icon, Loading, rupees, Tabs, Thumb } from './ui';

interface Coming { id: number; at: number; product: string; name: string; pieces: number; due: string }
interface Data { samples: boolean; today: string; cover: number; week: number[]; rows: StockRow[]; check: { expected: number; sold: number; inside: number; products: number } | null; coming: Coming[] }

const COVERS: [string, string][] = [['30', '30 days'], ['45', '45 days'], ['60', '60 days'], ['90', '90 days']];
const RANK: Record<Need, number> = { now: 0, soon: 1, enough: 2, much: 3 };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const daysTo = (today: string, date: string) => (Date.parse(date) - Date.parse(today)) / 86_400_000;
const count = (number: number, one: string) => `${number} ${number === 1 ? one : `${one}s`}`;

/** Asks how many pieces really came, because that is not always what was ordered. */
function Arrival({ order, onClose, onDone }: { order: Coming; onClose: () => void; onDone: () => void }) {
  const [pieces, setPieces] = useState(String(order.pieces));
  return (
    <Modal title={`${order.name} arrived`} onClose={onClose} footer={<Do className="main" action={async () => { await api(`ops/stock/orders/${order.id}/arrived`, 'POST', { pieces: Number(pieces) }); onDone(); }} done={`${pieces} pieces are in your stock now.`}>Add to stock</Do>}>
      <Field label="How many pieces came?" hint={`You ordered ${order.pieces}. The shop can sell them at once.`}><input type="number" min="1" max="10000" inputMode="numeric" value={pieces} onChange={(event) => setPieces(event.target.value)} /></Field>
    </Modal>
  );
}

/** One product: its chart, what we expect, and how long the supplier needs. */
function ProductPlan({ row, data, onClose, onOrder, reload }: { row: StockRow; data: Data; onClose: () => void; onOrder: () => void; reload: () => void }) {
  const [lead, setLead] = useState(String(row.lead));
  const [safety, setSafety] = useState(String(row.safety));
  const [all, setAll] = useState(false);
  const { can } = useMe();
  const may = can('PUT', '/stock/plan/x');
  const { today, cover, week } = data;
  const trend = Math.round((row.trend - 1) * 100);
  const between = row.early !== null && !row.coming.length && row.stock > 0 ? `Between ${row.early} and ${row.late === null ? 'more than 365' : row.late} days` : '';
  return (
    <Drawer title={row.name} onClose={onClose}>
      <div className="order">
        <div className="next"><p><b>{row.pieces ? `Order ${count(row.pieces, 'piece')} by ${row.by === today ? 'today' : dayName(row.by!)}.` : row.need === 'much' ? 'Do not order more for now.' : row.perDay ? 'You have enough for now.' : 'Nobody bought it in 8 weeks, so there is nothing to count with.'}</b></p>
          <p>{row.pieces ? `Together with the ${row.stock} you have, this lasts until ${cover} days after it arrives.${can('GET', '/money') ? ` It costs you ${rupees(row.pieces * row.cost)}.` : ''}` : row.by ? `Look again before ${dayName(row.by)}.` : ''}{row.risk > 0 && ` Even then you lose about ${rupees(row.risk)} of sales until it arrives.`}</p>
          {row.pieces > 0 && may && <div><button className="main" onClick={onOrder}>Make the order</button></div>}
        </div>
        <section><h3>The next 60 days</h3><RunDown row={row} week={week} today={today} cover={cover} /></section>
        <section><h3>What we expect</h3>
          <dl className="sums st-facts">
            <dt>In stock</dt><dd>{row.stock}{row.coming.length > 0 && `, and ${row.coming.reduce((sum, { pieces }) => sum + pieces, 0)} on the way`}</dd>
            <dt>Sells</dt><dd>{pace(row.perDay)}</dd>
            <dt>Sold in the last 8 weeks</dt><dd>{row.seen}</dd>
            <dt>Last 4 weeks against the 4 before</dt><dd>{trend ? `${trend > 0 ? '+' : '−'}${Math.abs(trend)}%` : 'The same'}</dd>
            <dt>Lasts</dt><dd>{row.stock ? (row.days === null ? 'More than a year' : count(row.days, 'day')) : 'Sold out'}{between && <small>{between}</small>}</dd>
            <dt>In the next {cover} days</dt><dd>About {row.sells.expected}<small>Between {row.sells.low} and {row.sells.high}</small></dd>
          </dl>
        </section>
        <section><h3>Your supplier</h3>
          {!row.known && <Note tone="warn" icon="edit">These days are our guess. Type the real ones, and the dates above move with them.</Note>}
          <div className="st-rule">
            <Field label="Days until it arrives"><input type="number" min="0" max="120" inputMode="numeric" value={lead} disabled={!may} onChange={(event) => setLead(event.target.value)} /></Field>
            <Field label="Extra days to be safe"><input type="number" min="0" max="60" inputMode="numeric" value={safety} disabled={!may} onChange={(event) => setSafety(event.target.value)} /></Field>
          </div>
          {may && <><label className="st-all"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />Use these days for all products</label>
            <Do className="plain" action={async () => { await api(`ops/stock/plan/${encodeURIComponent(row.id)}`, 'PUT', { lead: Number(lead), safety: Number(safety), all }); reload(); }} done="Saved. The dates are new.">Save</Do></>}
        </section>
      </div>
    </Drawer>
  );
}

export function StockPlan() {
  const [cover, setCover] = useState('45');
  const [group, setGroup] = useState('');
  const [chosen, setChosen] = useState(new Set<string>());
  const [ordering, setOrdering] = useState<StockRow[] | null>(null);
  const [arrival, setArrival] = useState<Coming | null>(null);
  const { data, error, reload } = useLive<Data>(`ops/stock/plan?days=${cover}`);
  const close = useCallback(() => go('stock/plan'), []);
  const { can } = useMe();
  const [may, costs] = [can('POST', '/stock/orders'), can('GET', '/money')]; // The order team gets the plan without what it costs.
  if (!data) return <Loading error={error} />;
  const { today, week, check, coming } = data;
  const all = [...data.rows].sort((a, b) => RANK[a.need] - RANK[b.need] || (a.by ?? '9').localeCompare(b.by ?? '9') || b.risk - a.risk);
  const rows = all.filter(({ need }) => !group || need === group);
  const inGroup = (need: Need) => data.rows.filter((row) => row.need === need);
  const toOrder = [...inGroup('now'), ...inGroup('soon')];
  const pieces = toOrder.reduce((sum, row) => sum + row.pieces, 0);
  const nextDay = all.find(({ need }) => need === 'soon')?.by;
  // The page's address can go on with a product. Then its plan is open beside the table.
  const open = data.rows.find(({ id }) => id === decodeURIComponent(location.hash).split('#/stock/plan/')[1]);
  const { label, about } = pageFor('stock/plan');
  const busiest = Math.max(...week);
  return (
    <>
      <Hero icon="truck" title={label} about={about} tiles={[
        { label: 'Order now', value: inGroup('now').length, note: inGroup('now').length ? 'Or they sell out before new stock comes' : 'Nothing is late', tone: inGroup('now').length ? 'bad' : 'good' },
        { label: 'Order in the next 14 days', value: inGroup('soon').length, note: nextDay ? `The first by ${dayName(nextDay)}` : 'Nothing to plan', tone: nextDay ? 'warn' : 'calm' },
        costs ? { label: 'What these orders cost', value: rupees(toOrder.reduce((sum, { pieces, cost }) => sum + pieces * cost, 0)), note: pieces ? `${pieces} pieces for ${cover} days` : 'Nothing to order now' } : { label: 'Pieces to order', value: pieces, note: `For ${cover} days` },
        { label: 'On the way', value: `${coming.reduce((sum, { pieces }) => sum + pieces, 0)} pieces`, note: coming[0] ? `The next on ${dayName(coming[0].due)}` : 'No open orders' },
      ]}>{toOrder.length > 0 && may && <button className="main" onClick={() => setOrdering(toOrder)}>Order all {toOrder.length}</button>}</Hero>
      {coming.length > 0 && (
        <section className="panel"><header><h2>On the way</h2></header>
          <ul className="rows">
            {coming.map((order) => { const wait = daysTo(today, order.due); return (
              <li key={order.id}><Thumb id={order.product} /><span><b>{order.name}</b><small>{count(order.pieces, 'piece')}, ordered {dayName(istDate(order.at))}</small></span>
                <span className={wait < 0 ? 'low' : 'muted'}>{wait < 0 ? `${count(-wait, 'day')} late` : wait ? `Expected ${dayName(order.due)}` : 'Expected today'}</span>
                {may && <div className="buttons"><button className="small strong" onClick={() => setArrival(order)}>Arrived</button><Do className="small" action={async () => { await api(`ops/stock/orders/${order.id}`, 'DELETE'); await reload(); }} done="The order is cancelled here. Please tell your supplier too.">Cancel</Do></div>}</li>
            ); })}
          </ul>
        </section>
      )}
      {may && data.rows.some(({ known }) => !known) && <div className="st-note"><Note tone="warn" icon="edit" title="How many days does your supplier need?">We count {RULE.lead} days until new stock arrives, and {RULE.safety} more to be safe. That is our guess. {all[0] && <a href={`#/stock/plan/${all[0].id}`}>Type the real days</a>}, for one product or for all.</Note></div>}
      <DataTable name="restock" rows={rows} id={(row) => row.id} onOpen={(row) => go(`stock/plan/${row.id}`)} chosen={may ? chosen : undefined} onChosen={may ? setChosen : undefined} empty="No product is in this group."
        tools={<>
          <Tabs label="Group" options={[['', 'All', data.rows.length], ...(Object.keys(NEEDS) as Need[]).map((need): [string, string, number] => [need, NEEDS[need].name, inGroup(need).length])]} chosen={group} onChoose={setGroup} />
          <label className="st-cover">New stock should last<select value={cover} onChange={(event) => setCover(event.target.value)}>{COVERS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          <button className="small" onClick={() => saveCsv('restock-plan', [['Product', 'Group', 'In stock', 'On the way', 'Pieces a day', 'Days it lasts', 'Order by', 'Pieces to order', 'Supplier days', 'Safety days', ...(costs ? ['Cost'] : [])], ...rows.map((row) => [row.name, NEEDS[row.need].name, row.stock, row.coming.reduce((sum, { pieces }) => sum + pieces, 0), row.perDay.toFixed(2), row.days ?? 'more than 365', row.pieces ? row.by! : '', row.pieces, row.lead, row.safety, ...(costs ? [row.pieces * row.cost] : [])])])}><Icon name="download" />Download</button>
        </>}
        columns={[
          { key: 'name', label: 'Product', value: (row) => row.name, cell: (row) => <div className="cell"><Thumb id={row.id} /><div><a href={`#/stock/plan/${row.id}`} onClick={(event) => event.stopPropagation()}>{row.name}</a><small>{row.stock} in stock{row.coming.length > 0 && `, ${row.coming.reduce((sum, { pieces }) => sum + pieces, 0)} on the way`}</small></div></div> },
          { key: 'chart', label: 'Next 60 days', cell: (row) => <MiniRun row={row} week={week} today={today} /> },
          { key: 'days', label: 'Lasts', value: (row) => (row.stock ? row.days ?? 9999 : -1), cell: (row) => <Lasts row={row} /> },
          { key: 'by', label: 'Order by', value: (row) => `${RANK[row.need]}${row.by}`, cell: (row) => (row.pieces ? <Badge kind={row.need === 'now' ? 'failed' : 'needs_ops'}>{row.by === today ? 'Today' : dayName(row.by!)}</Badge> : <span className="muted">{NEEDS[row.need].name}</span>) },
          { key: 'pieces', label: 'Order', right: true, value: (row) => row.pieces, cell: (row) => (row.pieces ? <b className="st-num">{count(row.pieces, 'piece')}</b> : '–') },
          ...(costs ? [{ key: 'cost', label: 'Cost', right: true, value: (row: StockRow) => row.pieces * row.cost, cell: (row: StockRow) => (row.pieces ? rupees(row.pieces * row.cost) : '–') }] : []),
          { key: 'sells', label: `Will sell in ${cover} days`, right: true, value: (row) => row.sells.expected, cell: (row) => <span className="st-num">About {row.sells.expected}<small>{row.sells.low} to {row.sells.high}</small></span> },
          { key: 'supplier', label: 'Supplier needs', right: true, value: (row) => row.lead, cell: (row) => <span className="st-num">{count(row.lead, 'day')}</span> },
        ]} />
      <section className="panel st-how">
        <header><h2>How we work this out</h2></header>
        <div className="two">
          <ol>
            <li>We count the pieces sold in the last {SEEN_DAYS} days, only on days with stock.</li>
            <li>When the last 4 weeks were better or worse than the 4 before, we follow, but by 30% at most.</li>
            <li>We spread it over the week. Busy days come from all your sales.</li>
            <li>The last day to order is the day it sells out, minus the days your supplier needs, minus the days to be safe.</li>
          </ol>
          <div>
            <div className="st-week" role="img" aria-label={`Sales by weekday against an average day: ${week.map((factor, index) => `${WEEKDAYS[index]} ${Math.round(factor * 100)}%`).join(', ')}`}>{week.map((factor, index) => <span key={index}><b>{factor > 1 ? '+' : factor < 1 ? '−' : ''}{Math.abs(Math.round((factor - 1) * 100))}%</b><i style={{ height: `${(factor / busiest) * 64}px` }} />{WEEKDAYS[index]}</span>)}</div>
            <p className="muted">Each weekday against an average day.</p>
          </div>
        </div>
        {check ? <Note icon="check" title="Did it work before?">Four weeks ago, the same way of counting expected {check.expected} pieces until today. You sold {check.sold}. For {check.inside} of {check.products} products the real number was inside our range.</Note>
          : <Note icon="clock">Your shop is younger than 12 weeks, so we cannot check these estimates against older ones yet.</Note>}
      </section>
      <p className="samples">In the small charts, the yellow mark is the last day to order, and a red line means sold out. All of this is an estimate. {data.samples && 'Made-up sample orders are included.'}</p>
      <div className={`bulk ${chosen.size ? 'is-open' : ''}`} role="toolbar" aria-label="Chosen products"><b>{count(chosen.size, 'product')} chosen</b><button className="small strong" onClick={() => setOrdering(all.filter(({ id }) => chosen.has(id)))}>Make the order</button><button className="round" aria-label="Choose none" onClick={() => setChosen(new Set())}><Icon name="close" /></button></div>
      {open && <ProductPlan key={open.id} row={open} data={data} reload={reload} onClose={close} onOrder={() => setOrdering([open])} />}
      {ordering && <OrderList rows={ordering} onClose={() => setOrdering(null)} onDone={() => { setOrdering(null); setChosen(new Set()); reload(); }} />}
      {arrival && <Arrival order={arrival} onClose={() => setArrival(null)} onDone={() => { setArrival(null); reload(); }} />}
    </>
  );
}
