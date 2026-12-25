/** One customer: what they are worth, what they did, what they like, and the best next step. */

import { useEffect, useState, type ReactNode } from 'react';
import { GROUPS, type Group } from '../../src/growth';
import type { Channel } from '../../src/offers';
import type { OrderStatus } from '../../src/orders';
import { useLive } from './api';
import { Dial, Empty } from './kit';
import { useMe } from './me';
import { day, phone, Reach, Story, type Happened } from './offers';
import { Avatar, Badge, Do, Icon, Loading, rupees, STATUS, Thumb, when, type IconName } from './ui';

export interface Contact { id: string; name: string; email: string | null; phone: string | null; address: string | null; city: string; pincode: string | null; offers: boolean; confirmed: number | null; whatsapp: boolean; sample: boolean; orders: number; group: Group | null }
interface Customer {
  id: string; name: string; city: string; sample: boolean; group: Group | null; orders: number; spent: number; last: number; returned: number; channels: Channel[]; out: boolean;
  intent: { score: number; why: { points: number; text: string }[] }; reason: string | null; next: { text: string; label?: string; link?: string };
  cart: { id: string; name: string; qty: number }[]; likes: { id: string; name: string; price: number; bought: number; cart: number; views: number }[];
  timeline: Happened[]; list: { id: string; at: number; total: number; status: OrderStatus }[];
}

const FIRST = 10;
const times = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);

const Line = ({ icon, children, copy }: { icon: IconName; children: ReactNode; copy?: string }) => (
  <li><Icon name={icon} /><span>{children}</span>{copy && <Do className="round" action={() => navigator.clipboard.writeText(copy)} done="Copied."><Icon name="copy" /><span className="hidden-text">Copy</span></Do>}</li>
);

function Details({ id }: { id: string }) {
  const may = useMe().can('GET', '/contacts');
  const { data, error } = useLive<Contact>(may ? `ops/contacts/${id}` : null);
  return (
    <section className="panel">
      <header><h2>Contact details</h2>{data?.sample && <Badge kind="none">Made up</Badge>}</header>
      {!may ? <p className="muted">Hidden for your role. The owner and managers can see them.</p> : !data ? (error ? <p className="muted">{error}</p> : <Loading />) : (
        <ul className="rows">
          {data.phone && <Line icon="phone" copy={phone(data.phone)}>{phone(data.phone)}<small>{data.whatsapp ? 'Wrote to you on WhatsApp, so you may answer there.' : 'Not on WhatsApp with your shop yet.'}</small></Line>}
          {data.email && <Line icon="mail" copy={data.email}>{data.email}<small>{!data.offers ? 'Did not agree to offers.' : data.confirmed ? 'Agreed to offers, and confirmed the address.' : 'Agreed to offers. The address is not confirmed yet.'}</small></Line>}
          {data.address && <Line icon="pin" copy={`${data.address}, ${data.city} ${data.pincode}`}>{data.address}<small>{data.city} {data.pincode}</small></Line>}
        </ul>
      )}
    </section>
  );
}

export function CustomerPage({ id }: { id: string }) {
  const { data: one, error } = useLive<Customer>(`ops/customers/${id}`);
  const mayOffer = useMe().can('POST', '/campaigns');
  const [all, setAll] = useState(false);
  useEffect(() => { scrollTo(0, 0); setAll(false); }, [id]);
  const back = <a className="go-back" href="#/customers"><Icon name="back" />Customers</a>;
  if (!one) return <>{back}<Loading error={error} /></>;
  const { next, intent, timeline, likes, cart, list } = one;
  const figures: [string, ReactNode, string][] = [
    ['Orders', one.orders, one.returned ? `${one.returned} came back` : 'None came back'],
    ['Spent', rupees(one.spent), 'In total'],
    ['Average order', one.orders ? rupees(one.spent / one.orders) : '–', 'With delivery'],
    ['Last order', one.last ? day(one.last) : 'Never', one.last ? when(one.last) : 'They only looked so far'],
  ];
  return (
    <>
      {back}
      <section className="panel cus-top">
        <Avatar name={one.name} />
        <div><h1>{one.name}</h1><p>{[one.city, one.group && GROUPS[one.group].name].filter(Boolean).join(', ') || 'Not in a group now'}</p><p className="cus-tags">{one.sample && <Badge kind="none">Made-up customer</Badge>}{one.out && <Badge kind="failed">Wants no offers</Badge>}<Reach channels={one.channels} /></p></div>
        <div className="cus-next"><small>Best next step</small><p>{next.text}</p>{next.link && (mayOffer || !next.link.startsWith('campaigns/')) && <a className="main" href={`#/${next.link}`}>{next.label}</a>}</div>
      </section>
      <div className="kpis">{figures.map(([label, value, note]) => <div className="kpi" key={label}><span>{label}</span><b>{value}</b><small>{note}</small></div>)}</div>
      <div className="cus-cols">
        <div>
          <section className="panel">
            <header><h2>What happened</h2></header>
            {timeline.length ? <Story items={all ? timeline : timeline.slice(0, FIRST)} /> : <Empty icon="clock" title="Nothing yet"><p>Visits, orders, offers and reviews show up here.</p></Empty>}
            {timeline.length > FIRST && <button className="small" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${timeline.length}`}</button>}
          </section>
          {list.length > 0 && <section className="panel"><header><h2>Orders</h2></header><ul className="rows">{list.map((order) => <li key={order.id}><span><a className="link" href={`#/orders/${order.id}`}>{order.id}</a><small>{when(order.at)}</small></span><Badge kind={order.status}>{STATUS[order.status]}</Badge><b>{rupees(order.total)}</b></li>)}</ul></section>}
        </div>
        <div>
          <section className="panel">
            <header><h2>Interest in buying now</h2></header>
            <div className="cus-interest"><Dial value={intent.score} label="of 100" size={104} /><ul>{intent.why.map(({ points, text }) => <li key={text}><b>+{points}</b>{text}</li>)}{!intent.why.length && <li>They did nothing for a while.</li>}</ul></div>
            {one.reason && <p className="muted">{one.reason}</p>}
          </section>
          {cart.length > 0 && <section className="panel"><header><h2>In the cart now</h2></header><ul className="rows">{cart.map((line) => <li key={line.id}><Thumb id={line.id} /><span><a className="link" href={`#/products/${line.id}`}>{line.name}</a></span><b>× {line.qty}</b></li>)}</ul></section>}
          {likes.length > 0 && <section className="panel"><header><h2>Products they like</h2></header><ul className="rows">{likes.map((like) => <li key={like.id}><Thumb id={like.id} /><span><a className="link" href={`#/products/${like.id}`}>{like.name}</a><small>{[like.bought && `Bought ${times(like.bought)}`, like.cart && `Added ${times(like.cart)}`, like.views && `Looked ${times(like.views)}`].filter(Boolean).join(', ')}</small></span><b>{rupees(like.price)}</b></li>)}</ul></section>}
          <Details id={id} />
        </div>
      </div>
    </>
  );
}
