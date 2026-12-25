import { Fragment, useCallback, useEffect, useState } from 'react';
import type { OrderStatus } from '../../src/orders';
import { api, useLive } from './api';
import { DataTable, Pages } from './DataTable';
import { SendButton } from './kit';
import { useMe } from './me';
import { addressLines, nameOf, nextStep, payText, sizeText, sums } from './order';
import { print } from './print';
import { Avatar, Badge, Do, Drawer, go, Icon, itemNames, Loading, PageTitle, rescueText, rupees, STATUS, Thumb, toast, Views, when, type Order } from './ui';

interface List { views: Record<string, number>; rows: Order[]; counts: Partial<Record<OrderStatus, number>>; total: number; pageSize: number }

/** The words on the button for each step, and what is said afterwards. */
const STEPS: Record<string, [string, string]> = {
  packed: ['Mark as packed', 'Packed. Next, hand it to the courier.'],
  shipped: ['Hand to courier', 'The order is on its way.'],
  delivered: ['Mark as delivered', 'Delivered.'],
  returned: ['Take it back', 'Returned. The items are back in stock.'],
  cancelled: ['Cancel order', 'Cancelled. The items are back in stock.'],
};
const AGAIN = 'Send out again';
const REASONS = [['CUSTOMER_NOT_REACHABLE', 'Customer was not reachable'], ['ADDRESS_ISSUE', 'Problem with the address'], ['COD_NOT_READY', 'Cash was not ready'], ['CUSTOMER_REFUSED', 'Customer refused it'], ['FUTURE_DELIVERY_REQUESTED', 'Customer wants a later day']];

const stepName = (order: Order, status: OrderStatus) => (order.status === 'failed' && status === 'shipped' ? AGAIN : STEPS[status][0]);

export function StepButton({ order, status, className, onDone }: { order: Order; status: OrderStatus; className: string; onDone: () => unknown }) {
  const take = () => api(`ops/orders/${order.id}/status`, 'POST', { status });
  // What leaves the shop flies away.
  if (status === 'shipped') return <SendButton className={className} label={stepName(order, status)} done="On its way" action={take} onDone={onDone} />;
  return <Do className={className} done={STEPS[status][1]} action={async () => { await take(); await onDone(); }}>{stepName(order, status)}</Do>;
}

function FailForm({ order, onDone }: { order: Order; onDone: () => unknown }) {
  const [reason, setReason] = useState(REASONS[0][0]);
  const [language, setLanguage] = useState('en');
  return (
    <details className="fail">
      <summary>The delivery failed</summary>
      <div>
        <p>The AI agent will message the customer at once and try to agree a fix.</p>
        <label>What happened?<select value={reason} onChange={(event) => setReason(event.target.value)}>{REASONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
        <label>Customer's language<select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="en">English</option><option value="hinglish">Hinglish</option><option value="hi">Hindi</option><option value="ta">Tamil</option></select></label>
        <Do className="danger" done="The agent has messaged the customer." action={async () => { await api(`ops/orders/${order.id}/fail`, 'POST', { reason, language }); await onDone(); }}>Mark as failed and start the chat</Do>
      </div>
    </details>
  );
}

function NoteForm({ id, onDone }: { id: string; onDone: () => unknown }) {
  const [text, setText] = useState('');
  return (
    <form className="reply" onSubmit={async (event) => {
      event.preventDefault();
      if (!text.trim()) return;
      try { await api(`ops/orders/${id}/notes`, 'POST', { text }); setText(''); await onDone(); } catch (problem) { toast((problem as Error).message, true); }
    }}><input value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} placeholder="Write a note. The customer never sees it." aria-label="Write a note" /><button className="plain">Add</button></form>
  );
}

