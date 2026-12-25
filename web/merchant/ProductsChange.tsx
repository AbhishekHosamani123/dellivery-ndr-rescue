/** Changes price, stock or sale for many products at once, and shows the result before it is saved. */

import { useState } from 'react';
import { afterChange, leftOf, type ManyChange } from '../../src/product-rules';
import { api } from './api';
import { Chips, Modal, Note } from './kit';
import { Left, Pic } from './product-bits';
import type { Item } from './Products';
import { Do, rupees, Tabs } from './ui';

export type What = 'price' | 'stock' | 'sale';

export default function ProductsChange({ items, what: first, onClose, onDone }: { items: Item[]; what: What; onClose: () => void; onDone: (text: string, changes: number[]) => void }) {
  const [what, setWhat] = useState<What>(first);
  const [way, setWay] = useState('down');
  const [amount, setAmount] = useState('10');
  const [nine, setNine] = useState(false);
  const number = Number(amount);
  const fine = what === 'sale' || (amount.trim() !== '' && Number.isInteger(number) && number >= 0 && number <= (what === 'price' ? 90 : 10_000) && (what === 'stock' || number > 0));
  const change: ManyChange = !fine ? {} : what === 'price' ? { percent: way === 'up' ? number : -number, nine } : what === 'stock' ? (way === 'set' ? { stock: number } : { add: way === 'up' ? number : -number }) : { hidden: way !== 'up' };
  const rows = items.map((item) => ({ item, next: { ...afterChange(item, change), cost: item.cost! } })); // Who may change prices also sees the costs.
  const moving = rows.filter(({ item, next }) => next.price !== item.price || next.stock !== item.stock || (next.hidden !== item.hidden && (next.hidden || item.photos > 0)));
  const loss = what === 'price' ? rows.filter(({ next }) => leftOf(next).rupees <= 0).length : 0;
  const thin = what === 'price' ? rows.filter(({ next }) => leftOf(next).thin).length - loss : 0;
  const choose = (next: string) => { setWhat(next as What); setWay(next === 'price' ? 'down' : 'up'); setAmount('10'); };
  const count = `${moving.length} ${moving.length === 1 ? 'product' : 'products'}`;
  return (
    <Modal title={`Change ${items.length} ${items.length === 1 ? 'product' : 'products'}`} onClose={onClose} footer={<>
      <button className="plain" onClick={onClose}>Cancel</button>
      {moving.length > 0 && <Do className="main" action={async () => {
        const { changes } = await api<{ changes: number[] }>('ops/products/bulk', 'POST', { ids: moving.map(({ item }) => item.id), ...change });
        onDone(what === 'price' ? `${way === 'up' ? 'Raised' : 'Lowered'} the price of ${count} by ${number}%.` : what === 'stock' ? `Changed the stock of ${count}.` : `Put ${count} ${way === 'up' ? 'on' : 'off'} sale.`, changes);
      }}>Change {count}</Do>}
    </>}>
      <div className="pr-many">
        <Tabs label="What to change" options={[['price', 'Price'], ['stock', 'Stock'], ['sale', 'On sale']]} chosen={what} onChoose={choose} />
        <div className="pr-how">
          <Tabs label="How" options={what === 'price' ? [['down', 'Lower by'], ['up', 'Raise by']] : what === 'stock' ? [['up', 'Add'], ['down', 'Take away'], ['set', 'Set to']] : [['up', 'Put on sale'], ['down', 'Take off sale']]} chosen={way} onChoose={setWay} />
          {what !== 'sale' && <span className="number"><input inputMode="numeric" aria-label={what === 'price' ? 'Per cent' : 'Pieces'} value={amount} onChange={(event) => setAmount(event.target.value)} />{what === 'price' ? '%' : 'pieces'}</span>}
          {what === 'price' && <Chips label="Often used" options={['5', '10', '15', '20'].map((value) => [value, `${value}%`])} chosen={[amount]} onChange={(list) => setAmount(list.at(-1) ?? amount)} />}
          {what === 'price' && <label className="pr-check"><input type="checkbox" checked={nine} onChange={() => setNine(!nine)} />Make the new prices end in 9</label>}
        </div>
        {!fine && <Note tone="bad" icon="alert">{what === 'price' ? 'Type a whole number from 1 to 90.' : 'Type a whole number from 0 to 10,000.'}</Note>}
        {loss > 0 && <Note tone="bad" icon="alert" title={`You would lose money on ${loss} ${loss === 1 ? 'product' : 'products'}`}>Their new price is not higher than what they cost you.</Note>}
        {thin > 0 && <Note tone="warn" icon="alert" title={`${thin} ${thin === 1 ? 'product leaves' : 'products leave'} you less than 15%`}>One returned parcel, about ₹175, can take that away again.</Note>}
        <h3>After this change</h3>
        <ul className="pr-after">{rows.map(({ item, next }) => (
          <li key={item.id}><Pic id={item.id} /><b>{item.name}</b>
            <span>{what === 'price' ? <><s>{rupees(item.price)}</s> {rupees(next.price)}</> : what === 'stock' ? <><s>{item.stock}</s> {next.stock} in stock</> : !next.hidden && !item.photos ? 'Needs a photo first' : next.hidden ? 'Off sale' : 'On sale'}</span>
            {what === 'price' && <Left {...next} />}</li>
        ))}</ul>
      </div>
    </Modal>
  );
}
