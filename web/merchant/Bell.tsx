/** The bell in the top bar: what the shop wants to tell you. It stays away while the server has no alerts. */

import { useEffect, useState } from 'react';
import { api, useLive } from './api';
import { useMe } from './me';
import { ago, Icon } from './ui';

interface Alerts { unread: number; items: { id: string | number; at: number; title: string; detail: string; link: string; tone: string }[] }

export function Bell() {
  const { can } = useMe();
  const [known, setKnown] = useState(false);
  useEffect(() => { if (can('GET', '/alerts')) api('ops/alerts').then(() => setKnown(true), () => {}); }, []);
  const { data } = useLive<Alerts>(known ? 'ops/alerts' : null);
  if (!data?.items) return null;
  const { unread, items } = data;
  return (
    <details className="menu bell">
      <summary className="round" aria-label={unread ? `Alerts, ${unread} new` : 'Alerts'}><span key={unread} className={unread ? 'swings' : ''}><Icon name="bell" /></span>{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}</summary>
      <div>
        <h2>Alerts</h2>
        {items.length ? (
          <ul>{items.slice(0, 7).map(({ id, at, title, detail, link, tone }) => <li key={id}><a href={`#/${link.replace(/^#?\//, '')}`}><i className={`tone ${tone}`} /><span><b>{title}</b>{detail}<small>{ago(at)}</small></span></a></li>)}</ul>
        ) : <p className="muted">Nothing needs you right now.</p>}
        <a className="all-alerts" href="#/alerts">All alerts</a>
      </div>
    </details>
  );
}
