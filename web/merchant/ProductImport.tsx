/** Adds many products from a CSV file. Every row is checked in the browser first, so nothing is saved by surprise. */

import { useState } from 'react';
import { allProducts, setProducts } from '../../src/catalogue';
import { readFile } from '../../src/product-input';
import { api } from './api';
import { saveCsv } from './DataTable';
import { Note } from './kit';
import { KIND } from './Overview';
import { Badge, Do, Drawer, Icon, rupees, toast } from './ui';

const EXAMPLE = [['Name', 'Kind', 'Price', 'Old price', 'Cost', 'Stock', 'Text', 'Colour', 'Material'], ['Block Print Kurta', 'Shirts', 899, 1199, 420, 12, 'A light cotton kurta with a block print, for warm days and small celebrations.', 'Indigo', 'Cotton']];

export default function ProductImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);
  const open = async (file?: File) => { if (file) setText(await file.text()); };
  const rows = text && readFile(text, allProducts().map(({ name }) => name));
  const good = Array.isArray(rows) ? rows.filter(({ product }) => product).length : 0;
  return (
    <Drawer title="Add products from a file" onClose={onClose}>
      <div className="pr-import">
        <p>Use a table with one product in each row, saved as CSV. Excel and Google Sheets can do that.</p>
        <button className="link" onClick={() => saveCsv('shopi-example', EXAMPLE)}><Icon name="download" />Download an example</button>
        <label className={`pr-drop ${over ? 'is-over' : ''}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(event) => { event.preventDefault(); setOver(false); open(event.dataTransfer.files[0]); }}>
          <input type="file" accept=".csv,text/csv,text/plain" onChange={(event) => { open(event.target.files?.[0]); event.target.value = ''; }} />
          <Icon name="download" /><b>{text ? 'Choose another file' : 'Choose a file or drop it here'}</b><small>Name, Kind, Price, Cost, Stock and Text are needed.</small>
        </label>
        {typeof rows === 'string' && rows && <Note tone="bad" icon="alert" title="We cannot read this file">{rows}</Note>}
        {Array.isArray(rows) && (
          <>
            <Note tone={good === rows.length ? 'good' : good ? 'warn' : 'bad'} icon={good === rows.length ? 'check' : 'alert'} title={`${good} of ${rows.length} ${rows.length === 1 ? 'product is' : 'products are'} ready`}>
              {good < rows.length ? 'Rows with a problem are left out. Correct them in your file and choose it again.' : 'Nothing is saved yet. Look at the list first.'}
            </Note>
            <ol className="pr-rows">{rows.map(({ line, typed, product, problem }) => (
              <li key={line} className={problem ? 'bad' : ''}>
                <small>Row {line}</small>
                <div><b>{typed.name || 'No name'}</b><small>{product ? `${KIND[product.kind]} · ${rupees(product.price)} · cost ${rupees(product.cost)} · ${product.stock} in stock` : problem}</small></div>
                <Badge kind={problem ? 'failed' : 'delivered'}>{problem ? 'Problem' : 'Ready'}</Badge>
              </li>
            ))}</ol>
            <footer>
              <small>They stay off sale until you add a photo.</small>
              <button className="plain" onClick={onClose}>Cancel</button>
              {good > 0 && <Do className="main" action={async () => {
                const { added } = await api<{ added: number }>('ops/products/import', 'POST', { text });
                setProducts(await api('ops/products'));
                toast(`${added} ${added === 1 ? 'product' : 'products'} added.`);
                onDone();
              }}>Add {good} {good === 1 ? 'product' : 'products'}</Do>}
            </footer>
          </>
        )}
      </div>
    </Drawer>
  );
}
