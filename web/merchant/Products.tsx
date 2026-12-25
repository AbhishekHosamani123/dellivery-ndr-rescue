/** The catalogue: every product with its price, stock and rating, changes to many at once, and what shoppers wrote. */

import { lazy, Suspense, useState } from 'react';
import type { Product } from '../../src/catalogue';
import { leftOf, topicsIn } from '../../src/product-rules';
import { api, useLive } from './api';
import { DataTable, saveCsv, type Column } from './DataTable';
import { Empty, Note, Switch } from './kit';
import { useMe } from './me';
import { KIND } from './Overview';
import { Left, Pic, Stars, TOPIC, type Review } from './product-bits';
import type { What } from './ProductsChange';
import { Badge, Do, go, Icon, Loading, PageTitle, rupees, Tabs, toast, when } from './ui';

const ProductPage = lazy(() => import('./ProductPage'));
const ProductForm = lazy(() => import('./ProductForm'));
const ProductImport = lazy(() => import('./ProductImport'));
const ProductsChange = lazy(() => import('./ProductsChange'));

/** `cost` is missing for the order team, which sees no profit. */
export type Item = Product & { stock: number; cost?: number; hidden: boolean; own?: boolean; sold: number; rating: number | null; reviews: number };

/** A number that saves when you press Enter or leave the box. */
function NumberBox({ value, label, prefix, onSave }: { value: number; label: string; prefix?: string; onSave: (value: number) => Promise<unknown> }) {
  const [typed, setTyped] = useState<string | null>(null);
  async function save() {
    if (typed === null) return;
    const wanted = typed.trim() === '' ? NaN : Number(typed);
    if (wanted !== value) {
      try {
        if (Number.isNaN(wanted)) throw new Error('Please type a number.');
        await onSave(wanted);
        toast('Saved. The shop shows it now.');
      } catch (problem) {
        toast((problem as Error).message, true);
      }
    }
    setTyped(null);
  }
  return (
    <span className="number" onClick={(event) => event.stopPropagation()}>{prefix}<input inputMode="numeric" aria-label={label} value={typed ?? value} onChange={(event) => setTyped(event.target.value)}
      onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></span>
  );
}

