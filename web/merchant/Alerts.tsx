/** Everything that needs attention, and which alerts the merchant wants to get. */

import { useState } from 'react';
import { ALERTS, type Alert, type AlertKind } from '../../src/alerts';
import type { AlertSettings } from '../../src/automation-views';
import { api, useLive } from './api';
import { Empty, Note, Switch } from './kit';
import { useMe } from './me';
import { RuleSentence } from './RuleSentence';
import { Badge, Do, go, Icon, Loading, PageTitle, Tabs, toast, when, type IconName } from './ui';
import './alerts.css';

const ICON: Record<AlertKind, IconName> = {
  order: 'orders', waits: 'clock', delivery: 'truck', stock: 'box', review: 'star', campaign: 'megaphone', rule: 'bolt', connection: 'plug', sales: 'chart', returns: 'back', goal: 'check', watch: 'pin',
};
const TITLE = 'Alerts';
const ABOUT = 'What needs you now. The shop looks every 15 minutes, and tells you about a new order at once.';

/** `argument` is `settings` or empty. */
export function Alerts({ argument }: { argument: string }) {
  const { data, error } = useLive<{ unread: number; items: Alert[] }>('ops/alerts');
  const { can } = useMe();
  const maySet = can('PUT', '/alerts');
  const [all, setAll] = useState(false);
  if (!data) return <Loading error={error} />;
  const { items, unread } = data;
  const settings = argument === 'settings' && maySet;
  const chosen = settings ? 'settings' : all ? 'all' : 'new';
  const choose = (value: string) => { setAll(value === 'all'); go(value === 'settings' ? 'alerts/settings' : 'alerts'); };
  const read = can('POST', '/alerts/read') ? (ids?: number[]) => api('ops/alerts/read', 'POST', { ids }) : undefined;
  return (
    <>
      <PageTitle title={TITLE} about={ABOUT}>{read && unread > 0 && !settings && <Do className="plain" action={() => read()} done="All alerts are read."><Icon name="check" />Mark all as read</Do>}</PageTitle>
      <div className="al-tabs"><Tabs label="Alerts to show" chosen={chosen} onChoose={choose} options={[['new', 'New', unread], ['all', 'All', items.length], ...(maySet ? [['settings', 'Choose your alerts'] as [string, string]] : [])]} /></div>
      {settings ? <Settings /> : <List items={all ? items : items.filter((one) => !one.read && !one.solved)} all={all} maySet={maySet} onRead={read} onAll={() => choose('all')} />}
    </>
  );
}

function List({ items, all, maySet, onRead, onAll }: { items: Alert[]; all: boolean; maySet: boolean; /** Not there for a person who may only look. */ onRead?: (ids: number[]) => Promise<unknown>; onAll: () => void }) {
  if (!items.length) {
    return (
      <section className="panel"><Empty icon="bell" title={all ? 'No alerts yet.' : 'Nothing new. All is well.'}>
        <p>When something needs you, you see it here first.</p>
        {all ? maySet && <a className="main" href="#/alerts/settings">Choose your alerts</a> : <button className="plain" onClick={onAll}>Show older alerts</button>}
      </Empty></section>
    );
  }
  const today = new Date().toDateString();
  const days = [['Today', items.filter(({ at }) => new Date(at).toDateString() === today)], ['Earlier', items.filter(({ at }) => new Date(at).toDateString() !== today)]] as const;
  return (
    <section className="panel al-list">
      {days.filter(([, list]) => list.length).map(([name, list]) => (
        <div key={name}><h3>{name}</h3>
          <ul>{list.map(({ id, at, title, detail, link, tone, kind, read, solved }) => (
            <li key={id} className={read || solved ? 'al-read' : ''}>
              <a href={`#/${link}`} onClick={() => { if (!read) onRead?.([id]).catch(() => {}); }}>
                <i className={tone}><Icon name={ICON[kind]} /></i>
                <span><b>{title}</b><small>{detail}</small></span>
                <span className="al-when"><small>{when(at)}</small>{solved ? <Badge kind="delivered">Solved</Badge> : !read && <Badge kind="new">New</Badge>}</span>
              </a>
              {onRead && !read && !solved && <Do className="round" action={() => onRead([id])}><Icon name="check" /><span className="hidden-text">Mark “{title}” as read</span></Do>}
            </li>
          ))}</ul>
        </div>
      ))}
    </section>
  );
}

function Settings() {
  const { data, error } = useLive<AlertSettings>('ops/alerts/settings');
  if (!data) return <Loading error={error} />;
  const { address, stopped, kinds } = data;
  async function change(body: { kind: AlertKind; on?: boolean; email?: boolean; settings?: object }) {
    try {
      await api('ops/alerts/settings', 'PUT', body);
      toast('Saved.');
    } catch (problem) {
      toast((problem as Error).message, true);
    }
  }
  return (
    <>
      {stopped && <div className="al-note"><Note tone="warn" icon="alert" title="All rules are stopped.">Alerts that come from a rule do not reach you now. <a className="link" href="#/automation">Start the rules again</a></Note></div>}
      <section className="panel al-settings">
        <header><h2>Tell me about</h2><h2>Also by email</h2></header>
        <ul>{kinds.map(({ kind, on, email, settings }) => {
          const { name, about, rule } = ALERTS[kind];
          return (
            <li key={kind} className={on ? '' : 'al-off'}>
              <Switch on={on} label={name} onChange={(value) => change({ kind, on: value })} />
              <Icon name={ICON[kind]} />
              <div><b>{name}</b>{rule && settings ? <RuleSentence id={rule} settings={settings} onSave={(value) => change({ kind, settings: value })} /> : <p className="muted">{about}</p>}</div>
              <Switch on={email && !!address} disabled={!address || !on} label={`${name}, also by email`} onChange={(value) => change({ kind, email: value })} />
            </li>
          );
        })}</ul>
        <p className="muted">{address ? `Emails go only to ${address}, 20 a day at most.` : <>To get alerts by email too, <a className="link" href="#/email">connect your email</a> first.</>} An alert with numbers comes from a rule, so you see the same switch on the page <a className="link" href="#/automation">Rules</a>.</p>
      </section>
    </>
  );
}
