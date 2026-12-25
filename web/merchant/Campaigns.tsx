/** Offers to people who almost bought, and to customers worth bringing back. Nothing goes out before the merchant says yes. */

import { useCallback, useState } from 'react';
import { GROUPS, type Group } from '../../src/growth';
import type { Rules } from '../../src/offers';
import { api, useLive } from './api';
import { Approvals } from './Approvals';
import { Coupons } from './Coupons';
import { Field, Meter, Modal, Switch } from './kit';
import { useMe } from './me';
import { GroupSign, offers, persons, type Data, type Suggestion } from './offers';
import { Generate } from './Generate';
import { Results } from './Results';
import { Studio } from './Studio';
import { Badge, Do, Icon, Loading, PageTitle, rupees } from './ui';
import './campaigns.css';

/** The way to an order. The later someone left it, the closer they were. */
const ON_THE_WAY: Group[] = ['interested', 'cart', 'checkout'];
const TO_BRING_BACK: Group[] = ['sleeping', 'best', 'repeat', 'once'];
type Page = { data: Data; reload: () => Promise<unknown> };

const madeUp = ({ ready, real }: Suggestion) => (ready === real ? '' : real ? `${ready - real} of them are made up` : 'All made up, so you can try it');

function Tile({ one }: { one: Suggestion }) {
  const { group, name, about, people, ready, whatsapp, email, worth, least, percent } = one;
  return (
    <a className="cam-tile" href={`#/campaigns/${group}`}>
      <header><span className="cam-sign"><GroupSign group={group} /></span><h2>{name}</h2><Icon name="right" /></header>
      <p>{people ? about : 'Nobody now. People show up here ten minutes after they left.'}</p>
      <div className="cam-money"><b>{rupees(worth)}</b><span>{group === 'interested' ? 'is what they looked at' : 'waits in their carts'}</span></div>
      <Meter value={ready} of={people} label="Can get an offer" />
      <div className="cam-facts"><b>{persons(people)}</b><span>{ready ? `${ready} can get an offer, ${offers(least, percent)}` : people > 0 && 'All got an offer lately, or cannot get one'}</span><small>{[`Shop ${ready}`, `WhatsApp ${whatsapp}`, `Email ${email}`].join(' · ')}</small><small>{madeUp(one)}</small></div>
    </a>
  );
}

const Known = ({ one }: { one: Suggestion }) => (
  <a className="cam-known" href={`#/campaigns/${one.group}`}>
    <span className="cam-sign"><GroupSign group={one.group} /></span>
    <span><b>{one.name}</b><small>{one.about}</small></span>
    <span><b>{persons(one.people)}</b><small>{one.ready ? `${one.ready} can get ${offers(one.least, one.percent)}` : 'Nobody can get an offer now'}</small></span>
    <Icon name="right" />
    {one.rests && <small className="cam-rests"><Icon name="clock" />{one.rests}</small>}
  </a>
);

function SendingRules({ rules, onClose, reload }: { rules: Rules; onClose: () => void; reload: Page['reload'] }) {
  const [draft, setDraft] = useState(rules);
  const hour = (key: 'quietFrom' | 'quietTo') => <select value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}>{Array.from({ length: 24 }, (_, one) => <option key={one} value={one}>{one}:00</option>)}</select>;
  const number = (key: 'perWeek' | 'whatsappPerDay' | 'emailPerDay', most: number) => <input type="number" min={1} max={most} value={draft[key] || ''} onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })} />;
  const save = async () => { await api('ops/campaigns/rules', 'PUT', draft); await reload(); onClose(); };
  return (
    <Modal title="Sending rules" onClose={onClose} footer={<><button className="plain" onClick={onClose}>Cancel</button><Do className="main" action={save} done="Saved. The new rules count from now.">Save the rules</Do></>}>
      <p className="muted">They count for every campaign, also for the ones that run now. News about orders always goes out at once.</p>
      <div className="cam-rules">
        <Field label="No messages from" hint="Indian time.">{hour('quietFrom')}</Field>
        <Field label="until" hint="Messages wait and go out then.">{hour('quietTo')}</Field>
        <Field label="WhatsApp messages a day" hint="Many at once can get a number blocked.">{number('whatsappPerDay', 500)}</Field>
        <Field label="Emails a day">{number('emailPerDay', 500)}</Field>
        <Field label="Messages to one person in 7 days" hint="On WhatsApp and email together. Nobody gets two offers in one week.">{number('perWeek', 7)}</Field>
      </div>
      <div className="cam-switch"><Switch on={draft.control} onChange={(control) => setDraft({ ...draft, control })} label="Comparison group" /><span><b>Comparison group</b><small>In a campaign for 20 or more real people, one in ten gets no offer. Then you see whether the offer made the difference.</small></span></div>
    </Modal>
  );
}

