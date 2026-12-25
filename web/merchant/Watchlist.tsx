/** The products and cities that the merchant keeps an eye on, each with its sales and with the wishes that make an alert. */

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Watched, Watchlist as Data } from '../../src/automation-views';
import { allProducts } from '../../src/catalogue';
import { istDate } from '../../src/dates';
import { LIMITS, type Wishes, type WatchKind } from '../../src/watch';
import { api, useLive } from './api';
import { Empty, Note } from './kit';
import { useMe } from './me';
import { NumberIn } from './RuleSentence';
import { dayName } from './SalesChart';
import { Badge, Change, Do, Icon, Loading, PageTitle, rupees, smooth, Thumb, toast, when } from './ui';
import './watchlist.css';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const address = (kind: WatchKind, id: string) => `ops/watchlist/${kind}/${encodeURIComponent(id)}`;

export function Watchlist({ argument: _argument }: { argument: string }) {
  const { data, error, reload } = useLive<Data>('ops/watchlist');
  const mayChange = useMe().can('PUT', '/watchlist');
  if (!data) return <Loading error={error} />;
  const { items, cities } = data;
  async function send(kind: WatchKind, id: string, wishes: Partial<Wishes>, done: string) {
    try {
      await api(address(kind, id), 'PUT', wishes);
      toast(done);
    } catch (problem) {
      toast((problem as Error).message, true);
    }
    await reload();
  }
  const add = (kind: WatchKind, id: string, name: string) => send(kind, id, {}, `${name} is on your watchlist.`);
  return (
    <>
      <PageTitle title="Watchlist" about="Follow the products and cities that matter most. You get an alert when one of your wishes comes true." />
      {mayChange && <Add items={items} cities={cities} onAdd={add} />}
      {items.length ? <ul className="wa-cards">{items.map((item) => <Card key={`${item.kind} ${item.id}`} item={item} mayChange={mayChange} onWish={(wishes) => send(item.kind, item.id, wishes, 'Saved.')} onRemove={async () => { await api(address(item.kind, item.id), 'DELETE'); await reload(); }} />)}</ul>
        : (
          <section className="panel"><Empty icon="star" title="You do not follow anything yet.">
            <p>{mayChange ? 'Search above, or start with one of these.' : 'The owner or a manager can add products and cities.'}</p>
            {mayChange && <div className="buttons wa-first">{allProducts().slice(0, 3).map(({ id, name }) => <button key={id} className="small" onClick={() => add('product', id, name)}><Icon name="star" />{name}</button>)}{cities.slice(0, 2).map(({ name }) => <button key={name} className="small" onClick={() => add('city', name, name)}><Icon name="pin" />{name}</button>)}</div>}
          </Empty></section>
        )}
      {items.some(({ sample }) => sample) && <Note icon="idea">These charts count made-up sample orders too. Your alerts count only real orders.</Note>}
    </>
  );
}

