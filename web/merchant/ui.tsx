/** Small pieces that every dashboard page uses. */

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { productById } from '../../src/catalogue';
import type { OrderStatus, ShopOrder } from '../../src/orders';
import { useSlider } from '../shop/motion';

export type Order = ShopOrder & { next: OrderStatus[]; rescue: { status: string; rescued: boolean } | null };

export const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;
export const shortRupees = (amount: number) =>
  amount >= 100_000 ? `₹${+(amount / 100_000).toFixed(1)}L` : amount >= 1000 ? `₹${+(amount / 1000).toFixed(1)}k` : `₹${amount}`;
export const when = (at: number | string) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const go = (path: string) => { location.hash = `/${path}`; };

const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  products: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.5 8-4.500M12 12v9',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  rules: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  spark: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l.8 2.200L22 18l-2.2.8L19 21l-.8-2.200L16 18l2.2-.8z',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21',
  right: 'M10 6l6 6-6 6',
  check: 'M5 12.500l4.5 4.500L19 7.5',
  shop: 'M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  box: 'M4 8h16v12H4zM3 4h18v4H3zM10 12h4',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.500 20c0-3.500 3-6 6.500-6s6.500 2.500 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.500 2.800 3.500 5.500',
  megaphone: 'M4 10v4h3l9 5V5l-9 5zM19 9.500a4 4 0 0 1 0 5M7 14l1.500 6h2.500l-1.500-5',
  money: 'M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l7 7',
  idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3z',
  chat: 'M4 5h16v11H10l-5 4v-4H4z',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.1',
};
export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

export const STATUS: Record<OrderStatus, string> = {
  new: 'To pack', packed: 'To hand over', shipped: 'On the way', delivered: 'Delivered', failed: 'Delivery failed', returned: 'Returned', cancelled: 'Cancelled',
};
export const Badge = ({ kind, children }: { kind: string; children: ReactNode }) => <span className={`badge ${kind}`}>{children}</span>;

/** What the agent has reached with a customer whose delivery failed. */
export function rescueText({ status, rescue, chat }: Order): string | null {
  if (status !== 'failed') return null;
  if (!chat || !rescue) return 'No chat yet';
  if (rescue.rescued) return 'Rescued. Send it out again';
  return { open: 'The agent is chatting with the customer', needs_ops: 'The customer needs a person', closed: 'The customer does not want it', opted_out: 'The customer asked for no messages', resolved: 'Fixed with the customer' }[rescue.status] ?? null;
}

export const Thumb = ({ id }: { id: string }) => <img className="thumb" src={`/photos/${id}-400.webp`} alt="" width="44" height="44" loading="lazy" />;
export const itemNames = (order: ShopOrder) => order.lines.map(({ id, qty }) => `${productById(id)?.name}${qty > 1 ? ` × ${qty}` : ''}`).join(', ');

export function Tabs({ options, chosen, onChoose, label }: { options: [string, string, number?][]; chosen: string; onChoose: (value: string) => void; label: string }) {
  const box = useSlider<HTMLDivElement>(chosen);
  return (
    <div className="tabs" role="group" aria-label={label} ref={box}>
      {options.map(([value, text, count]) => (
        <button key={value} aria-pressed={value === chosen} onClick={() => onChoose(value)}>{text}{count !== undefined && <small>{count}</small>}</button>
      ))}
    </div>
  );
}

/** A panel that slides in from the right. Escape closes it. It sits outside the page, because the page's animation would move it. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [onClose]);
  return createPortal(
    <>
      <div className="shade" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={title}>
        <header><h2>{title}</h2><button className="round" onClick={onClose} aria-label="Close" autoFocus><Icon name="close" /></button></header>
        {children}
      </aside>
    </>,
    document.body,
  );
}

let show: ((message: string, bad?: boolean) => void) | undefined;
export const toast = (message: string, bad = false) => show?.(message, bad);

export function Toast() {
  const [message, setMessage] = useState({ text: '', bad: false, open: false });
  useEffect(() => {
    let timer = 0;
    show = (text, bad = false) => {
      setMessage({ text, bad, open: true });
      clearTimeout(timer);
      timer = window.setTimeout(() => setMessage((old) => ({ ...old, open: false })), 4000);
    };
    return () => { show = undefined; };
  }, []);
  return <div className={`toast ${message.open ? 'is-open' : ''} ${message.bad ? 'bad' : ''}`} role="status">{message.text}</div>;
}

/** A button that waits for its action and shows the result. */
export function Do({ action, done, className = '', children }: { action: () => Promise<unknown>; done?: string; className?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={className} disabled={busy} onClick={async (event) => {
      event.stopPropagation();
      setBusy(true);
      try {
        await action();
        if (done) toast(done);
      } catch (problem) {
        toast((problem as Error).message, true);
      }
      setBusy(false);
    }}>{children}</button>
  );
}
export const Loading = ({ error }: { error?: string }) => (error ? <p className="empty" role="alert">{error}</p> : <div className="loading" aria-label="Loading"><i /><i /><i /></div>);