/** The order team takes orders for itself. The owner and managers can choose anyone. */
function Assign({ ids, chosen, onDone }: { ids: string[]; chosen?: Order['assigned']; onDone: () => unknown }) {
  const { actor, can } = useMe();
  const seesTeam = can('GET', '/team');
  const { data: team } = useLive<{ id: string; name: string }[]>(seesTeam ? 'ops/team' : null);
  const give = async (member: string) => { await api('ops/orders/bulk', 'POST', { ids, member }); await onDone(); };
  if (!seesTeam) return <>{chosen && <b>{chosen.name}</b>}<Do className="small" action={() => give(chosen?.id === actor.id ? '' : actor.id)} done="Saved.">{chosen?.id === actor.id ? 'Give it back' : 'I do it'}</Do></>;
  return (
    <select aria-label="Assign to" value={chosen?.id ?? ''} onChange={async (event) => { try { await give(event.target.value === '-' ? '' : event.target.value); toast('Saved.'); } catch (problem) { toast((problem as Error).message, true); } }}>
      <option value="">{chosen === undefined ? 'Assign to…' : 'Nobody yet'}</option>{team?.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}{(chosen || chosen === undefined) && <option value="-">Nobody</option>}
    </select>
  );
}

/** What happened after a failed delivery, and what was agreed. */
function Rescue({ order }: { order: Order }) {
  const { address, online } = order.rescue?.agreed ?? {};
  const step = nextStep(order);
  return (
    <div className={`rescue-note ${step === 'shipped' ? 'resolved' : step === 'returned' ? 'returned' : order.rescue?.status ?? ''}`}>
      <Icon name={step === 'returned' ? 'back' : 'truck'} />
      <p><b>{rescueText(order)}</b>{address && <span>New address: {address}</span>}{online && <span>The customer changed to online payment.</span>}{order.awb && <span>Tracking number {order.awb}</span>}</p>
      {order.awb && <a href={`#/deliveries/${order.awb}`}>Open chat</a>}
    </div>
  );
}

export function OrderDrawer({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => unknown }) {
  const { data: order, error, reload } = useLive<Order>(`ops/orders/${id}`);
  const done = () => Promise.all([reload(), onChange()]);
  const { can } = useMe();
  const mayChange = can('POST', '/orders');
  const first = order && nextStep(order);
  return (
    <Drawer title={`Order ${id}`} onClose={onClose}>
      {!order || order.id !== id ? <Loading error={error} /> : (
        <div className="order">
          <p><Badge kind={order.status}>{STATUS[order.status]}</Badge> {order.sample && <Badge kind="sample">Sample</Badge>}</p>
          {order.status === 'failed' && <Rescue order={order} />}
          <div className="who"><span>Done by</span>{mayChange ? <Assign ids={[id]} chosen={order.assigned} onDone={done} /> : <b>{order.assigned?.name ?? 'Nobody yet'}</b>}<button className="small" onClick={() => print('slips', [order])}><Icon name="print" />Packing slip</button></div>
          {mayChange && (order.next.length > 0 || order.status === 'shipped') && (
            <section className="next">
              <h3>Next step</h3>
              <div>{[...order.next].sort((a, b) => +(b === first) - +(a === first)).map((status) => <StepButton key={status} order={order} status={status} className={status === first ? 'main' : 'plain'} onDone={done} />)}</div>
              {order.status === 'shipped' && <FailForm order={order} onDone={done} />}
            </section>
          )}
          <section><h3>Items</h3>
            <ul className="rows">{order.lines.map((line) => <li key={`${line.id} ${line.size}`}><Thumb id={line.id} /><span>{nameOf(line.id)}<small>{sizeText(order, line) && <strong>Size {sizeText(order, line)}</strong>}{line.qty} × {rupees(line.price)}</small></span><b>{rupees(line.qty * line.price)}</b></li>)}</ul>
            <dl className="sums">{sums(order).map(([label, amount]) => <Fragment key={label}><dt>{label}</dt><dd>{amount}</dd></Fragment>)}</dl>
            <p className="pay"><Icon name="money" />{payText(order)}</p>
          </section>
          <section className="send-to"><h3>Send to</h3>
            <address>{addressLines(order).map((line) => <span key={line}>{line}</span>)}</address>
            {order.to?.address ? <Do className="small" action={() => navigator.clipboard.writeText(addressLines(order).join('\n'))} done="The address is copied."><Icon name="copy" />Copy</Do> : <p className="muted">{order.sample ? 'A made-up sample order has no address.' : 'This order came without an address.'}</p>}
          </section>
          <section><h3>Notes for the team</h3>
            {order.notes.length > 0 && <ul className="notes">{order.notes.map((note) => <li key={note.at}><Avatar name={note.name} /><p><b>{note.name}</b> {note.text}<small>{when(note.at)}</small></p></li>)}</ul>}
            {mayChange ? <NoteForm id={id} onDone={done} /> : !order.notes.length && <p className="muted">None yet.</p>}
          </section>
          <section><h3>History</h3>
            <ol className="history">{order.history.map((step, index) => <li key={index} className={step.status}>{step.status === 'new' ? 'Order placed' : step.status === 'packed' ? 'Packed' : STATUS[step.status]}<small>{when(step.at)}</small></li>)}</ol>
          </section>
        </div>
      )}
    </Drawer>
  );
}