/** `argument` is a product, a product and /edit, or one of the lists low, off and own. `new` and `import` open their panel. */
export function Products({ argument }: { argument: string }) {
  const [first, second] = argument.replace(/^find\//, '').split('/');
  return first && !['low', 'off', 'own', 'new', 'import'].includes(first) ? <ProductPage key={first} id={first} editing={second === 'edit'} /> : <Catalogue place={first} />;
}

function Catalogue({ place }: { place: string }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [chosen, setChosen] = useState(new Set<string>());
  const [what, setWhat] = useState<What | null>(null);
  const [last, setLast] = useState<{ text: string; changes: number[] } | null>(null);
  const mayChange = useMe().can('PUT', '/products');
  const { data, error, reload } = useLive<Item[]>('ops/products');
  if (!data) return <Loading error={error} />;
  const lists: Record<string, Item[]> = { '': data, low: data.filter((item) => !item.hidden && item.stock <= 5), off: data.filter(({ hidden }) => hidden), own: data.filter(({ own }) => own) };
  const list = place in lists ? place : '';
  const shown = lists[list].filter((item) => (!kind || item.kind === kind) && `${item.name} ${KIND[item.kind]}`.toLowerCase().includes(q.trim().toLowerCase()));
  const picked = data.filter(({ id }) => chosen.has(id));
  const seesProfit = data.some(({ cost }) => cost !== undefined);
  const left = (item: Item) => leftOf({ price: item.price, cost: item.cost! });
  const change = async (id: string, body: object) => { await api(`ops/products/${id}`, 'PUT', body); await reload(); };
  const box = (item: Item, key: 'price' | 'cost' | 'stock', name: string) => (mayChange ? <NumberBox prefix={key === 'stock' ? undefined : '₹'} label={`${name} of ${item.name}`} value={item[key]!} onSave={(value) => change(item.id, { [key]: value })} /> : key === 'stock' ? item.stock : rupees(item[key]!));
  const save = () => saveCsv('products', [['Name', 'Kind', 'Price', 'Old price', ...(seesProfit ? ['Cost'] : []), 'Stock', 'Text', 'Colour', 'Material', 'Sold in 30 days', 'Rating', 'On sale'],
    ...shown.map((item) => [item.name, KIND[item.kind], item.price, item.was, ...(seesProfit ? [item.cost!] : []), item.stock, item.about, item.colour ?? '', item.material ?? '', item.sold, item.rating?.toFixed(1) ?? '', item.hidden ? 'no' : 'yes'])]);
  const pieces = shown.reduce((sum, { stock }) => sum + stock, 0);
  const costs: Column<Item>[] = [
    { key: 'cost', label: 'Your cost', value: (item) => item.cost!, cell: (item) => box(item, 'cost', 'Cost') },
    { key: 'left', label: 'You keep', right: true, value: (item) => left(item).percent, cell: (item) => <Left price={item.price} cost={item.cost!} /> },
  ];
  return (
    <>
      <PageTitle title="Catalogue" about="Change a price or the stock, and the shop shows it at once.">
        <button className="plain" onClick={save}><Icon name="download" />Export</button>
        {mayChange && <><a className="plain" href="#/products/import">Import a file</a><a className="main" href="#/products/new"><Icon name="plus" />Add a product</a></>}
      </PageTitle>
      {last && <div className="pr-last"><Note tone="good" icon="check" title={last.text}><div className="buttons">
        <Do className="small" action={async () => { await api('ops/products/undo', 'POST', { ids: last.changes }); setLast(null); await reload(); }} done="Everything is as it was before.">Undo</Do>
        <button className="small" onClick={() => setLast(null)}>Close</button></div></Note></div>}
      <DataTable name="catalogue" rows={shown} id={({ id }) => id} onOpen={({ id }) => go(`products/${id}`)} chosen={mayChange ? chosen : undefined} onChosen={mayChange ? setChosen : undefined}
        empty={q || kind ? 'No product fits. Try another word or kind.' : list === 'low' ? 'Nothing is running out.' : list === 'off' ? 'Every product is on sale.' : 'You have not added a product yet.'}
        tools={<>
          <Tabs label="Products to show" options={[['', 'All', data.length], ['low', 'Running out', lists.low.length], ['off', 'Off sale', lists.off.length], ['own', 'Added by you', lists.own.length]]} chosen={list} onChoose={(value) => go(`products/${value}`.replace(/\/$/, ''))} />
          <label className="search"><Icon name="search" /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search products" aria-label="Search products" /></label>
          <select aria-label="Kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">Every kind</option>{Object.entries(KIND).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </>}
        footer={<span>{shown.length} {shown.length === 1 ? 'product' : 'products'} · {pieces.toLocaleString('en-IN')} pieces{seesProfit && ` · ${rupees(shown.reduce((sum, item) => sum + item.stock * item.cost!, 0))} of stock at your cost`}</span>}
        columns={[
          { key: 'name', label: 'Product', value: ({ name }) => name, cell: (item) => <div className={`cell ${item.hidden ? 'off' : ''}`}><Pic id={item.id} /><div><a href={`#/products/${item.id}`} onClick={(event) => event.stopPropagation()}>{item.name}</a><small>{KIND[item.kind]}{item.was > item.price && ` · was ${rupees(item.was)}`}</small></div></div> },
          { key: 'price', label: 'Price', value: ({ price }) => price, cell: (item) => box(item, 'price', 'Price') },
          ...(seesProfit ? costs : []),
          { key: 'stock', label: 'Stock', value: ({ stock }) => stock, cell: (item) => <>{box(item, 'stock', 'Stock')}{!item.stock ? <small className="low">Sold out</small> : item.stock <= 5 && <small className="low">Running out</small>}</> },
          { key: 'sold', label: 'Sold in 30 days', right: true, value: ({ sold }) => sold, cell: ({ sold }) => sold },
          { key: 'rating', label: 'Rating', right: true, value: ({ rating }) => rating ?? 0, cell: ({ rating, reviews }) => (rating ? <span className="pr-rating"><Icon name="star" />{rating.toFixed(1)}<small>{reviews} {reviews === 1 ? 'review' : 'reviews'}</small></span> : <span className="muted">None yet</span>) },
          { key: 'state', label: 'On sale', value: ({ hidden }) => Number(hidden), cell: (item) => (!item.photos ? <a className="badge needs_ops" href={`#/products/${item.id}/edit`} onClick={(event) => event.stopPropagation()}>Needs a photo</a>
            : mayChange ? <span onClick={(event) => event.stopPropagation()}><Switch on={!item.hidden} label={`${item.name} is on sale`} onChange={(on) => change(item.id, { hidden: !on }).then(() => toast(on ? 'Shoppers can buy it now.' : 'Shoppers no longer see it.'), (problem) => toast(problem.message, true))} /></span>
              : <Badge kind={item.hidden ? 'none' : 'delivered'}>{item.hidden ? 'Off sale' : 'On sale'}</Badge>) },
        ]} />
      <div className={`bulk ${picked.length ? 'is-open' : ''}`} inert={!picked.length} role="region" aria-label="Chosen products">
        <b>{picked.length} chosen</b>
        <button className="small" onClick={() => setWhat('price')}>Change prices</button>
        <button className="small" onClick={() => setWhat('stock')}>Change stock</button>
        <button className="small" onClick={() => setWhat('sale')}>On or off sale</button>
        <button className="round" aria-label="Choose none" onClick={() => setChosen(new Set())}><Icon name="close" /></button>
      </div>
      <Suspense fallback={null}>
        {what && picked.length > 0 && <ProductsChange items={picked} what={what} onClose={() => setWhat(null)} onDone={(text, changes) => { setWhat(null); setChosen(new Set()); setLast({ text, changes }); reload(); }} />}
        {mayChange && place === 'new' && <ProductForm onClose={() => go('products')} onSaved={(id) => go(`products/${id}`)} />}
        {mayChange && place === 'import' && <ProductImport onClose={() => go('products')} onDone={() => go('products/off')} />}
      </Suspense>
    </>
  );
}

/** The merchant's answer, or the box to write one. */
function Answer({ review, onDone }: { review: Review; onDone: () => Promise<unknown> }) {
  const [text, setText] = useState<string | null>(null);
  const mayChange = useMe().can('POST', '/reviews');
  if (text !== null) return (
    <div className="pr-write">
      <textarea aria-label="Your answer" rows={2} maxLength={400} autoFocus value={text} onChange={(event) => setText(event.target.value)} placeholder={review.stars <= 3 ? 'Say sorry, and tell them what you will do.' : 'Say thank you in your own words.'} />
      <div className="buttons">
        <Do className="main" action={async () => { await api(`ops/reviews/${review.id}/answer`, 'POST', { text }); await onDone(); setText(null); }} done={text.trim() ? 'Shoppers see your answer below the review.' : 'Your answer is gone.'}>Save the answer</Do>
        <button className="plain" onClick={() => setText(null)}>Cancel</button>
      </div>
    </div>
  );
  if (review.answer) return <blockquote><b>Your answer</b>{review.answer}{mayChange && <button className="link" onClick={() => setText(review.answer)}>Change</button>}</blockquote>;
  return mayChange && <button className="link pr-reply" onClick={() => setText('')}><Icon name="chat" />Answer</button>;
}

export function ReviewList({ reviews, showProduct, onDone }: { reviews: Review[]; showProduct?: boolean; onDone: () => Promise<unknown> }) {
  const mayChange = useMe().can('POST', '/reviews');
  return (
    <ul className="pr-reviews">{reviews.map((one) => (
      <li key={one.id} className={one.hidden ? 'off' : ''}>
        {showProduct && <a href={`#/products/${one.product}`} aria-label={one.name}><Pic id={one.product} /></a>}
        <div>
          <header><Stars value={one.stars} />{showProduct && <a href={`#/products/${one.product}`}>{one.name}</a>}<small>{when(one.at)}</small>{one.sample && <Badge kind="none">Sample</Badge>}{one.hidden && <Badge kind="needs_ops">Hidden</Badge>}
            {mayChange && <Do className="small" action={async () => { await api(`ops/reviews/${one.id}`, 'POST', { hidden: !one.hidden }); await onDone(); }} done={one.hidden ? 'Shoppers see it again.' : 'Shoppers no longer see it.'}>{one.hidden ? 'Show' : 'Hide'}</Do>}</header>
          <p>{one.text || 'No text, only stars.'}</p>
          <Answer review={one} onDone={onDone} />
        </div>
      </li>
    ))}</ul>
  );
}

const PAGE = 20;

export function Reviews() {
  const { data, error, reload } = useLive<Review[]>('ops/reviews');
  const [stars, setStars] = useState(0);
  const [product, setProduct] = useState('');
  const [list, setList] = useState('');
  const [most, setMost] = useState(PAGE);
  if (!data) return <Loading error={error} />;
  const title = <PageTitle title="Reviews" about="What shoppers wrote after their delivery." />;
  if (!data.length) return <>{title}<section className="panel"><Empty icon="star" title="No reviews yet">Shoppers can write one after their order was delivered.</Empty></section></>;
  const open = data.filter(({ hidden }) => !hidden);
  const mine = open.filter((one) => !product || one.product === product);
  const average = mine.reduce((sum, one) => sum + one.stars, 0) / (mine.length || 1);
  const topics = topicsIn(mine).filter(({ times }) => times);
  const waiting = (one: Review) => !one.hidden && one.stars <= 3 && !one.answer;
  const shown = data.filter((one) => (!product || one.product === product) && (!stars || one.stars === stars) && (list === 'open' ? waiting(one) : list === 'hidden' ? one.hidden : true));
  const names = [...new Map(data.map((one) => [one.product, one.name]))].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <>
      {title}
      <div className="two">
        <section className="panel pr-average">
          <div><b>{average.toFixed(1)}</b><Stars value={average} /><small>{mine.length} {mine.length === 1 ? 'review' : 'reviews'}</small></div>
          <ul>{[5, 4, 3, 2, 1].map((value) => {
            const count = mine.filter((one) => one.stars === value).length;
            return <li key={value}><button aria-pressed={stars === value} onClick={() => setStars(stars === value ? 0 : value)}><span>{value}<Icon name="star" /></span><span className="pr-bar"><i style={{ width: `${(count / (mine.length || 1)) * 100}%` }} /></span><b>{count}</b></button></li>;
          })}</ul>
        </section>
        <section className="panel">
          <header><h2>What unhappy shoppers write about</h2></header>
          {topics.length ? <>
            <ul className="pr-topics">{topics.map(({ topic, times }) => <li key={topic}><b>{times}</b>{TOPIC[topic]}</li>)}</ul>
            <p className="muted">Counted in reviews with 3 stars or less. Say it honestly in the text, and fewer parcels come back.</p>
            <a className="small" href={product ? `#/products/writer/${product}` : '#/products/health'}>{product ? 'Write a better text' : 'See which products need work'}</a>
          </> : <p className="muted">Nothing that people complain about here.</p>}
        </section>
      </div>
      <section className="panel table-panel">
        <div className="tools">
          <Tabs label="Reviews to show" options={[['', 'All', data.length], ['open', 'Needs an answer', data.filter(waiting).length], ['hidden', 'Hidden', data.length - open.length]]} chosen={list} onChoose={setList} />
          <select aria-label="Product" value={product} onChange={(event) => setProduct(event.target.value)}><option value="">Every product</option>{names.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          {stars > 0 && <button className="small" onClick={() => setStars(0)}>Only {stars} {stars === 1 ? 'star' : 'stars'}<Icon name="close" /></button>}
        </div>
        {shown.length ? <ReviewList reviews={shown.slice(0, most)} showProduct onDone={reload} /> : <p className="empty">{list === 'open' ? 'You answered every unhappy review.' : 'No reviews here.'}</p>}
        <footer><span>{data.some(({ sample }) => sample) && 'Reviews marked “Sample” are made up, so you can see how this page works. Shoppers see the same mark.'}</span>
          {shown.length > most && <button className="small" onClick={() => setMost(most + PAGE)}>Show {Math.min(PAGE, shown.length - most)} more</button>}</footer>
      </section>
    </>
  );
}
