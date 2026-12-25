/** The order for a supplier: change the pieces, download or print the list, then mark it as ordered. */

import { useState } from 'react';
import { istDate } from '../../src/dates';
import type { StockRow } from '../../src/restock';
import { api } from './api';
import { saveCsv } from './DataTable';
import { Field, Modal } from './kit';
import { dayName } from './SalesChart';
import { Do, Icon, rupees, Thumb } from './ui';

/** Puts a plain table on paper. The rest of the page is hidden while it prints. */
function printTable(title: string, about: string, rows: (string | number)[][]) {
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  const add = (parent: Element, tag: string, text: string | number = '') => { const element = document.createElement(tag); element.textContent = String(text); return parent.appendChild(element); };
  add(sheet, 'h1', title);
  add(sheet, 'p', about);
  const table = add(sheet, 'table');
  rows.forEach((cells, index) => { const row = add(table, 'tr'); cells.forEach((cell) => add(row, index ? 'td' : 'th', cell)); });
  document.body.append(sheet);
  addEventListener('afterprint', () => sheet.remove(), { once: true });
  window.print();
}

const UNREADY = 'Type how many pieces you order of each product, from 1 to 10,000.';

export function OrderList({ rows, onClose, onDone }: { rows: StockRow[]; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [due, setDue] = useState(istDate(Date.now(), Math.max(...rows.map(({ lead }) => lead))));
  const lines = rows.map((row) => ({ ...row, amount: Number(typed[row.id] ?? row.pieces) }));
  const ready = lines.every(({ amount }) => Number.isInteger(amount) && amount >= 1 && amount <= 10_000);
  const total = lines.reduce((sum, { amount, cost }) => sum + amount * cost, 0);
  const table = [['Product', 'In stock', 'Pieces to order', 'Cost each', 'Cost'], ...lines.map(({ name, stock, amount, cost }) => [name, stock, amount, cost, amount * cost]), ['Total', '', lines.reduce((sum, { amount }) => sum + amount, 0), '', total]];
  const message = [`Please send us this order by ${dayName(due)}:`, ...lines.map(({ name, amount }) => `${amount} x ${name}`)].join('\n');
  return (
    <Modal title={rows.length === 1 ? `Order ${rows[0].name}` : `Order ${rows.length} products`} onClose={onClose} footer={<>
      <button className="plain" disabled={!ready} onClick={() => saveCsv(`stock-order-${istDate(Date.now())}`, table)}><Icon name="download" />Download</button>
      <button className="plain" disabled={!ready} onClick={() => printTable('Stock order', `${dayName(istDate(Date.now()))}. To arrive by ${dayName(due)}.`, table)}><Icon name="print" />Print</button>
      <Do className="plain" action={async () => { if (!ready) throw new Error(UNREADY); await navigator.clipboard.writeText(message); }} done="Copied. Paste it into a message to your supplier."><Icon name="copy" />Copy</Do>
      <Do className="main" action={async () => {
        if (!ready) throw new Error(UNREADY);
        await api('ops/stock/orders', 'POST', { lines: lines.map(({ id, amount }) => ({ id, pieces: amount })), due });
        onDone();
      }} done="Saved. You find it under “On the way”.">Mark as ordered</Do>
    </>}>
      <p className="muted">Download, print or copy this list, and send it to your supplier. Shopi does not send it for you.</p>
      <ul className="rows st-order">
        {lines.map(({ id, name, stock, cost, amount }) => (
          <li key={id}><Thumb id={id} /><span><b>{name}</b><small>{stock} in stock, {rupees(cost)} each</small></span>
            <input type="number" min="1" max="10000" inputMode="numeric" aria-label={`Pieces of ${name}`} value={typed[id] ?? String(rows.find((row) => row.id === id)!.pieces || '')} onChange={(event) => setTyped({ ...typed, [id]: event.target.value })} />
            <b>{rupees(amount * cost)}</b></li>
        ))}
      </ul>
      <div className="st-order-end">
        <Field label="Expected on" hint="The day the pieces should be in your shop."><input type="date" value={due} min={istDate(Date.now())} max={istDate(Date.now(), 365)} onChange={(event) => setDue(event.target.value)} /></Field>
        <p>In all <b>{rupees(total)}</b></p>
      </div>
      {!ready && <p className="low" role="status">{UNREADY}</p>}
    </Modal>
  );
}
