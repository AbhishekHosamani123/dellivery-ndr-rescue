import { useState } from 'react';
import type { Product } from '../../src/catalogue';
import { api, useLive } from './api';
import { DataTable } from './DataTable';
import { useMe } from './me';
import { KIND } from './Overview';
import { Do, go, Icon, Loading, PageTitle, rupees, Tabs, Thumb, toast, when } from './ui';

type Item = Product & { stock: number; cost: number; hidden: boolean; sold: number };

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
    <span className="number">{prefix}<input inputMode="numeric" aria-label={label} value={typed ?? value} onChange={(event) => setTyped(event.target.value)}
      onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></span>
  );
}

interface Review { id: number; product: string; name: string; stars: number; text: string; at: number; hidden: boolean }
export function Reviews() {
  const { data, error, reload } = useLive<Review[]>('ops/reviews');
  const mayChange = useMe().can('POST', '/reviews');
  if (!data) return <Loading error={error} />;
  return (
    <><PageTitle title="Reviews" about="What shoppers wrote after their delivery." /><section className="panel sent">
      <ul className="rows">{data.map((one) => (
        <li key={one.id}><Thumb id={one.product} /><span>{'★'.repeat(one.stars)}{'☆'.repeat(5 - one.stars)} {one.text}<small>{one.name} · {when(one.at)}{one.hidden && ' · Hidden'}</small></span>
          {mayChange && <Do className="small" action={async () => { await api(`ops/reviews/${one.id}`, 'POST', { hidden: !one.hidden }); await reload(); }} done={one.hidden ? 'Shoppers see it again.' : 'Shoppers no longer see it.'}>{one.hidden ? 'Show' : 'Hide'}</Do>}</li>
      ))}</ul>
      {!data.length && <p className="empty">No reviews yet. Shoppers can write one after their order was delivered.</p>}
    </section></>
  );
}

/** `argument` is low, off, or find/ and a product. */
export function Products({ argument }: { argument: string }) {
  const filter = ['low', 'off'].includes(argument) ? argument : '';
  const wanted = argument.startsWith('find/') ? argument.slice(5) : '';
  const [q, setQ] = useState('');
  const mayChange = useMe().can('PUT', '/products');
  const { data, error, reload } = useLive<Item[]>('ops/products');
  if (!data) return <Loading error={error} />;
  const low = data.filter((item) => !item.hidden && item.stock <= 5);
  const off = data.filter((item) => item.hidden);
  const shown = (filter === 'low' ? low : filter === 'off' ? off : data).filter((item) => (wanted ? item.id === wanted : `${item.name} ${KIND[item.kind]}`.toLowerCase().includes(q.toLowerCase())));
  const change = async (id: string, body: object) => { await api(`ops/products/${id}`, 'PUT', body); await reload(); };
  const box = (item: Item, key: 'price' | 'cost' | 'stock', name: string) => (mayChange ? <NumberBox prefix={key === 'stock' ? undefined : '₹'} label={`${name} of ${item.name}`} value={item[key]} onSave={(value) => change(item.id, { [key]: value })} /> : key === 'stock' ? item.stock : rupees(item[key]));
  const margin = (item: Item) => Math.round(((item.price - item.cost) / item.price) * 100);
  return (
    <>
      <PageTitle title="Products" about="Change a price or the stock, and the shop shows it at once." />
      <DataTable name="products" rows={shown} id={(item) => item.id} empty="No products here."
        tools={<>
          <Tabs label="Products to show" options={[['', 'All', data.length], ['low', 'Running out', low.length], ['off', 'Off sale', off.length]]} chosen={wanted ? '-' : filter} onChoose={(value) => go(`products/${value}`.replace(/\/$/, ''))} />
          {wanted ? <button className="small" onClick={() => go('products')}>Show all products</button> : <label className="search"><Icon name="search" /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search products" aria-label="Search products" /></label>}
        </>}
        columns={[
          { key: 'name', label: 'Product', value: (item) => item.name, cell: (item) => <div className={`cell ${item.hidden ? 'off' : ''}`}><Thumb id={item.id} /><div><b>{item.name}</b><small>{KIND[item.kind]}{item.was > item.price && ` · was ${rupees(item.was)}`}</small></div></div> },
          { key: 'price', label: 'Price', value: (item) => item.price, cell: (item) => box(item, 'price', 'Price') },
          { key: 'cost', label: 'Your cost', value: (item) => item.cost, cell: (item) => box(item, 'cost', 'Cost') },
          { key: 'margin', label: 'You keep', right: true, value: margin, cell: (item) => <>{margin(item)}%{item.cost >= item.price && <small className="low">You lose money</small>}</> },
          { key: 'stock', label: 'Stock', value: (item) => item.stock, cell: (item) => <>{box(item, 'stock', 'Stock')}{item.stock <= 5 && <small className="low">{item.stock ? 'Running out' : 'Sold out'}</small>}</> },
          { key: 'sold', label: 'Sold in 30 days', right: true, value: (item) => item.sold, cell: (item) => item.sold },
          { key: 'sale', label: 'On sale', value: (item) => Number(!item.hidden), cell: (item) => (mayChange ? <Do className={`switch ${item.hidden ? '' : 'on'}`} done={item.hidden ? 'The product is on sale again.' : 'The product is off sale.'} action={() => change(item.id, { hidden: !item.hidden })}><span className="hidden-text">{item.hidden ? `Put ${item.name} on sale` : `Take ${item.name} off sale`}</span></Do> : item.hidden ? 'No' : 'Yes') },
        ]} />
    </>
  );
}
