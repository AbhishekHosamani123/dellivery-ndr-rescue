/** The merchant's own email address: connecting it, what was sent, what the letters look like, and who agreed to offers. */

import { useEffect, useState } from 'react';
import { MAILS_A_DAY, OFFER_HOURS, type Design, type MailKind, type MailRow, type MailState } from '../../src/mailbox';
import { api, useLive } from './api';
import { DataTable, Pages } from './DataTable';
import { EmailConnect } from './EmailConnect';
import { EmailDesigns, LetterView } from './EmailDesigns';
import { Empty, Field, Hero, Meter, Modal, Note, type Tile } from './kit';
import { useMe } from './me';
import { OwnerDoor } from './OwnerDoor';
import { Badge, Do, go, Loading, Tabs, when } from './ui';
import './Email.css';

const KIND: Record<MailKind, string> = { news: 'Order news', offer: 'Offer', confirm: 'Asks to confirm the address', report: 'Report', test: 'Test' };
const STATE: Record<MailRow['state'], [string, string]> = { queued: ['Waiting', 'needs_ops'], sending: ['Sending', 'packed'], sent: ['Sent', 'delivered'], failed: ['Failed', 'failed'], skipped: ['Not sent', 'none'] };
const LISTS: [string, string][] = [['all', 'All'], ['news', 'Order news'], ['offer', 'Offers'], ['waiting', 'Waiting'], ['failed', 'Failed']];

/** `seconds` between two looks at the server. */
function Sent({ seconds }: { seconds: number }) {
  const [list, setList] = useState('all');
  const [page, setPage] = useState(1);
  const { data, error } = useLive<{ rows: MailRow[]; total: number; pageSize: number }>(`ops/email/mails?list=${list}&page=${page}`, seconds);
  if (!data) return <Loading error={error} />;
  return (
    <DataTable name="mails" rows={data.rows} id={(one) => String(one.id)} empty={list === 'all' ? 'Nothing was sent yet. The next order with an email address sends the first letter.' : 'Nothing here.'}
      tools={<Tabs label="Letters" options={LISTS} chosen={list} onChoose={(next) => { setList(next); setPage(1); }} />}
      footer={<Pages page={page} total={data.total} size={data.pageSize} name="letters" onPage={setPage} />}
      columns={[
        { key: 'subject', label: 'Letter', cell: (one) => <><b>{one.subject}</b><small>{KIND[one.kind]}</small></> },
        { key: 'to', label: 'To', cell: (one) => (['test', 'report'].includes(one.kind) ? 'You' : <>{one.name ?? 'Customer'}<small>{one.to ?? 'Details deleted'}</small></>) },
        { key: 'state', label: 'State', cell: (one) => <><Badge kind={STATE[one.state][1]}>{STATE[one.state][0]}</Badge>{one.problem && <small className="mail-problem">{one.problem}</small>}</> },
        { key: 'opened', label: 'Link opened', cell: (one) => (one.opened ? <Badge kind="delivered">Yes</Badge> : one.state === 'sent' && one.name ? 'Not yet' : '–') },
        { key: 'at', label: 'When', right: true, cell: (one) => when(one.at) },
      ]} />
  );
}

function People({ data, mayChange }: { data: MailState; mayChange: boolean }) {
  const all = data.agreed + data.unconfirmed;
  return (
    <div className="two">
      <section className="panel mail-stack">
        <header><h2>People who agreed</h2><a href="#/customers">See your customers</a></header>
        {all ? <><p><b>{data.agreed} of {all}</b> {all === 1 ? 'person' : 'people'} who asked for offers confirmed the address.</p><Meter value={data.agreed} of={all} tone="good" label="Confirmed" /></>
          : <Empty icon="people" title="Nobody asked for offers yet"><p>Shoppers tick a box for it when they order.</p></Empty>}
        {data.unasked > 0 && mayChange && (
          <Note icon="mail" title={`${data.unasked} ${data.unasked === 1 ? 'person was' : 'people were'} not asked yet`}>
            <p>They ticked the box before you connected your address. Each of them gets one letter.</p>
            <Do className="small strong" action={() => api('ops/email/ask', 'POST')} done="The letters are in line. They go out one after the other.">Ask them to confirm</Do>
          </Note>
        )}
      </section>
      <section className="panel">
        <header><h2>How someone agrees</h2></header>
        <ol className="mail-steps">
          <li><span><b>They tick a box</b> in the shop when they order.</span></li>
          <li><span><b>They press a button</b> in our first letter. So nobody can sign up someone else.</span></li>
          <li><span><b>They get your offers</b>, from {OFFER_HOURS.from} in the morning to {OFFER_HOURS.until - 12} in the evening. One click in any letter stops them for good.</span></li>
        </ol>
      </section>
    </div>
  );
}

