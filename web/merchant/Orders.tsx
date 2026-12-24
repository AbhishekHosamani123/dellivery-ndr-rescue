import { useCallback, useEffect, useState } from 'react';
import { productById } from '../../src/catalogue';
import type { OrderStatus } from '../../src/orders';
import { api, useLive } from './api';
import { Badge, Do, Drawer, go, Icon, itemNames, Loading, rescueText, rupees, STATUS, Tabs, Thumb, toast, when, type Order } from './ui';

interface List { rows: Order[]; counts: Partial<Record<OrderStatus, number>>; total: number; pageSize: number }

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

function StepButton({ order, status, className, onDone }: { order: Order; status: OrderStatus; className: string; onDone: () => unknown }) {
  return <Do className={className} done={STEPS[status][1]} action={async () => { await api(`ops/orders/${order.id}/status`, 'POST', { status }); await onDone(); }}>{stepName(order, status)}</Do>;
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

function OrderDrawer({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => unknown }) {
  const { data: order, error, reload } = useLive<Order>(`ops/orders/${id}`);
  const done = () => Promise.all([reload(), onChange()]);
  const rescue = order && rescueText(order);
  return (
    <Drawer title={`Order ${id}`} onClose={onClose}>
      {!order || order.id !== id ? <Loading error={error} /> : (
        <div className="order">
          <p><Badge kind={order.status}>{STATUS[order.status]}</Badge> {order.sample && <Badge kind="sample">Sample</Badge>}</p>
          {rescue && <div className={`rescue-note ${order.rescue?.status ?? ''}`}><Icon name="truck" /><p><b>{rescue}</b>{order.awb && <>Tracking number {order.awb}</>}</p>{order.awb && <a href={`#/deliveries/${order.awb}`}>Open chat</a>}</div>}
          {(order.next.length > 0 || order.status === 'shipped') && (
            <section className="next">
              <h3>Next step</h3>
              <div>{order.next.map((status, index) => <StepButton key={status} order={order} status={status} className={index || (order.status === 'failed' && !order.rescue?.rescued) ? 'plain' : 'main'} onDone={done} />)}</div>
              {order.status === 'shipped' && <FailForm order={order} onDone={done} />}
            </section>
          )}
          <section><h3>Items</h3>
            <ul className="rows">{order.lines.map((line) => <li key={line.id}><Thumb id={line.id} /><span>{productById(line.id)?.name}<small>{line.qty} × {rupees(line.price)}</small></span><b>{rupees(line.qty * line.price)}</b></li>)}</ul>
            <dl className="sums"><dt>Shipping</dt><dd>{order.shipping ? rupees(order.shipping) : 'Free'}</dd><dt>Cash handling</dt><dd>{rupees(order.codFee)}</dd><dt>To collect in cash</dt><dd><b>{rupees(order.total)}</b></dd></dl>
          </section>
          <section><h3>Customer</h3><p>{order.name}, {order.city}</p></section>
          <section><h3>History</h3>
            <ol className="history">{order.history.map((step, index) => <li key={index} className={step.status}>{step.status === 'new' ? 'Order placed' : step.status === 'packed' ? 'Packed' : STATUS[step.status]}<small>{when(step.at)}</small></li>)}</ol>
          </section>
        </div>
      )}
    </Drawer>
  );
}

const FILTERS: OrderStatus[] = ['new', 'packed', 'shipped', 'failed', 'delivered', 'returned', 'cancelled'];

/** `argument` is a status or an order number. */
export function Orders({ argument }: { argument: string }) {
  const isStatus = (FILTERS as string[]).includes(argument);
  const [status, setStatus] = useState(isStatus ? argument : '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (!isStatus && argument) return; // An order is open on top of the list.
    setStatus(argument);
    setPage(1);
  }, [argument, isStatus]);
  const query = new URLSearchParams({ ...(status && { status }), ...(q && { q }) });
  const { data, error, reload } = useLive<List>(`ops/orders?${query}&page=${page}`);
  const close = useCallback(() => go(`orders/${status}`.replace(/\/$/, '')), [status]);
  if (!data) return <Loading error={error} />;
  const all = Object.values(data.counts).reduce((sum, n) => sum + n, 0);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <>
      <div className="page-title">
        <div><h1>Orders</h1><p>Pack, hand over and follow every order.</p></div>
        <a className="plain" href={`/api/ops/orders.csv?${query}`} download><Icon name="download" />Download</a>
      </div>
      <Tabs label="Order status" options={[['', 'All', all], ...FILTERS.map((one): [string, string, number] => [one, STATUS[one], data.counts[one] ?? 0])]} chosen={status} onChoose={(value) => go(`orders/${value}`.replace(/\/$/, ''))} />
      <section className="panel table-panel">
        <label className="search"><Icon name="search" /><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Search by order, customer, city or product" aria-label="Search orders" /></label>
        <table className="table orders-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Next step</th></tr></thead>
          <tbody key={`${status}${page}`}>
            {data.rows.map((order) => (
              <tr key={order.id} onClick={() => go(`orders/${order.id}`)}>
                <td><div className="cell"><Thumb id={order.lines[0].id} /><div><a href={`#/orders/${order.id}`} onClick={(event) => event.stopPropagation()}>{itemNames(order)}</a><small>{order.id} · {when(order.at)}</small></div></div></td>
                <td>{order.name}<small>{order.city}</small></td>
                <td><b>{rupees(order.total)}</b></td>
                <td><Badge kind={order.status}>{STATUS[order.status]}</Badge>{rescueText(order) && <small>{rescueText(order)}</small>}</td>
                <td>{order.next[0] && (order.status !== 'failed' || order.rescue?.rescued) ? <StepButton order={order} status={order.next[0]} className="small" onDone={reload} /> : order.status === 'failed' && <span className="muted">Open to decide</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && <p className="empty">No orders here. {q && 'Try other words.'}</p>}
        <footer><span>Page {page} of {pages} · {data.total} orders</span><button className="small" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><button className="small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></footer>
      </section>
      {argument && !isStatus && <OrderDrawer key={argument} id={argument} onClose={close} onChange={reload} />}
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
