/** Who buys, who left something behind, and each customer's orders and offers. */

import { useCallback, useEffect, useState } from 'react';
import { GROUPS, type Group, type Person } from '../../src/growth';
import type { OrderStatus } from '../../src/orders';
import { productById } from '../../src/catalogue';
import { useLive } from './api';
import { DataTable, Pages } from './DataTable';
import { useMe } from './me';
import { Avatar, Badge, Drawer, go, Icon, Loading, PageTitle, rupees, STATUS, Views, when } from './ui';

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

/** `argument` is a group, or person/ and a customer. */
export function Customers({ argument }: { argument: string }) {
  const open = argument.startsWith('person/') ? argument.slice(7) : '';
  const [group, setGroup] = useState<Group | ''>(argument in GROUPS ? (argument as Group) : '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { if (!open) { setGroup(argument in GROUPS ? (argument as Group) : ''); setPage(1); } }, [argument, open]);
  const close = useCallback(() => go(`customers/${group}`.replace(/\/$/, '')), [group]);
  const mayOffer = useMe().can('POST', '/campaigns');
  const { data, error } = useLive<List>(`ops/customers?${new URLSearchParams({ group, q, page: String(page) })}`);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageTitle title={group ? GROUPS[group].name : 'Customers'} about={group ? GROUPS[group].about : 'Everyone who ordered, or left something in the shop.'}>
        {group && mayOffer && <a className="main" href={`#/campaigns/${group}`}><Icon name="megaphone" />Make an offer</a>}</PageTitle>
      <div className="workstation">
        <Views chosen={group} onChoose={(id) => go(`customers/${id}`.replace(/\/$/, ''))} groups={[
          { title: 'Lists', items: [{ id: '', label: 'Everyone', count: data.everyone }] },
          { title: 'Groups', items: (Object.keys(GROUPS) as Group[]).map((id) => ({ id, label: GROUPS[id].name, count: data.groups[id], dot: id })) },
        ]} />
        <DataTable name="customers" rows={data.rows} id={(one) => one.id} onOpen={(one) => go(`customers/person/${encodeURIComponent(one.id)}`)} empty="Nobody here."
          tools={<label className="search"><Icon name="search" /><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Search a name or city" aria-label="Search customers" /></label>}
          footer={<Pages page={page} total={data.total} size={data.pageSize} name="customers" onPage={setPage} />}
          columns={[
            { key: 'name', label: 'Customer', cell: (one) => <div className="cell"><Avatar name={one.name} /><div><a href={`#/customers/person/${encodeURIComponent(one.id)}`} onClick={(event) => event.stopPropagation()}>{one.name}</a><small>{one.city}{one.sample && ' · Sample'}</small></div></div> },
            { key: 'group', label: 'Group', cell: (one) => (one.group ? <Badge kind="none">{GROUPS[one.group].name}</Badge> : <small>In the shop now</small>) },
            { key: 'orders', label: 'Orders', right: true, cell: (one) => one.orders },
            { key: 'spent', label: 'Spent', right: true, cell: (one) => <b>{rupees(one.spent)}</b> },
            { key: 'last', label: 'Last order', cell: (one) => (one.last ? when(one.last) : 'Never') },
            { key: 'whatsapp', label: 'WhatsApp', extra: true, cell: (one) => (one.whatsapp ? 'Yes' : 'No') },
          ]} />
      </div>
      {open && <Profile key={open} id={open} onClose={close} />}
    </>
  );
}
