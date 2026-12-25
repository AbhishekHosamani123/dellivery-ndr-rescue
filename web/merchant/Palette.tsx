/** Ctrl+K: goes to a page, an order, a product or a customer, does small jobs, and hands anything else to the AI. */

import { Fragment, useEffect, useRef, useState } from 'react';
import { skillsFor } from '../../src/skills';
import { api, LOGGED_OUT, useLive } from './api';
import { best, fit, WORDS } from './find';
import { useMe } from './me';
import { PAGES } from './nav';
import { askAi, go, Icon, itemNames, rupees, STATUS, type IconName, type Order } from './ui';

/** `path` is the address to open. `run` does something else instead. */
interface Hit { group: string; icon: IconName; label: string; note?: string; path: string; run?: () => void }
interface Person { id: string; name: string; city: string; orders: number }

/** The addresses opened last on this computer. Which customer was looked at is never kept. */
const KEPT = 'opened';
const kept = () => JSON.parse(localStorage.getItem(KEPT) ?? '[]') as string[];
export function keep(address: string) {
  if (!address.startsWith('customers/') || PAGES.some(({ path }) => path === address)) localStorage.setItem(KEPT, JSON.stringify([address, ...kept().filter((one) => one !== address)].slice(0, 9)));
}

/** The name of a hit, with the typed letters marked. */
function Marked({ text, typed }: { text: string; typed: string }) {
  const at = typed ? text.toLowerCase().indexOf(typed) : -1;
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<mark>{text.slice(at, at + typed.length)}</mark>{text.slice(at + typed.length)}</>;
}