function Opportunities({ data, reload }: Page) {
  const { suggestions, proposals, campaigns, rules } = data;
  const { can } = useMe();
  const mayChange = can('PUT', '/campaigns/rules');
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const close = useCallback(() => { setOpen(false); setMaking(false); }, []);
  const waiting = proposals.filter(({ state }) => state === 'waiting').length;
  const running = campaigns.filter(({ status }) => status === 'running' || status === 'planned').length;
  const find = (group: Group) => suggestions.find((one) => one.group === group)!;
  const connected = (on: boolean, link: string) => (on ? <Badge kind="delivered">Connected</Badge> : !can('GET', `/${link}`) ? <Badge kind="none">Not connected</Badge> : <a className="link" href={`#/${link}`}>Connect</a>);
  return (
    <>
      <PageTitle title="Opportunities" about="People who almost bought, and customers worth bringing back. Nothing is sent before you approve it, here or through your AI app.">
        {can('POST', '/campaigns') && <button className="main" onClick={() => setMaking(true)}><Icon name="spark" />Generate campaigns</button>}
        {mayChange && <button className="plain" onClick={() => setOpen(true)}><Icon name="rules" />Sending rules</button>}
      </PageTitle>
      <section className={`panel cam-strip ${rules.stopped ? 'is-stopped' : ''}`}>
        <div className="cam-switch">
          <Switch on={!rules.stopped} disabled={!mayChange} label="Offers may go out" onChange={(on) => { api('ops/campaigns/rules', 'PUT', { stopped: !on }).then(reload); }} />
          <span><b>{rules.stopped ? 'All offers are stopped' : 'Offers may go out'}</b><small>{rules.stopped ? 'Nobody sees or gets one until you switch this on.' : `Quiet from ${rules.quietFrom}:00 to ${rules.quietTo}:00. At most ${rules.perWeek} messages to one person in 7 days.`}</small></span>
        </div>
        <ul><li><Icon name="shop" />Shop <Badge kind="delivered">Always on</Badge></li><li><Icon name="chat" />WhatsApp {connected(data.whatsapp, 'whatsapp')}</li><li><Icon name="mail" />Email {connected(data.email, 'email')}</li></ul>
        {waiting + running > 0 && <div className="buttons">{waiting > 0 && <a className="small strong" href="#/campaigns/approve">{waiting} to approve</a>}{running > 0 && <a className="small" href="#/campaigns/results">{running} running</a>}</div>}
      </section>
      <div className="cam-path">{ON_THE_WAY.map((group) => <Tile key={group} one={find(group)} />)}</div>
      <section className="panel cam-list"><header><h2>Customers to bring back</h2></header>{TO_BRING_BACK.map((group) => <Known key={group} one={find(group)} />)}</section>
      {making && <Generate data={data} onClose={close} reload={reload} />}
      {open && <SendingRules rules={rules} onClose={close} reload={reload} />}
    </>
  );
}

/** `argument` is a group, or a group and one of its people. */
export function Campaigns({ tab, argument }: { tab: string; argument: string }) {
  const { data, error, reload } = useLive<Data>('ops/campaigns');
  const [group, rest] = argument.split('/');
  if (tab === 'coupons') return <Coupons />;
  if (!data) return <Loading error={error} />;
  if (tab === 'approve') return <Approvals data={data} reload={reload} />;
  if (tab === 'results') return <Results data={data} reload={reload} />;
  return group in GROUPS ? <Studio group={group as Group} rest={rest} data={data} reload={reload} /> : <Opportunities data={data} reload={reload} />;
}
