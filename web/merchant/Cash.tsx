/** Cash that customers paid at the door, and that the courier still has to pay to the shop. */

import { useState, type FormEvent } from 'react';
import type { PayoutDay, PayoutState } from '../../src/payouts';
import { api, useLive } from './api';
import './cash.css';
import { DataTable, saveCsv } from './DataTable';
import { Bars, Empty, Field, Hero, Note } from './kit';
import { useMe } from './me';
import { Badge, Count, Do, Drawer, Icon, Loading, rupees, Tabs, toast } from './ui';

interface Overview { wait: number; days: PayoutDay[]; samples: boolean; totals: Record<'waiting' | 'due' | 'late' | 'missing' | 'received', number> }
interface Day { orders: { id: string; city: string; total: number; awb: string | null }[]; likely: string[] }

const STATES: Record<PayoutState, [text: string, badge: string]> = {
  soon: ['On its way', 'shipped'], due: ['Expected now', 'new'], late: ['Late', 'failed'], short: ['Some is missing', 'needs_ops'], paid: ['Arrived', 'delivered'],
};
const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export function Cash() {
  const { data, error, reload } = useLive<Overview>('ops/cash');
  const mayChange = useMe().can('PUT', '/cash');
  const [show, setShow] = useState('open');
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <Loading error={error} />;
  const { wait, days, totals, samples } = data;
  const lists = { open: days.filter(({ state }) => ['soon', 'due', 'late'].includes(state)), short: days.filter(({ state }) => state === 'short'), paid: days.filter(({ state }) => state === 'paid') };
  const rows = lists[show as keyof typeof lists];
  const chosen = days.find(({ day }) => day === open);
  const arriving = new Map<string, number>();
  for (const { due, collected } of [...lists.open].reverse()) arriving.set(due, (arriving.get(due) ?? 0) + collected);

  return (
    <>
      <Hero icon="money" title="Cash from the courier" about="Customers pay the courier at the door, and the courier pays you some days later. Here you see what is still to come, and what is missing."
        tiles={[
          { label: 'Still with the courier', value: <Count value={totals.waiting} format={rupees} />, note: 'Delivered, not paid to you yet' },
          { label: 'Should have arrived', value: <Count value={totals.due} format={rupees} />, tone: totals.late ? 'bad' : totals.due ? 'warn' : 'good', note: totals.late ? `${rupees(totals.late)} is over 2 days late` : 'Nothing is late' },
          { label: 'Missing', value: <Count value={totals.missing} format={rupees} />, tone: totals.missing ? 'bad' : 'good', note: 'Less arrived than was collected' },
          { label: 'Arrived in 60 days', value: <Count value={totals.received} format={rupees} />, tone: 'good' },
        ]} />

      {arriving.size > 0 && (
        <section className="panel">
          <header><h2>What arrives when</h2>{mayChange ? <Wait key={wait} days={wait} onSaved={reload} /> : <span className="muted">The courier pays after {wait} days</span>}</header>
          <Bars rows={[...arriving].map(([due, value]) => ({ id: due, label: dayName(due), value }))} format={rupees} />
        </section>
      )}

      <DataTable name="cash" rows={rows} id={(one) => one.day} onOpen={(one) => setOpen(one.day)} empty={show === 'short' ? 'Nothing is missing.' : 'No days here.'}
        tools={<>
          <Tabs label="Payments" options={[['open', 'To come', lists.open.length], ['short', 'Missing', lists.short.length], ['paid', 'Arrived', lists.paid.length]]} chosen={show} onChoose={setShow} />
          <button className="small" onClick={() => saveCsv(`cash-${show}`, [['Delivered on', 'Parcels', 'Collected', 'Expected by', 'State', 'Arrived', 'Missing'], ...rows.map((one) => [one.day, one.orders, one.collected, one.due, STATES[one.state][0], one.received ?? '', one.missing])])}><Icon name="download" />Download</button>
        </>}
        columns={[
          { key: 'day', label: 'Delivered on', value: (one) => one.day, cell: (one) => <b>{dayName(one.day)}</b> },
          { key: 'orders', label: 'Parcels', right: true, value: (one) => one.orders, cell: (one) => one.orders },
          { key: 'collected', label: 'Collected', right: true, value: (one) => one.collected, cell: (one) => rupees(one.collected) },
          { key: 'due', label: 'Expected by', value: (one) => one.due, cell: (one) => dayName(one.due) },
          { key: 'state', label: 'State', value: (one) => one.state, cell: (one) => <Badge kind={STATES[one.state][1]}>{one.missing ? `${rupees(one.missing)} missing` : STATES[one.state][0]}</Badge> },
          { key: 'act', label: '', right: true, cell: (one) => <button className="small" onClick={(event) => { event.stopPropagation(); setOpen(one.day); }}>{mayChange && one.received === null ? 'Money arrived' : 'Open'}</button> },
        ]} />
      {samples && <p className="muted">Days with only made-up sample orders are shown as paid on time, except a few.</p>}
      {chosen && <DayDrawer day={chosen} mayChange={mayChange} onClose={() => setOpen(null)} onSaved={reload} />}
    </>
  );
}

