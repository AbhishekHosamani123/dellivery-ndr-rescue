import { useState } from 'react';
import type { Product } from '../../src/catalogue';
import { api, useLive } from './api';
import { KIND } from './Overview';
import { Do, go, Icon, Loading, rupees, Tabs, Thumb, toast, when } from './ui';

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
function Reviews() {
  const { data, error, reload } = useLive<Review[]>('ops/reviews');
  if (!data) return <Loading error={error} />;
  return (
    <section className="panel sent">
      <ul className="rows">{data.map((one) => (
        <li key={one.id}><Thumb id={one.product} /><span>{'★'.repeat(one.stars)}{'☆'.repeat(5 - one.stars)} {one.text}<small>{one.name} · {when(one.at)}{one.hidden && ' · Hidden'}</small></span>
          <Do className="small" action={async () => { await api(`ops/reviews/${one.id}`, 'POST', { hidden: !one.hidden }); await reload(); }} done={one.hidden ? 'Shoppers see it again.' : 'Shoppers no longer see it.'}>{one.hidden ? 'Show' : 'Hide'}</Do></li>
      ))}</ul>
      {!data.length && <p className="empty">No reviews yet. Shoppers can write one after their order was delivered.</p>}
    </section>
  );
}

export function Products({ filter }: { filter: string }) {
  const [q, setQ] = useState('');
  const { data, error, reload } = useLive<Item[]>('ops/products');
  if (!data) return <Loading error={error} />;
  const low = data.filter((item) => !item.hidden && item.stock <= 5);
  const off = data.filter((item) => item.hidden);
  const shown = (filter === 'low' ? low : filter === 'off' ? off : data).filter((item) => `${item.name} ${KIND[item.kind]}`.toLowerCase().includes(q.toLowerCase()));
  const change = async (id: string, body: object) => { await api(`ops/products/${id}`, 'PUT', body); await reload(); };
  return (
    <>
      <div className="page-title"><div><h1>Products</h1><p>Change a price or the stock, and the shop shows it at once.</p></div></div>
      <Tabs label="Products to show" options={[['', 'All', data.length], ['low', 'Running out', low.length], ['off', 'Off sale', off.length], ['reviews', 'Reviews']]} chosen={filter} onChoose={(value) => go(`products/${value}`.replace(/\/$/, ''))} />
      {filter === 'reviews' ? <Reviews /> : <section className="panel table-panel">
        <label className="search"><Icon name="search" /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search products" aria-label="Search products" /></label>
        <table className="table products-table">
          <thead><tr><th>Product</th><th>Price</th><th>Your cost</th><th>Stock</th><th>Sold in 30 days</th><th>On sale</th></tr></thead>
          <tbody>
            {shown.map((item) => (
              <tr key={item.id} className={item.hidden ? 'off' : ''}>
                <td><div className="cell"><Thumb id={item.id} /><div><b>{item.name}</b><small>{KIND[item.kind]}{item.was > item.price && ` · was ${rupees(item.was)}`}</small></div></div></td>
                <td data-label="Price"><NumberBox prefix="₹" label={`Price of ${item.name}`} value={item.price} onSave={(price) => change(item.id, { price })} /></td>
                <td data-label="Your cost"><NumberBox prefix="₹" label={`Cost of ${item.name}`} value={item.cost} onSave={(cost) => change(item.id, { cost })} />{item.cost >= item.price && <small className="low">You lose money</small>}</td>
                <td data-label="Stock"><NumberBox label={`Stock of ${item.name}`} value={item.stock} onSave={(stock) => change(item.id, { stock })} />{item.stock <= 5 && <small className="low">{item.stock ? 'Running out' : 'Sold out'}</small>}</td>
                <td data-label="Sold in 30 days">{item.sold}</td>
                <td data-label="On sale"><Do className={`switch ${item.hidden ? '' : 'on'}`} done={item.hidden ? 'The product is on sale again.' : 'The product is off sale.'} action={() => change(item.id, { hidden: !item.hidden })}><span className="hidden-text">{item.hidden ? `Put ${item.name} on sale` : `Take ${item.name} off sale`}</span></Do></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="empty">No products here.</p>}
      </section>}
    </>
  );
}