function Settings({ box, trouble, reload }: { box: NonNullable<MailState['box']>; trouble: boolean; reload: () => Promise<void> }) {
  const [name, setName] = useState(box.name);
  const [asking, setAsking] = useState(false);
  const [again, setAgain] = useState(trouble);
  return (
    <>
      <div className="two">
        <section className="panel mail-stack">
          <header><h2>Sender name</h2></header>
          <Field label="Name" hint="People see it in their inbox, and at the top of each letter."><input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} /></Field>
          <Do className="main" action={() => api('ops/email/name', 'PUT', { name })} done="Saved.">Save</Do>
        </section>
        <section className="panel mail-stack">
          <header><h2>Connection</h2></header>
          <dl className="mail-facts"><div><dt>Address</dt><dd>{box.address}</dd></div><div><dt>Server</dt><dd>{box.host}, port {box.port}</dd></div><div><dt>Password</dt><dd>Kept locked. Nobody can read it here.</dd></div></dl>
          <div className="buttons"><button className="plain" aria-expanded={again} onClick={() => setAgain(!again)}>Connect again or change it</button><button className="plain" onClick={() => setAsking(true)}>Disconnect</button></div>
        </section>
      </div>
      {again && <EmailConnect sender={box.name} onDone={async () => { await reload(); go('email'); }} />}
      {asking && (
        <Modal title="Disconnect your email?" onClose={() => setAsking(false)}
          footer={<><button className="plain" onClick={() => setAsking(false)}>Keep it</button><Do className="danger" action={() => api('ops/email/disconnect', 'POST')} done="Disconnected. The password is deleted.">Yes, disconnect</Do></>}>
          <p>Order news and offers stop at once, and letters that still wait are not sent. We delete the password. You can connect again at any time.</p>
        </Modal>
      )}
    </>
  );
}

/** Before an address is connected. */
function Welcome({ mayChange, reload }: { mayChange: boolean; reload: () => Promise<void> }) {
  const [design, setDesign] = useState<Design>('new');
  return (
    <>
      <Hero icon="mail" title="Email" about="Send order news, offers and reports from your own address. It is free, and needs no other service." tiles={[
        { label: 'Order news', value: 'By itself', note: 'Confirmed, on its way, delivered' },
        { label: 'Offers', value: 'After your yes', note: 'Only to people who agreed' },
        { label: 'Every day', value: `${MAILS_A_DAY} letters`, note: 'Your own mail always gets through' },
      ]} />
      <div className="mail-start">
        {mayChange ? <EmailConnect onDone={reload} /> : <section className="panel"><Empty icon="mail" title="No address is connected yet"><OwnerDoor>Log in to connect your email</OwnerDoor></Empty></section>}
        <section className="panel">
          <header><h2>What your customers get</h2><Tabs label="Letters" options={[['new', 'Order'], ['shipped', 'Delivery'], ['offer', 'Offer']]} chosen={design} onChoose={(next) => setDesign(next as Design)} /></header>
          <LetterView design={design} phone />
        </section>
      </div>
    </>
  );
}

const TABS: [string, string][] = [['', 'Sent'], ['designs', 'Designs'], ['people', 'People who agreed'], ['settings', 'Settings']];

export function Email({ argument }: { argument: string }) {
  const [sending, setSending] = useState(false);
  const seconds = sending ? 5 : 60;
  const { data, error, reload } = useLive<MailState>('ops/email', seconds);
  useEffect(() => setSending(!!data?.next && data.next < Date.now() + 60_000), [data]);
  const mayChange = useMe().can('POST', '/email/connect');
  if (!data) return <Loading error={error} />;
  const { box, trouble, today, waiting, failed, agreed, unconfirmed, next } = data;
  if (!box) return <Welcome mayChange={mayChange} reload={reload} />;
  const tabs = mayChange ? TABS : TABS.slice(0, 3);
  const tab = tabs.some(([id]) => id === argument) ? argument : '';
  const test = () => api('ops/email/test', 'POST');
  const tiles: Tile[] = [
    { label: 'Sent today', value: today, note: `of ${MAILS_A_DAY} at most` },
    { label: 'Waiting', value: waiting, note: !waiting ? 'Nothing waits' : next && next > Date.now() + 60_000 ? `Next: ${when(next)}` : 'Go out one by one', tone: trouble ? 'warn' : 'calm' },
    { label: 'Failed', value: failed, note: 'In the last 7 days', tone: failed ? 'bad' : 'calm' },
    { label: 'Agreed to offers', value: agreed, note: 'With a confirmed address', href: '#/email/people' },
    { label: 'Not confirmed yet', value: unconfirmed, note: 'They get no offers', href: '#/email/people' },
  ];
  return (
    <>
      <Hero icon="mail" title="Email" about={<span className="mail-status"><Badge kind={trouble ? 'needs_ops' : 'delivered'}>{trouble ? 'Waiting' : 'Connected'}</Badge>{box.address}</span>} tiles={tiles}>
        {mayChange && <Do className="plain" action={test} done="Sent. Look in your inbox, or in the spam folder.">Send me a test</Do>}
      </Hero>
      {trouble && (
        <div className="mail-trouble"><Note tone="warn" icon="alert" title="Letters are waiting">
          <p>{trouble} We also try again by ourselves.</p>
          {mayChange && <div className="buttons"><Do className="small" action={test} done="It works again. The letters go out now.">Try now</Do><a className="small" href="#/email/settings">Open the settings</a></div>}
        </Note></div>
      )}
      <div className="mail-tabs"><Tabs label="Email" options={tabs} chosen={tab} onChoose={(id) => go(id ? `email/${id}` : 'email')} /></div>
      {tab === '' && <Sent seconds={seconds} />}
      {tab === 'designs' && <EmailDesigns />}
      {tab === 'people' && <People data={data} mayChange={mayChange} />}
      {tab === 'settings' && <Settings box={box} trouble={!!trouble} reload={reload} />}
    </>
  );
}
