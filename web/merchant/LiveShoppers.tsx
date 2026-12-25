/** Who is in the shop now, and what they do. */

import { useEffect, useState } from 'react';
import { productById } from '../../src/catalogue';
import { duration, STEPS, type EventKind, type Shopper, type Source } from '../../src/insights';
import { rearrange } from '../shop/motion';
import { useLive } from './api';
import './insights.css';
import { Empty } from './kit';
import { pageFor } from './nav';
import { Badge, Count, Icon, Kpi, Loading, PageTitle, rupees, Thumb, type IconName } from './ui';

interface Answer { now: number; shoppers: Shopper[] }

const MINUTE = 60_000;
const STAGES = ['Just came in', 'Looks around', 'Has something in the cart', 'Is at the checkout', 'Ordered'];
const FROM: Record<Source, string> = { offer: 'Came from an offer', search: 'Came from a search engine', direct: 'Came straight to the shop' };
const ICONS: Record<EventKind, IconName> = { visit: 'shop', view: 'products', search: 'search', cart: 'box', checkout: 'money', order: 'check' };

const ago = (ms: number) => (ms < MINUTE ? 'just now' : `${duration(ms)} ago`);
function deed({ kind, product, text, found }: Shopper['steps'][number]): string {
  const name = productById(product ?? '')?.name ?? 'a product';
  return { visit: 'opened the shop', view: `looked at ${name}`, search: `searched for “${text}”${found === 0 ? ' and found nothing' : ''}`, cart: `added ${name} to the cart`, checkout: 'went to the checkout', order: `ordered ${name}` }[kind];
}

function Card({ now, shopper: { key, name, start, end, again, source, came, product, items, worth, steps } }: { now: number; shopper: Shopper }) {
  return (
    <li className="panel in-shopper" data-move={key}>
      {product ? <Thumb id={product} /> : <span className="thumb"><Icon name="shop" /></span>}
      <div>
        <header><b>{name}</b>{now - end < 5 * MINUTE ? <Badge kind="delivered">Here now</Badge> : <Badge kind="">Quiet for {duration(now - end)}</Badge>}</header>
        <p>{STAGES[came]}</p>
        <span className="in-came" aria-hidden="true">{STEPS.map((step, index) => <i key={step} className={index <= came ? 'is-done' : ''} />)}</span>
      </div>
      <dl>
        <div><dt>Last step</dt><dd>{deed(steps.at(-1)!)}</dd></div>
        <div><dt>In the cart</dt><dd>{items ? <><b>{rupees(worth)}</b>, {items} {items === 1 ? 'item' : 'items'}</> : 'Nothing'}</dd></div>
        <div><dt>In the shop for</dt><dd>{duration(end - start)}</dd></div>
        <div><dt>Visitor</dt><dd>{again ? 'Was here before' : 'New'}{source && `. ${FROM[source]}`}</dd></div>
      </dl>
    </li>
  );
}

export function LiveShoppers() {
  const { data, error } = useLive<Answer>('ops/insights/live', 5);
  const [shown, setShown] = useState<Answer>();
  // The cards slide to their new places. This has to wait until React has finished with the page it is just drawing.
  useEffect(() => { if (data) queueMicrotask(() => rearrange(() => setShown(data))); }, [data]);
  const { label, about } = pageFor('customers/live');
  if (!shown) return <Loading error={error} />;
  const { now, shoppers } = shown;
  const latest = shoppers.flatMap(({ key, name, steps }) => steps.map((step) => ({ ...step, name, id: `${key} ${step.at} ${step.kind} ${step.product}` }))).sort((a, b) => b.at - a.at).slice(0, 8);
  return (
    <>
      <PageTitle title={label} about={about}><a className="plain" href="/" target="_blank" rel="noopener"><Icon name="open" />Open the shop</a></PageTitle>
      {!shoppers.length ? <section className="panel"><Empty icon="people" title="Nobody is in the shop right now"><p>Open your shop in a new tab and look at a product. You will see yourself here within seconds.</p><a className="main" href="/" target="_blank" rel="noopener">Open the shop</a></Empty></section> : <>
        <section className="kpis" aria-label="Figures">
          <Kpi label="Here now" change={<span className="change">In the last 5 minutes</span>}><Count value={shoppers.filter(({ end }) => now - end < 5 * MINUTE).length} format={(value) => String(Math.round(value))} /></Kpi>
          <Kpi label="Visitors" change={<span className="change">In the last 30 minutes</span>}><Count value={shoppers.length} format={(value) => String(Math.round(value))} /></Kpi>
          <Kpi label="In their carts" change={<span className="change">Not ordered yet</span>}><Count value={shoppers.reduce((sum, { worth }) => sum + worth, 0)} format={rupees} /></Kpi>
          <Kpi label="Ordered" change={<span className="change">In this visit</span>}><Count value={shoppers.filter(({ came }) => came === 4).length} format={(value) => String(Math.round(value))} /></Kpi>
        </section>
        <div className="two wide">
          <ul className="in-shoppers">{shoppers.map((shopper) => <Card key={shopper.key} now={now} shopper={shopper} />)}</ul>
          <section className="panel"><header><h2>What just happened</h2></header>
            <ol className="rows in-ticker">{latest.map((one) => <li key={one.id} data-move={one.id}><Icon name={ICONS[one.kind]} /><span><b>{one.name}</b> {deed(one)}<small>{ago(now - one.at)}</small></span></li>)}</ol>
          </section>
        </div>
        <p className="muted">Who leaves a full cart for 10 minutes joins the group “Left a cart”. <a href="#/campaigns/cart">Make them an offer</a></p>
      </>}
      <p className="samples">Only real visitors show up here, never the made-up ones. They are “Shopper” with a short code until they tell you their name.</p>
    </>
  );
}
