/** Small pieces that every dashboard page uses. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { productById } from '../../src/catalogue';
import type { OrderStatus, ShopOrder } from '../../src/orders';
import type { OrderExtras } from '../../src/tasks';
import { calm, usePill } from './motion';

export type Order = ShopOrder & OrderExtras & { next: OrderStatus[]; rescue: { status: string; rescued: boolean } | null };

export const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;
export const shortRupees = (amount: number) =>
  amount >= 100_000 ? `₹${+(amount / 100_000).toFixed(1)}L` : amount >= 1000 ? `₹${+(amount / 1000).toFixed(1)}k` : `₹${amount}`;
export const when = (at: number | string) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** How long ago something happened, in words. */
export function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : when(at);
}
export const go = (path: string) => { location.hash = `/${path}`; };
/** Opens the AI chat beside the page. With a text it asks at once, with a skill it follows the steps of that job. */
export const askAi = (text = '', skill = '') => dispatchEvent(new CustomEvent('ask-ai', { detail: { text, skill } }));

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
  tasks: 'M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M11 6.500h9M11 12.500h9M11 18.500h9',
  team: 'M4 5h16v14H4zM4 10h16M10 10v9',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sidebar: 'M4 5h16v14H4zM9.500 5v14',
  columns: 'M4 5h16v14H4zM9.300 5v14M14.700 5v14',
  guide: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 16.500v.1',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  down: 'M7 10l5 5 5-5',
  up: 'M12 19V6M6 11l6-6 6 6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20c.5-3.500 3.500-5.500 7.500-5.500s7 2 7.500 5.500',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  plus: 'M12 5v14M5 12h14',
  star: 'M12 4l2.400 5.200 5.600.6-4.200 3.800 1.200 5.600L12 16.300 7 19.200l1.200-5.600L4 9.800l5.600-.6z',
  chart: 'M4 4v16h16M8 15l3.500-4.500 3 2.500L19 7',
  bell: 'M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6zM10 19.500a2.200 2.200 0 0 0 4 0',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  pin: 'M12 21s-6.500-5.700-6.500-11a6.500 6.500 0 0 1 13 0c0 5.300-6.500 11-6.500 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-1.500 5.500A3.500 3.500 0 0 0 7 18a2.500 2.500 0 0 0 5 .5V6a2 2 0 0 0-3-2zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 1.500 5.500A3.500 3.500 0 0 1 17 18a2.500 2.500 0 0 1-5 .5V6a2 2 0 0 1 3-2z',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3.500-5.500-1S12 7 12 7zM12 7c2-4 6-3.500 5.500-1S12 7 12 7z',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
  phone: 'M7 3h10v18H7zM11 18h2',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
  back: 'M10 6l-6 6 6 6M4 12h16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2',
};
export type IconName = keyof typeof ICONS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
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
  const track = usePill<HTMLDivElement>(chosen);
  return (
    <div className="tabs" role="group" aria-label={label} ref={track}>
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

/** A figure that counts up to its new value. */
export function Count({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown, setShown] = useState(calm.matches ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (calm.matches || document.hidden) { from.current = value; setShown(value); return; }
    const start = performance.now();
    const first = from.current;
    let frame = 0;
    const step = (now: number) => {
      const part = Math.min(1, (now - start) / 600);
      from.current = first + (value - first) * (1 - (1 - part) ** 3);
      setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown)}</>;
}

/** `points` compares percentages, which are never shown as a change in per cent. `good` says which way is good news. */
export function Change({ now, before, points, good = 'up' }: { now: number; before: number; points?: boolean; good?: 'up' | 'down' }) {
  if (!before) return <span className="change">No earlier data</span>;
  const change = Math.round((points ? now - before : ((now - before) / before) * 100) * 10) / 10;
  const kind = !change ? '' : (change > 0) === (good === 'up') ? 'up' : 'down';
  return <span className={`change ${kind}`}>{change ? `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}${points ? ' pts' : '%'}` : 'No change'}</span>;
}

/** A short line without axes, under a figure. */
export function Spark({ values }: { values: number[] }) {
  const top = Math.max(...values, 1);
  const low = Math.min(...values, 0);
  const x = (index: number) => (index / Math.max(1, values.length - 1)) * 200;
  const y = (value: number) => 30 - ((value - low) / (top - low || 1)) * 26;
  const line = smooth(values.map((value, index) => [x(index), y(value)]));
  return <svg className="spark" viewBox="0 0 200 32" preserveAspectRatio="none" aria-hidden="true"><path className="spark-fill" d={`${line}L200 32L0 32Z`} /><path className="spark-line" d={line} pathLength="1" /></svg>;
}

/** A soft curve that never goes above or below its points, so it shows no value that was not there. */
export function smooth(points: [number, number][]): string {
  if (points.length < 2) return points.length ? `M${points[0][0]} ${points[0][1]}h.1` : '';
  const slope = points.slice(1).map(([x, y], index) => (y - points[index][1]) / (x - points[index][0]));
  const tangent = points.map((_, index) => {
    const [a, b] = [slope[index - 1] ?? slope[0], slope[index] ?? slope.at(-1)!];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return points.slice(1).reduce((path, [x, y], index) => {
    const [px, py] = points[index];
    const third = (x - px) / 3;
    return `${path}C${(px + third).toFixed(1)} ${(py + tangent[index] * third).toFixed(1)} ${(x - third).toFixed(1)} ${(y - tangent[index + 1] * third).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }, `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`);
}

export const Avatar = ({ name }: { name: string }) => <span className="avatar" aria-hidden="true">{name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>;
/** One figure with its change and a small chart. */
export function Kpi({ label, children, change, spark, href }: { label: string; children: ReactNode; change?: ReactNode; spark?: number[]; href?: string }) {
  const inside = <><span>{label}</span><b>{children}</b>{change}{spark && <Spark values={spark} />}</>;
  return href ? <a className="kpi" href={href}>{inside}</a> : <div className="kpi">{inside}</div>;
}

export const PageTitle = ({ title, about, children }: { title: string; about: string; children?: ReactNode }) => (
  <div className="page-title"><div><h1>{title}</h1><p>{about}</p></div>{children && <div className="buttons">{children}</div>}</div>
);

export const DAYS: [string, string][] = [['7', '7 days'], ['30', '30 days'], ['90', '90 days']];

export interface ViewGroup { title: string; items: { id: string; label: string; count?: number; dot?: string }[] }
/** Ready lists beside a table. */
export function Views({ groups, chosen, onChoose, children }: { groups: ViewGroup[]; chosen: string; onChoose: (id: string) => void; children?: ReactNode }) {
  return (
    <aside className="views panel" aria-label="Lists">
      {children}
      {groups.map(({ title, items }) => (
        <div key={title}><h3>{title}</h3>
          {items.map(({ id, label, count, dot }) => <button key={id} aria-pressed={id === chosen} onClick={() => onChoose(id)}><i className={`dot ${dot ?? ''}`} />{label}{count !== undefined && <small>{count.toLocaleString('en-IN')}</small>}</button>)}
        </div>
      ))}
    </aside>
  );
}

export const Copy = ({ text, label = 'Copy' }: { text: string; label?: string }) => (
  <div className="copy"><code>{text}</code><Do className="small" action={() => navigator.clipboard.writeText(text)} done="Copied."><Icon name="copy" />{label}</Do></div>
);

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
export const Loading = ({ error }: { error?: string }) => (error ? <p className="empty" role="alert">{error}</p> : <div className="loading" role="status" aria-label="Loading"><i /><i /><i /><i /><i /><i /></div>);
