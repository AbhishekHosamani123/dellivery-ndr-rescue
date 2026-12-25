/** The bell in the top bar: what the shop wants to tell you. It stays away from people who may not see alerts. */

import type { Alert } from '../../src/alerts';
import { useLive } from './api';
import { useMe } from './me';
import { ago, Icon } from './ui';

interface Alerts { unread: number; items: Alert[] }

export function Bell() {
  const { can } = useMe();
  const { data } = useLive<Alerts>(can('GET', '/alerts') ? 'ops/alerts' : null);
  if (!data) return null;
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
