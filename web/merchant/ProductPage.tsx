/** One product: photos, facts, sales, health, reviews and every change. */

import { lazy, Suspense, useState } from 'react';
import type { Product } from '../../src/catalogue';
import { leftOf } from '../../src/product-rules';
import { api, useLive } from './api';
import { Dial, Empty, Modal, Timeline } from './kit';
import { useMe } from './me';
import { KIND } from './Overview';
import { Parts, Pic, SAMPLES, StateBadge, Stars, StepButton, type HealthRow, type Review } from './product-bits';
import { ReviewList } from './Products';
import { Badge, Change, Count, Do, go, Icon, Kpi, Loading, rupees, Tabs, when } from './ui';

const ProductForm = lazy(() => import('./ProductForm'));

interface Week { from: string; pieces: number; sales: number }
interface PageData {
  /** `cost` and `health` are missing for the order team. */
  product: Product & { stock: number; cost?: number; hidden: boolean; own?: boolean };
  sold: number; before: number; ended: number; returned: number; rating: number; reviews: number;
  weeks: Week[]; health: HealthRow | null; ownPhotos: number[]; written: Review[]; samples: boolean; mayDelete: boolean;
  moves: { id: number; at: number; change: number; stock: number; why: string }[];
  prices: { id: number; at: number; was: number; became: number; undone: boolean }[];
}
const FOR = { all: 'For everyone', men: 'For men', women: 'For women' };
const WHY: Record<string, string> = { order: 'An order', back: 'A parcel came back', merchant: 'Changed by hand', arrived: 'New stock arrived' };
const day = (date: string) => new Date(date).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** Pieces sold in each week. Every bar has its number on top. */
const Weeks = ({ weeks }: { weeks: Week[] }) => {
  const most = Math.max(1, ...weeks.map(({ pieces }) => pieces));
  return (
    <ol className="pr-weeks">{weeks.map(({ from, pieces, sales }, index) => (
      <li key={from} title={`Week from ${day(from)}: ${pieces} sold for ${rupees(sales)}`}><span className="hidden-text">Week from {day(from)}: </span><div><b>{pieces}</b><i style={{ height: `${(pieces / most) * 86}%`, animationDelay: `${index * 30}ms` }} /></div><small aria-hidden="true">{index % 3 ? '' : day(from)}</small></li>
    ))}</ol>
  );
};

function History({ data, onDone }: { data: PageData; onDone: () => Promise<unknown> }) {
  const [what, setWhat] = useState('stock');
  const mayChange = useMe().can('PUT', '/products');
  const latest = data.prices.find(({ undone }) => !undone);
  const list = what === 'stock'
    ? data.moves.map(({ id, at, change, stock, why }) => ({ id, at: when(at), title: `${change > 0 ? '+' : '−'}${Math.abs(change)}, then ${stock} in stock`, detail: WHY[why], icon: change > 0 ? 'up' as const : 'down' as const, tone: change > 0 ? 'good' as const : 'calm' as const }))
    : data.prices.map(({ id, at, was, became, undone }) => ({
      id, at: when(at), title: `${rupees(was)} → ${rupees(became)}`, icon: 'money' as const,
      detail: undone ? 'Undone' : mayChange && id === latest?.id && became === data.product.price && <Do className="link" action={async () => { await api('ops/products/undo', 'POST', { ids: [id] }); await onDone(); }} done={`The price is ${rupees(was)} again.`}>Undo</Do>,
    }));
  return (
    <section className="panel pr-late">
      <header><h2>Changes</h2><Tabs label="Changes to show" options={[['stock', 'Stock'], ['price', 'Price']]} chosen={what} onChoose={setWhat} /></header>
      {list.length ? <Timeline items={list} /> : <Empty icon={what === 'stock' ? 'box' : 'money'} title={`No ${what} changes yet`}>{what === 'stock' ? 'New orders and your own changes appear here.' : 'When you change the price, you can take it back here.'}</Empty>}
    </section>
  );
}