/** How many days this courier takes. Every courier contract is different. */
function Wait({ days, onSaved }: { days: number; onSaved: () => void }) {
  const [text, setText] = useState(String(days));
  const save = async () => {
    if (Number(text) === days) return;
    try {
      await api('ops/cash', 'PUT', { wait: Number(text) });
      onSaved();
    } catch (problem) {
      toast((problem as Error).message, true);
      setText(String(days));
    }
  };
  return <label className="cash-wait">The courier pays after<input type="number" min="1" max="30" value={text} onChange={(event) => setText(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === 'Enter' && save()} />days</label>;
}

function DayDrawer({ day: { day, collected, received, missing, sample, due }, mayChange, onClose, onSaved }: { day: PayoutDay; mayChange: boolean; onClose: () => void; onSaved: () => void }) {
  const { data, error, reload } = useLive<Day>(`ops/cash/${day}`);
  const [amount, setAmount] = useState(String(received ?? collected));
  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api(`ops/cash/${day}`, 'POST', { amount: Number(amount) });
      toast(Number(amount) < collected ? `${rupees(collected - Number(amount))} is missing. Look below.` : 'Saved. The full amount arrived.');
      onSaved();
      reload();
    } catch (problem) {
      toast((problem as Error).message, true);
    }
  };
  const message = `Hello, the cash on delivery payment for parcels delivered on ${dayName(day)} is short by ${rupees(missing)}. We expected ${rupees(collected)} and got ${rupees(received ?? 0)}.${data?.likely.length ? ` Please check ${data.likely.join(' and ')}.` : ''} Please send the missing amount, or the list of parcels you paid for.`;
  return (
    <Drawer title={`Delivered on ${dayName(day)}`} onClose={onClose}>
      <div className="cash-day">
        <dl><div><dt>Collected at the door</dt><dd>{rupees(collected)}</dd></div><div><dt>Expected by</dt><dd>{dayName(due)}</dd></div></dl>
        {sample ? <Note>These are made-up sample orders, so there is nothing to write down here.</Note> : !mayChange ? <p className="muted">{received === null ? 'Not written down as arrived yet.' : `${rupees(received)} arrived.`}</p> : (
          <form onSubmit={save}>
            <Field label="How much did the courier pay you for this day?" hint="In whole rupees, as your bank shows it"><input type="number" min="0" required value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
            <div className="buttons"><button className="main">Save</button>{received !== null && <Do className="plain" action={async () => { await api(`ops/cash/${day}`, 'DELETE'); setAmount(String(collected)); onSaved(); }} done="Taken back.">Not arrived yet</Do>}</div>
          </form>
        )}
        {missing > 0 && data && (
          <Note tone="warn" icon="alert" title={`${rupees(missing)} is missing`}>
            <p>{data.likely.length ? `${data.likely.join(' and ')} ${data.likely.length > 1 ? 'add up to' : 'has'} exactly this amount. Ask the courier about ${data.likely.length > 1 ? 'them' : 'it'} first.` : 'No order has exactly this amount. Ask the courier for the list of parcels in this payment.'}</p>
            <button className="small" onClick={() => navigator.clipboard.writeText(message).then(() => toast('Message copied.'))}><Icon name="copy" />Copy a message for the courier</button>
          </Note>
        )}
        <h3>Parcels of this day</h3>
        {data ? data.orders.length ? <ul className="rows">{data.orders.map(({ id, city, total }) => <li key={id} className={data.likely.includes(id) ? 'cash-likely' : ''}><span><a href={`#/orders/${id}`}><b>{id}</b></a><small>{city}</small></span><b>{rupees(total)}</b></li>)}</ul> : <Empty icon="box" title="No parcels" /> : <Loading error={error} />}
      </div>
    </Drawer>
  );
}
