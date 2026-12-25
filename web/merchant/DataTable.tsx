/** One table for every list: sorting, choosing columns, ticking rows. On a phone each row becomes a card. */

import { useState, type ReactNode } from 'react';
import { Icon } from './ui';

export interface Column<Row> {
  key: string;
  label: string;
  cell: (row: Row) => ReactNode;
  /** Makes the column sortable. */
  value?: (row: Row) => number | string;
  right?: boolean;
  /** Stays in view when the table is wider than the screen. */
  stick?: boolean;
  /** Hidden until the person asks for it. */
  extra?: boolean;
}
interface Props<Row> {
  /** Remembers the chosen columns in this browser. */
  name: string;
  rows: Row[];
  columns: Column<Row>[];
  id: (row: Row) => string;
  onOpen?: (row: Row) => void;
  chosen?: Set<string>;
  onChosen?: (chosen: Set<string>) => void;
  /** For lists that the server sorts, because it sends one page at a time. */
  sort?: { key: string; up: boolean; keys: string[]; onSort: (key: string, up: boolean) => void };
  tools?: ReactNode;
  footer?: ReactNode;
  empty: string;
}

const read = (name: string): string[] | null => {
  try { return JSON.parse(localStorage.getItem(`columns-${name}`) ?? 'null'); } catch { return null; }
};

export function DataTable<Row>({ name, rows, columns, id, onOpen, chosen, onChosen, sort, tools, footer, empty }: Props<Row>) {
  const [hidden, setHidden] = useState<string[]>(() => read(name) ?? columns.filter(({ extra }) => extra).map(({ key }) => key));
  const [own, setOwn] = useState<{ key: string; up: boolean } | null>(null);
  const seen = columns.filter(({ key }, index) => !index || !hidden.includes(key));
  const by = sort ?? own;
  const value = !sort && own ? columns.find(({ key }) => key === own.key)?.value : undefined;
  const list = value ? [...rows].sort((a, b) => { const [x, y] = [value(a), value(b)]; return (x < y ? -1 : x > y ? 1 : 0) * (own!.up ? 1 : -1); }) : rows;
  const press = (key: string) => {
    const up = by?.key === key ? !by.up : false;
    if (sort) sort.onSort(key, up);
    else setOwn({ key, up });
  };
  const change = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((one) => one !== key) : [...hidden, key];
    setHidden(next);
    localStorage.setItem(`columns-${name}`, JSON.stringify(next));
  };
  const all = rows.length > 0 && rows.every((row) => chosen?.has(id(row)));
  const tick = (ids: string[], on: boolean) => {
    const next = new Set(chosen);
    ids.forEach((one) => (on ? next.add(one) : next.delete(one)));
    onChosen!(next);
  };
  return (
    <section className="panel table-panel">
      <div className="tools">{tools}
        <details className="menu"><summary className="small"><Icon name="columns" />{seen.length} of {columns.length} columns</summary>
          <div>{columns.slice(1).map(({ key, label }) => <label key={key}><input type="checkbox" checked={!hidden.includes(key)} onChange={() => change(key)} />{label}</label>)}</div>
        </details>
      </div>
      <div className="table-scroll">
        <table className="table">
          <thead><tr>
            {onChosen && <th className="tick"><input type="checkbox" aria-label="Choose all on this page" checked={all} onChange={() => tick(rows.map(id), !all)} /></th>}
            {seen.map(({ key, label, right, stick, value: sortable }) => (
              <th key={key} className={`${right ? 'right' : ''} ${stick ? 'stick' : ''}`} aria-sort={by?.key === key ? (by.up ? 'ascending' : 'descending') : undefined}>
                {(sort ? sort.keys.includes(key) : sortable) ? <button onClick={() => press(key)}>{label}<span aria-hidden="true">{by?.key === key ? (by.up ? ' ↑' : ' ↓') : ''}</span></button> : label}
              </th>
            ))}
          </tr></thead>
          <tbody>
            {list.map((row) => {
              const key = id(row);
              return (
                <tr key={key} className={`${onOpen ? 'opens' : ''} ${chosen?.has(key) ? 'is-chosen' : ''}`} onClick={onOpen && (() => onOpen(row))}>
                  {onChosen && <td className="tick" onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`Choose ${key}`} checked={!!chosen?.has(key)} onChange={(event) => tick([key], event.target.checked)} /></td>}
                  {seen.map((column, index) => <td key={column.key} data-label={index ? column.label : undefined} className={`${column.right ? 'right' : ''} ${column.stick ? 'stick' : ''}`}>{column.cell(row)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="empty">{empty}</p>}
      {footer && <footer>{footer}</footer>}
    </section>
  );
}

export function Pages({ page, total, size, name, onPage }: { page: number; total: number; size: number; name: string; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <><span>{total ? `${((page - 1) * size + 1).toLocaleString('en-IN')} to ${Math.min(total, page * size).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} ${name}` : `No ${name}`}</span>
      <button className="small" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button><span className="page-of">Page {page} of {pages}</span><button className="small" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></>
  );
}

/** Downloads what is on screen. A cell that a spreadsheet could read as a formula is made plain text. */
export function saveCsv(name: string, rows: (string | number)[][]) {
  const cell = (value: string | number) => `"${(typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : String(value)).replaceAll('"', '""')}"`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  link.download = `${name}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
