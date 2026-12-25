/** Who buys, who left something behind, and each customer's orders and offers. */

import { useCallback, useState } from 'react';
import { GROUPS, type Group, type Person } from '../../src/growth';
import type { OrderStatus } from '../../src/orders';
import { productById } from '../../src/catalogue';
import { useLive } from './api';
import { Badge, Drawer, go, Icon, Loading, rupees, STATUS, Tabs, when } from './ui';

type One = Omit<Person, 'bought'> & { whatsapp: boolean };
interface List { rows: One[]; total: number; pageSize: number; everyone: number; groups: Record<Group, number> }
type Detail = Person & { whatsapp: boolean; offers: { at: number; text: string; seen_at: number | null; status: string }[]; list: { id: string; at: number; total: number; status: OrderStatus }[] };

function Profile({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useLive<Detail>(`ops/customers/${encodeURIComponent(id)}`);
  return (
    <Drawer title={data?.name ?? 'Customer'} onClose={onClose}>
      {!data ? <Loading error={error} /> : (
        <div className="order">
          <p className="muted">{data.city}{data.group && ` · ${GROUPS[data.group].name}`}{data.sample && ' · Sample customer'} · {data.whatsapp ? 'Gets WhatsApp messages' : 'No WhatsApp'}</p>
          <section><h3>{data.orders} {data.orders === 1 ? 'order' : 'orders'}, {rupees(data.spent)} in total</h3>
            <ul className="rows">{data.list.map((order) => <li key={order.id}><span><a href={`#/orders/${order.id}`}>{order.id}</a><small>{when(order.at)}</small></span><Badge kind={order.status}>{STATUS[order.status]}</Badge><b>{rupees(order.total)}</b></li>)}</ul>
          </section>
          {data.cart && <section><h3>Left in the cart</h3><p>{data.cart.lines.map(({ id: product, qty }) => `${productById(product)?.name} × ${qty}`).join(', ')}</p><p className="muted">{when(data.cart.at)}</p></section>}
          {data.looked && <section><h3>Looked at more than once</h3><p>{productById(data.looked)?.name}</p></section>}
          <section><h3>Offers</h3>{!data.offers.length ? <p className="muted">None yet.</p> : <ul className="rows">{data.offers.map((offer) => <li key={offer.at}><span>{offer.text}<small>{when(offer.at)}{offer.seen_at && ' · Seen in the shop'}</small></span></li>)}</ul>}</section>
        </div>
      )}
    </Drawer>
  );
}

export function Customers({ group }: { group: string }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState('');
  const close = useCallback(() => setOpen(''), []);
  const { data, error } = useLive<List>(`ops/customers?${new URLSearchParams({ group, q, page: String(page) })}`);
  if (!data) return <Loading error={error} />;
  const options = Object.entries(GROUPS) as [Group, (typeof GROUPS)[Group]][];
  return (
    <>
      <div className="page-title"><div><h1>Customers</h1><p>{group in GROUPS ? GROUPS[group as Group].about : 'Everyone who ordered, or left something in the shop.'}</p></div>
        {group in GROUPS && <a className="main button" href={`#/campaigns/${group}`}>Make an offer</a>}</div>
      <Tabs label="Customers to show" options={[['', 'Everyone', data.everyone], ...options.map(([id, { name }]): [string, string, number] => [id, name, data.groups[id]])]} chosen={group} onChoose={(value) => { setPage(1); go(`customers/${value}`.replace(/\/$/, '')); }} />
      <section className="panel table-panel">
        <label className="search"><Icon name="search" /><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Search a name or city" aria-label="Search customers" /></label>
        <table className="table orders-table customers-table">
          <thead><tr><th>Customer</th><th>Group</th><th>Orders</th><th>Spent</th><th>Last order</th></tr></thead>
          <tbody>
            {data.rows.map((person) => (
              <tr key={person.id} onClick={() => setOpen(person.id)}>
                <td><button className="link" onClick={() => setOpen(person.id)}>{person.name}</button><small>{person.city}{person.sample && ' · Sample'}{person.whatsapp && ' · WhatsApp'}</small></td>
                <td>{person.group ? <Badge kind="none">{GROUPS[person.group].name}</Badge> : <small>In the shop now</small>}</td>
                <td>{person.orders}</td><td><b>{rupees(person.spent)}</b></td><td>{person.last ? when(person.last) : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && <p className="empty">Nobody here.</p>}
        <footer><span>{data.total} {data.total === 1 ? 'customer' : 'customers'}</span>
          <button className="small" disabled={page === 1} onClick={() => setPage(page - 1)}>Back</button>
          <button className="small" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</button></footer>
      </section>
      {open && <Profile id={open} onClose={close} />}
    </>
  );
}