const FILTERS: OrderStatus[] = ['new', 'packed', 'shipped', 'failed', 'delivered', 'returned', 'cancelled'];
const LISTS: Record<string, string> = { mine: 'Assigned to me', late: 'Waiting over a day', free: 'Nobody does it yet', big: '₹2,000 or more', real: 'Real orders only' };
const BULK: OrderStatus[] = ['packed', 'shipped', 'delivered'];
const SORTS: Record<string, string> = { date: 'at', total: 'total' };

/** `argument` is a status, a ready list, or an order number. */
export function Orders({ argument }: { argument: string }) {
  const { can } = useMe();
  const mayChange = can('POST', '/orders');
  const isList = !argument || argument in LISTS || (FILTERS as string[]).includes(argument);
  const [list, setList] = useState(isList ? argument : '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: 'date', up: false });
  const [chosen, setChosen] = useState(new Set<string>());
  useEffect(() => {
    if (!isList) return; // An order is open on top of the list.
    setList(argument);
    setPage(1);
    setChosen(new Set());
  }, [argument, isList]);
  const query = new URLSearchParams({ ...(list === 'mine' ? { who: 'me' } : list in LISTS ? { view: list } : list && { status: list }), ...(q && { q }), sort: SORTS[sort.key], ...(sort.up && { up: '1' }) });
  const { data, error, reload } = useLive<List>(`ops/orders?${query}&page=${page}`);
  const close = useCallback(() => go(`orders/${list}`.replace(/\/$/, '')), [list]);
  if (!data && error) return <Loading error={error} />;
  const { rows = [], counts = {}, views, total = 0, pageSize = 1 } = data ?? {};
  const picked = rows.filter(({ id }) => chosen.has(id));
  const toPick = picked.length ? picked : rows.filter(({ status }) => status === 'new');
  const all = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const finish = async () => { setChosen(new Set()); await reload(); };
  const move = async (status: OrderStatus) => {
    const { moved, refused } = await api<{ moved: string[]; refused: string[] }>('ops/orders/bulk', 'POST', { ids: picked.map(({ id }) => id), status });
    toast(`${moved.length} done.${refused.length ? ` ${refused.length} could not take this step.` : ''}`);
    await finish();
  };
  return (
    <>
      <PageTitle title={LISTS[list] ?? STATUS[list as OrderStatus] ?? 'All orders'} about="Pack, hand over and follow every order.">
        <button className="plain" disabled={!toPick.length} title={toPick.length ? 'What to take from the shelves for the orders on this page' : 'No order on this page waits to be packed'} onClick={() => print('pick', toPick)}><Icon name="print" />Picking list</button>
        <a className="plain" href={`/api/ops/orders.csv?${query}`} download><Icon name="download" />Download</a>
      </PageTitle>
      <div className="workstation">
        <Views chosen={list} onChoose={(id) => go(`orders/${id}`.replace(/\/$/, ''))} groups={[
          { title: 'Lists', items: [{ id: '', label: 'All orders', count: data && all }, ...Object.entries(LISTS).map(([id, label]) => ({ id, label, count: views?.[id], dot: id }))] },
          { title: 'Status', items: FILTERS.map((id) => ({ id, label: STATUS[id], count: data && (counts[id] ?? 0), dot: id })) },
        ]} />
        <DataTable name="orders" rows={rows} loading={!data} view={`${query}&page=${page}`} id={(order) => order.id} onOpen={(order) => go(`orders/${order.id}`)} chosen={chosen} onChosen={mayChange ? setChosen : undefined}
          sort={{ ...sort, keys: Object.keys(SORTS), onSort: (key, up) => { setSort({ key, up }); setPage(1); } }}
          empty={q ? 'No orders here. Try other words.' : 'No orders here.'}
          tools={<label className="search"><Icon name="search" /><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Search by order, customer, city or product" aria-label="Search orders" /></label>}
          footer={<Pages page={page} total={total} size={pageSize} name="orders" onPage={(next) => { setPage(next); setChosen(new Set()); }} />}
          columns={[
            { key: 'order', label: 'Order', cell: (order) => <div className="cell"><Thumb id={order.lines[0].id} /><div><a href={`#/orders/${order.id}`} onClick={(event) => event.stopPropagation()}>{itemNames(order)}</a><small>{order.id}{order.notes.length > 0 && ` · ${order.notes.length} ${order.notes.length === 1 ? 'note' : 'notes'}`}</small></div></div> },
            { key: 'customer', label: 'Customer', cell: (order) => <>{order.name}<small>{order.city}</small></> },
            { key: 'total', label: 'Total', right: true, cell: (order) => <b>{rupees(order.total)}</b> },
            { key: 'status', label: 'Status', cell: (order) => <><Badge kind={order.status}>{STATUS[order.status]}</Badge>{rescueText(order) && <small>{rescueText(order)}</small>}</> },
            { key: 'who', label: 'Done by', cell: (order) => (order.assigned ? <span className="by"><Avatar name={order.assigned.name} />{order.assigned.name}</span> : <small>–</small>) },
            { key: 'date', label: 'Placed', cell: (order) => <small className="one-line">{when(order.at)}</small> },
            { key: 'coupon', label: 'Coupon', extra: true, cell: (order) => order.coupon ?? '–' },
            { key: 'step', label: 'Next step', stick: true, cell: (order) => { const step = nextStep(order); return mayChange && step ? <StepButton order={order} status={step} className="small" onDone={reload} /> : order.status === 'failed' && <small>Wait for the customer</small>; } },
          ]} />
      </div>
      <div className={`bulk ${picked.length ? 'is-open' : ''}`} inert={!picked.length} role="region" aria-label="Chosen orders">
        <b>{picked.length} chosen</b>
        {BULK.filter((status) => picked.some(({ next }) => next.includes(status))).map((status) => <Do key={status} className="small" action={() => move(status)}>{STEPS[status][0]}</Do>)}
        {picked.length > 0 && <Assign ids={picked.map(({ id }) => id)} onDone={finish} />}
        <button className="small" onClick={() => print('slips', picked)}><Icon name="print" />Packing slips</button>
        <button className="round" onClick={() => setChosen(new Set())} aria-label="Clear the choice"><Icon name="close" /></button>
      </div>
      {!isList && <OrderDrawer key={argument} id={argument} onClose={close} onChange={reload} />}
    </>
  );
}

export function NewOrderAlert({ count }: { count: number }) {
  const [seen, setSeen] = useState(count);
  useEffect(() => {
    if (count > seen) toast('A new order has arrived.');
    setSeen(count);
  }, [count, seen]);
  return null;
}
