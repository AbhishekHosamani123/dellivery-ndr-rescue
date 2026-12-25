/** Open orders as cards. A card moves by dragging, or with its button. */

import { useCallback, useState } from 'react';
import type { OrderStatus } from '../../src/orders';
import { api, useLive } from './api';
import { useMe } from './me';
import { useSlides } from './motion';
import { nextStep } from './order';
import { OrderDrawer, StepButton } from './Orders';
import { Avatar, Icon, itemNames, Loading, PageTitle, rescueText, rupees, STATUS, Tabs, Thumb, toast, when, type Order } from './ui';

const COLUMNS: OrderStatus[] = ['new', 'packed', 'shipped', 'failed', 'delivered'];
const most = (status: OrderStatus) => (status === 'delivered' ? 6 : 15);
interface List { rows: Order[]; counts: Partial<Record<OrderStatus, number>>; total: number }

function Card({ order, step, onOpen, onDone }: { order: Order; step?: OrderStatus; onOpen: () => void; onDone: () => unknown }) {
  const rescue = rescueText(order);
  return (
    <>
      <button className="card-open" onClick={onOpen}><Thumb id={order.lines[0].id} /><span><b>{itemNames(order)}</b><small>{order.city}</small><small>{order.id}</small></span></button>
      {rescue && <small className={`rescue ${nextStep(order) ?? ''}`}>{rescue}</small>}
      <div><b>{rupees(order.total)}</b><small>{when(order.at)}</small>{order.assigned && <span title={order.assigned.name}><Avatar name={order.assigned.name} /></span>}</div>
      {step && <StepButton order={order} status={step} className="small" onDone={onDone} />}
    </>
  );
}

export function Board() {
  const { can } = useMe();
  const mayChange = can('POST', '/orders');
  const [who, setWho] = useState('');
  const [held, setHeld] = useState<Order | null>(null);
  const [over, setOver] = useState('');
  const [open, setOpen] = useState('');
  const close = useCallback(() => setOpen(''), []);
  const path = (status: OrderStatus) => `ops/orders?status=${status}${who && `&who=${who}`}`;
  // The number of columns never changes, so the hooks run in the same order each time.
  const lists = COLUMNS.map((status) => useLive<List>(path(status)));
  const board = useSlides<HTMLDivElement>(lists.map(({ data }) => data?.rows.map(({ id }) => id).join()).join('|'), who);
  if (lists.some(({ data }) => !data)) return <Loading error={lists.find(({ error }) => error)?.error} />;
  const reload = () => Promise.all(lists.map((list) => list.reload()));
  const takes = (status: OrderStatus) => !!held && (held.next.includes(status) || (held.status === 'shipped' && status === 'failed'));
  async function drop(status: OrderStatus) {
    const order = held;
    setOver('');
    setHeld(null);
    if (!order || order.status === status) return;
    if (status === 'failed' && order.status === 'shipped') return setOpen(order.id); // It needs a reason first.
    if (!order.next.includes(status)) return toast(`An order cannot go from “${STATUS[order.status]}” to “${STATUS[status]}”.`, true);
    try {
      await api(`ops/orders/${order.id}/status`, 'POST', { status });
      toast(`${STATUS[status]}: ${order.id}`);
      await reload();
    } catch (problem) { toast((problem as Error).message, true); }
  }
  return (
    <>
      <PageTitle title="Order board" about="Drag a card to its next step, or press its button."><Tabs label="Orders of" options={[['', 'Everyone'], ['me', 'Me']]} chosen={who} onChoose={setWho} /></PageTitle>
      <div className={`board ${held ? 'is-held' : ''}`} ref={board}>
        {COLUMNS.map((status, index) => {
          const { rows, total } = lists[index].data!;
          return (
            <section key={status} className={`column ${status} ${takes(status) ? 'takes' : ''} ${over === status && takes(status) ? 'over' : ''}`} aria-label={STATUS[status]}
              onDragOver={(event) => { event.preventDefault(); setOver(status); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(''); }} onDrop={(event) => { event.preventDefault(); drop(status); }}>
              <h2><i className={`dot ${status}`} />{STATUS[status]}<small>{total.toLocaleString('en-IN')}</small></h2>
              <ul>
                {rows.slice(0, most(status)).map((order) => (
                  <li key={order.id} data-slide={order.id} draggable={mayChange} className={held?.id === order.id ? 'held' : ''} onDragStart={(event) => { event.dataTransfer.setData('text/plain', order.id); event.dataTransfer.effectAllowed = 'move'; setHeld(order); }} onDragEnd={() => { setHeld(null); setOver(''); }}>
                    <Card order={order} step={mayChange ? nextStep(order) : undefined} onOpen={() => setOpen(order.id)} onDone={reload} />
                  </li>
                ))}
                {!rows.length && <li className="none"><Icon name="check" />Nothing here</li>}
              </ul>
              {total > most(status) && <a href={`#/orders/${status}`}>See all {total.toLocaleString('en-IN')}</a>}
            </section>
          );
        })}
      </div>
      {open && <OrderDrawer key={open} id={open} onClose={close} onChange={reload} />}
    </>
  );
}