export function Palette({ onClose }: { onClose: () => void }) {
  const { actor, can, counts, needsOps, proposals } = useMe();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Hit[]>([]);
  const [looking, setLooking] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  const { data: products = [] } = useLive<{ id: string; name: string; price: number; stock: number }[]>('ops/products');
  const typed = q.trim().toLowerCase();
  useEffect(() => { box.current!.showModal(); }, []);
  useEffect(() => {
    setAt(0);
    setLooking(typed.length >= 2);
    if (typed.length < 2) return setFound([]);
    let old = false;
    const timer = setTimeout(async () => {
      const query = encodeURIComponent(typed);
      const [orders, people] = await Promise.all([
        api<{ rows: Order[] }>(`ops/orders?q=${query}`).then(({ rows }) => rows, () => []),
        can('GET', '/customers') ? api<{ rows: Person[] }>(`ops/customers?q=${query}`).then(({ rows }) => rows, () => []) : [],
      ]);
      if (old) return;
      setLooking(false);
      setFound([
        ...orders.slice(0, 5).map((order): Hit => ({ group: 'Orders', icon: 'orders', label: `Order ${order.id}`, note: `${order.name}, ${STATUS[order.status].toLowerCase()}, ${rupees(order.total)}, ${itemNames(order)}`, path: `orders/${order.id}` })),
        ...people.slice(0, 4).map((one): Hit => ({ group: 'Customers', icon: 'people', label: one.name, note: `${one.city}, ${one.orders} ${one.orders === 1 ? 'order' : 'orders'}`, path: `customers/person/${encodeURIComponent(one.id)}` })),
      ]);
    }, 200);
    return () => { old = true; clearTimeout(timer); };
  }, [typed]);

  const pages = PAGES.filter(({ needs }) => can('GET', needs)).map(({ section, label, path }): Hit => ({ group: 'Pages', icon: section.icon, label, note: section.label === label ? undefined : section.label, path }));
  const goods = products.map(({ id, name, price, stock }): Hit => ({ group: 'Products', icon: 'products', label: name, note: `${rupees(price)}, ${stock ? `${stock} in stock` : 'sold out'}`, path: `products/find/${id}` }));
  // The first one is the page that is open now.
  const last = kept().slice(1).flatMap((address): Hit[] => {
    const name = address.split('/').at(-1)!;
    const hit = pages.find(({ path }) => path === address) ?? goods.find(({ path }) => path.endsWith(`/${name}`)) ?? (/^orders\/.*\d/.test(address) && { icon: 'orders' as const, label: `Order ${name}`, path: address });
    return hit ? [{ ...hit, group: 'Opened last' }] : [];
  });
  const waiting: [label: string, count: number, icon: IconName, path: string][] = [['Pack new orders', counts.new ?? 0, 'orders', 'orders/new'], ['Help with failed deliveries', needsOps, 'truck', 'deliveries'], ['Look at campaigns to approve', proposals, 'megaphone', 'campaigns/approve']];
  const jobs: Hit[] = [
    ...(can('GET', '/orders.csv') ? [{ group: 'Do it now', icon: 'download' as const, label: 'Download all orders', note: 'A table for Excel', path: 'download', run: () => { location.href = '/api/ops/orders.csv'; } }] : []),
    { group: 'Do it now', icon: 'shop', label: 'Open the shop', note: 'As your customers see it', path: 'shop', run: () => open('/', '_blank', 'noopener') },
    { group: 'Do it now', icon: 'back', label: 'Log out', path: 'logout', run: async () => { await api('logout', 'POST'); dispatchEvent(new Event(LOGGED_OUT)); } },
  ];
  const hits: Hit[] = !typed ? [
    ...last.slice(0, 4),
    ...waiting.filter(([, count]) => count).map(([label, count, icon, path]): Hit => ({ group: 'Waits for you', icon, label, note: String(count), path })),
    ...pages, ...jobs,
  ] : [
    ...best(typed, pages, ({ label, note, path }) => [label, `${note} ${WORDS[path]}`]).slice(0, 6),
    ...(looking ? found.filter(({ label, note }) => fit(typed, label, note)) : found), // What was found for the letters before, as long as it still fits.
    ...best(typed, goods, ({ label }) => [label]).slice(0, 5),
    ...best(typed, jobs, ({ label, note }) => [label, note]),
    ...best(typed, skillsFor(actor.role), ({ title, about }) => [title, about]).slice(0, 4).map(({ id, title, about, ask }): Hit => ({ group: 'Let the AI do it', icon: 'spark', label: title, note: about, path: `ai/${id}`, run: () => askAi(ask, id) })),
    ...(looking ? [] : [{ group: 'Something else', icon: 'spark' as const, label: `Ask the AI “${q.trim()}”`, path: 'ask', run: () => askAi(q.trim()) }]),
  ];
  const take = ({ run, path }: Hit) => {
    onClose();
    if (run) run(); else go(path);
  };
  const move = (next: number) => {
    setAt(next);
    document.getElementById(`hit-${next}`)?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <dialog className="palette" ref={box} onClose={onClose} onClick={(event) => event.target === box.current && onClose()} aria-label="Search">
      <label><Icon name="search" /><input autoFocus value={q} onChange={(event) => setQ(event.target.value)} placeholder="Find a page, an order, a product or a customer" role="combobox" aria-label="Search" aria-expanded="true" aria-controls="hits" aria-activedescendant={hits.length ? `hit-${at}` : undefined}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); move(Math.min(hits.length - 1, at + 1)); }
          if (event.key === 'ArrowUp') { event.preventDefault(); move(Math.max(0, at - 1)); }
          if (event.key === 'Enter' && hits[at]) { event.preventDefault(); take(hits[at]); }
        }} /></label>
      <ul id="hits" role="listbox" aria-label="Results" aria-busy={looking}>
        {hits.map((hit, index) => (
          <Fragment key={`${hit.group} ${hit.path}`}>
            {hit.group !== hits[index - 1]?.group && <li role="presentation" className="hit-group">{hit.group}</li>}
            <li id={`hit-${index}`} role="option" aria-selected={index === at} onPointerMove={() => setAt(index)} onClick={() => take(hit)}><Icon name={hit.icon} /><b><Marked text={hit.label} typed={typed} /></b>{hit.note && <small>{hit.note}</small>}</li>
          </Fragment>
        ))}
        {looking && !hits.length && <li role="presentation" className="hit-group">Looking…</li>}
      </ul>
      <footer><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></footer>
    </dialog>
  );
}