export default function ProductPage({ id, editing }: { id: string; editing: boolean }) {
  const { data, error, reload } = useLive<PageData>(`ops/products/${id}`);
  const [view, setView] = useState(1);
  const [deleting, setDeleting] = useState(false);
  const { can } = useMe();
  const mayChange = can('PUT', '/products');
  if (!data) return <Loading error={error} />;
  const { product, health, sold, before, ended, returned, rating, reviews } = data;
  const { cost } = product;
  const days = sold ? Math.floor((product.stock * 30) / sold) : null;
  const left = cost === undefined ? null : leftOf({ price: product.price, cost });
  return (
    <>
      <a className="link pr-back" href="#/products"><Icon name="back" />All products</a>
      <section className="panel pr-top">
        <div className="pr-gallery">
          <Pic key={view} id={id} view={view} large />
          {product.photos > 1 && <div>{Array.from({ length: product.photos }, (_, index) => <button key={index} aria-label={`Photo ${index + 1}`} aria-pressed={view === index + 1} onClick={() => setView(index + 1)}><Pic id={id} view={index + 1} /></button>)}</div>}
        </div>
        <div className="pr-facts">
          <div className="buttons">{health && <StateBadge state={health.state} />}{product.hidden ? <Badge kind="none">Off sale</Badge> : !product.stock && <Badge kind="failed">Sold out</Badge>}{product.own && <Badge kind="new">Added by you</Badge>}</div>
          <h1>{product.name}</h1>
          <p className="muted">{[KIND[product.kind], FOR[product.gender], product.colour, product.material].filter(Boolean).join(' · ')}</p>
          <p className="pr-price"><b>{rupees(product.price)}</b>{product.was > product.price && <s>{rupees(product.was)}</s>}{left && <span className={left.thin ? 'pr-thin' : ''}>{left.rupees > 0 ? `You keep ${rupees(left.rupees)}, or ${left.percent}%` : `You lose ${rupees(-left.rupees)} on each sale`}</span>}</p>
          <p>{product.about}</p>
          <div className="buttons">
            {mayChange && <a className="main" href={`#/products/${id}/edit`}><Icon name="edit" />Change details</a>}
            {!product.hidden && <a className="plain" href={`/#/p/${id}`} target="_blank" rel="noreferrer"><Icon name="open" />Open in the shop</a>}
            {can('PUT', '/watchlist') && <Do className="plain" action={() => api(`ops/watchlist/product/${id}`, 'PUT', {})} done={`${product.name} is on your watchlist.`}><Icon name="star" />Watch</Do>}
            {mayChange && (product.photos > 0 || !product.hidden) && <Do className="plain" action={async () => { await api(`ops/products/${id}`, 'PUT', { hidden: !product.hidden }); await reload(); }} done={product.hidden ? 'Shoppers can buy it now.' : 'Shoppers no longer see it.'}>{product.hidden ? 'Put on sale' : 'Take off sale'}</Do>}
            {mayChange && data.mayDelete && <button className="plain" onClick={() => setDeleting(true)}>Delete</button>}
          </div>
        </div>
      </section>
      <div className="kpis pr-kpis">
        <Kpi label="Sold in 30 days" change={<Change now={sold} before={before} />}><Count value={sold} format={(value) => String(Math.round(value))} /></Kpi>
        <Kpi label="In stock" change={<span className={`change ${days !== null && days < 14 ? 'down' : ''}`}>{!product.stock ? 'Sold out' : days === null ? 'None sold in 30 days' : `Lasts about ${days} ${days === 1 ? 'day' : 'days'}`}</span>}>{product.stock}</Kpi>
        <Kpi label="Rating" change={<span className="change">{reviews ? `${reviews} ${reviews === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}</span>}>{reviews ? <>{rating.toFixed(1)} <Stars value={rating} /></> : '–'}</Kpi>
        <Kpi label="Came back" change={<span className="change">{ended ? `of ${ended} finished orders in 90 days` : 'No finished orders yet'}</span>}>{returned}</Kpi>
      </div>
      <div className="pr-columns">
        <div>
          <section className="panel"><header><h2>Pieces sold each week</h2><small>Last 13 weeks</small></header>
            {data.weeks.some(({ pieces }) => pieces) ? <Weeks weeks={data.weeks} /> : <Empty icon="chart" title="Nobody ordered it yet">{can('GET', '/campaigns') ? <>Tell your customers about it in a campaign.<a className="plain" href="#/campaigns">Open the campaigns</a></> : 'Its sales show up here after the first order.'}</Empty>}</section>
          <section className="panel pr-late"><header><h2>Reviews</h2>{reviews > 0 && can('GET', '/reviews') && <a href="#/reviews">All reviews</a>}</header>
            {data.written.length ? <ReviewList reviews={data.written} onDone={reload} /> : <Empty icon="star" title="No reviews yet">Shoppers can write one after their delivery.</Empty>}</section>
        </div>
        <div>
          {health && (
            <section className="panel">
              <header><h2>Product health</h2><a href="#/products/health">All products</a></header>
              <div className="pr-health"><Dial value={health.score} size={96} /><Parts parts={health.parts} /></div>
              {health.step && <div className="pr-step"><div><b>Next step</b><p>{health.step.why}</p></div><StepButton id={id} step={health.step} className="main" onDone={reload} /></div>}
            </section>
          )}
          <History data={data} onDone={reload} />
        </div>
      </div>
      {data.samples && <p className="muted">{SAMPLES}</p>}
      <Suspense fallback={null}>{editing && mayChange && <ProductForm edit={{ product: { ...product, cost: cost! }, ownPhotos: data.ownPhotos }} onClose={() => go(`products/${id}`)} onSaved={() => { reload(); go(`products/${id}`); }} />}</Suspense>
      {deleting && <Modal title={`Delete ${product.name}?`} onClose={() => setDeleting(false)} footer={<><button className="plain" onClick={() => setDeleting(false)}>Keep it</button><Do className="danger" action={async () => { await api(`ops/products/${id}`, 'DELETE'); go('products'); }} done="Deleted.">Delete for good</Do></>}>
        <p>Its photos and texts go too, and you cannot undo this. If you only want to hide it, take it off sale.</p></Modal>}
    </>
  );
}
