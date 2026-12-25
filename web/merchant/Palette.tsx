/** Ctrl+K: goes to a page, an order, a product, a customer, or a job for the AI. */

import { useEffect, useRef, useState } from 'react';
import { PRODUCTS } from '../../src/catalogue';
import { skillsFor } from '../../src/skills';
import { api } from './api';
import { useMe } from './me';
import { PAGES } from './nav';
import { go, itemNames, rupees, STATUS, type Order } from './ui';

interface Hit { kind: string; label: string; note?: string; path: string }

export function Palette({ onClose }: { onClose: () => void }) {
  const { actor, can } = useMe();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const wanted = q.trim().toLowerCase();
  useEffect(() => { box.current!.showModal(); }, []);
  useEffect(() => {
    setAt(0);
    setFound([]);
    if (wanted.length < 2) return;
    let old = false;
    const timer = setTimeout(async () => {
      const query = encodeURIComponent(wanted);
      const [orders, people] = await Promise.all([
        api<{ rows: Order[] }>(`ops/orders?q=${query}`).then(({ rows }) => rows, () => []),
        can('GET', '/customers') ? api<{ rows: { id: string; name: string; city: string; orders: number }[] }>(`ops/customers?q=${query}`).then(({ rows }) => rows, () => []) : [],
      ]);
      if (old) return;
      setFound([
        ...orders.slice(0, 6).map((order) => ({ kind: 'Order', label: `${order.id}, ${order.name}`, note: `${STATUS[order.status]} · ${rupees(order.total)} · ${itemNames(order)}`, path: `orders/${order.id}` })),
        ...people.slice(0, 4).map((one) => ({ kind: 'Customer', label: one.name, note: `${one.city} · ${one.orders} orders`, path: `customers/person/${encodeURIComponent(one.id)}` })),
      ]);
    }, 200);
    return () => { old = true; clearTimeout(timer); };
  }, [wanted]);
  const has = (...texts: string[]) => texts.join(' ').toLowerCase().includes(wanted);
  const hits: Hit[] = [
    ...PAGES.filter(({ needs, label, section, about }) => can('GET', needs) && has(label, section.label, about)).map(({ section, label, path }) => ({ kind: section.label, label, path })),
    ...found,
    ...(wanted ? PRODUCTS.filter(({ name }) => has(name)).slice(0, 5).map(({ name, id }) => ({ kind: 'Product', label: name, path: `products/find/${id}` })) : []),
    ...skillsFor(actor.role).filter(({ title, about, ask }) => has(title, about, ask)).map(({ id, title, about }) => ({ kind: 'Ask AI', label: title, note: about, path: `ai/${id}` })),
  ];
  const open = (hit?: Hit) => { if (hit) { go(hit.path); onClose(); } };
  const move = (next: number) => {
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <dialog className="palette" ref={box} onClose={onClose} onClick={(event) => event.target === box.current && onClose()} aria-label="Search">
      <input autoFocus value={q} onChange={(event) => setQ(event.target.value)} placeholder="Go to a page, or search an order, product or customer" role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={hits.length ? `hit-${at}` : undefined}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); move(Math.min(hits.length - 1, at + 1)); }
          if (event.key === 'ArrowUp') { event.preventDefault(); move(Math.max(0, at - 1)); }
          if (event.key === 'Enter') { event.preventDefault(); open(hits[at]); }
        }} />
      <ul id="hits" role="listbox" ref={list}>
        {hits.map((hit, index) => <li key={hit.kind + hit.path} id={`hit-${index}`} role="option" aria-selected={index === at} onPointerMove={() => setAt(index)} onClick={() => open(hit)}><span>{hit.kind}</span><b>{hit.label}</b>{hit.note && <small>{hit.note}</small>}</li>)}
        {!hits.length && <li className="empty">Nothing found.</li>}
      </ul>
      <footer><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></footer>
    </dialog>
  );
}