/** A search over products and cities. Pressing a result adds it. */
function Add({ items, cities, onAdd }: { items: Watched[]; cities: Data['cities']; onAdd: (kind: WatchKind, id: string, name: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const words = text.trim().toLowerCase();
  const followed = (kind: WatchKind, id: string) => items.some((item) => item.kind === kind && item.id.toLowerCase() === id.toLowerCase());
  const products = allProducts().filter(({ name }) => name.toLowerCase().includes(words)).slice(0, 6);
  const places = cities.filter(({ name }) => name.toLowerCase().includes(words)).slice(0, 4);
  const typedCity = words.length > 2 && !products.length && !places.length;
  const pick = (kind: WatchKind, id: string, name: string) => { setText(''); onAdd(kind, id, name); };
  return (
    <section className="panel wa-add">
      <label className="search"><Icon name="search" /><input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search a product or a city to follow" aria-label="Search a product or a city to follow" /></label>
      {words && (
        <ul>
          {products.map(({ id, name }) => <li key={id}><button disabled={followed('product', id)} onClick={() => pick('product', id, name)}><Thumb id={id} /><span>{name}<small>{followed('product', id) ? 'You follow it already' : 'Product'}</small></span><Icon name={followed('product', id) ? 'check' : 'plus'} /></button></li>)}
          {places.map(({ name, orders }) => <li key={name}><button disabled={followed('city', name)} onClick={() => pick('city', name, name)}><i><Icon name="pin" /></i><span>{name}<small>{followed('city', name) ? 'You follow it already' : `City, ${orders} ${orders === 1 ? 'order' : 'orders'} in 60 days`}</small></span><Icon name={followed('city', name) ? 'check' : 'plus'} /></button></li>)}
          {typedCity && <li><button onClick={() => pick('city', text.trim(), text.trim())}><i><Icon name="pin" /></i><span>{text.trim()}<small>No product has this name. Follow it as a city.</small></span><Icon name="plus" /></button></li>}
        </ul>
      )}
    </section>
  );
}

function Card({ item, mayChange, onWish, onRemove }: { item: Watched; mayChange: boolean; onWish: (wishes: Partial<Wishes>) => void; onRemove: () => Promise<void> }) {
  const { kind, id, name, days, before, stock, left, price, last, wishes, now } = item;
  const wish = (key: 'under' | 'fall' | 'out', on: boolean, text: ReactNode, change: (on: boolean) => Partial<Wishes>) => (
    <li className={on ? '' : 'wa-off'}><label><input type="checkbox" checked={on} disabled={!mayChange} onChange={(event) => onWish(change(event.target.checked))} /><span>{text}</span></label>{now.includes(key) && <Badge kind={key === 'out' ? 'failed' : 'needs_ops'}>True now</Badge>}</li>
  );
  const number = (key: 'under' | 'fall', label: string) => <NumberIn value={wishes[key] ?? LIMITS[key].start} label={`${label} for ${name}`} disabled={!mayChange || wishes[key] === null} onSave={(value) => onWish({ [key]: value })} />;
  return (
    <li className="panel wa-card">
      <header>
        <a href={kind === 'product' ? `#/products/find/${id}` : '#/orders'}>{kind === 'product' ? <Thumb id={id} /> : <i><Icon name="pin" /></i>}<span><b>{name}</b><small>{kind === 'product' ? `${rupees(price!)}, ${stock ? `${stock} in stock` : 'sold out'}${stock && left !== null ? `, lasts ${left} ${left === 1 ? 'day' : 'days'}` : ''}` : 'City'}</small></span></a>
        {mayChange && <Do className="round wa-star" action={onRemove} done={`${name} is off your watchlist.`}><Icon name="star" /><span className="hidden-text">Stop following {name}</span></Do>}
      </header>
      <Sales name={name} days={days} before={before} />
      <ul className="wa-wishes" aria-label={`Tell me about ${name} when`}>
        <li className="wa-lead">Tell me when</li>
        {kind === 'product' && wish('under', wishes.under !== null, <>fewer than {number('under', 'Pieces')} are left</>, (on) => ({ under: on ? LIMITS.under.start : null }))}
        {kind === 'product' && wish('out', wishes.out, 'it is sold out', (on) => ({ out: on }))}
        {wish('fall', wishes.fall !== null, <>sales fall by more than {number('fall', 'Per cent')}%</>, (on) => ({ fall: on ? LIMITS.fall.start : null }))}
      </ul>
      <small className="wa-last">{last ? `${last.text}, ${when(last.at)}` : 'Nothing has happened yet'}</small>
    </li>
  );
}

const WIDTH = 300;
const HEIGHT = 74;

/** The sales added up day by day, so the line ends at the total. The dashed line is the same for the 30 days before. */
function Sales({ name, days, before }: { name: string; days: number[]; before: number[] }) {
  const [over, setOver] = useState<number | null>(null);
  const grow = (values: number[]) => values.map((_, index) => sum(values.slice(0, index + 1)));
  const [now, then] = [grow(days), grow(before)];
  const last = days.length - 1;
  const at = over ?? last;
  const top = Math.max(1, now[last], then[last]);
  const point = (value: number, index: number): [number, number] => [(index / last) * WIDTH, HEIGHT - 4 - (value / top) * (HEIGHT - 12)];
  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setOver(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  }
  function press(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setOver(Math.max(0, Math.min(last, at + move)));
  }
  const line = smooth(now.map(point));
  return (
    <div className="wa-sales">
      <p aria-live="polite"><b>{rupees(now[at])}</b>{over === null ? <><span>in 30 days</span><Change now={now[last]} before={then[last]} /></> : <span>up to {dayName(istDate(Date.now(), at - last))}</span>}</p>
      <div className="wa-chart" tabIndex={0} role="group" aria-label={`Sales of ${name}, added up day by day. Use the left and right arrow keys.`} onPointerMove={follow} onPointerLeave={() => setOver(null)} onKeyDown={press} onBlur={() => setOver(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"><g className="drawn"><path className="wa-area" d={`${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`} /><path className="before-line" d={smooth(then.map(point))} /><path className="now-line" d={line} /></g></svg>
        <i style={{ left: `${(at / last) * 100}%`, top: point(now[at], at)[1] }} />
      </div>
      <small className="wa-before"><i />30 days before: {rupees(then[at])}{over !== null && ' up to the same day'}</small>
    </div>
  );
}
