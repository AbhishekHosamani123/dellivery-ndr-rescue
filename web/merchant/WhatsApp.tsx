/** Links the merchant's WhatsApp with a QR code, and shows what was sent. */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { phoneText, tickOf } from '../../src/chats';
import type { Link, LinkState } from '../../src/link';
import { api, useLive } from './api';
import { Empty, Hero, Modal, Note, type Tone } from './kit';
import { useMe } from './me';
import { cameToLink, OwnerDoor } from './OwnerDoor';
import { drawing, qr } from './qr';
import { Ticks } from './Ticks';
import { Do, Icon, Loading, when, type IconName } from './ui';
import './whatsapp.css';

interface Data extends Link {
  /** The time on the server, sent together with a code. */
  now?: number;
  subscribers: number;
  out: number;
  day: { sent: number; offers: number; limit: number; arrived: number; read: number };
  messages: { id: number; offer: boolean; text: string; status: string; seen: string | null; at: number }[];
}

const STATE: Record<LinkState, [string, Tone]> = {
  off: ['Not set up', 'calm'], disconnected: ['Not connected', 'calm'], connecting: ['Waiting for your phone', 'warn'], expired: ['Not connected', 'calm'],
  connected: ['Connected', 'good'], reconnecting: ['Connecting again', 'warn'], logged_out: ['Link removed', 'bad'],
};
const STEPS = [
  ['Open WhatsApp on your phone', 'Take the number that shoppers should write to.'],
  ['Open Linked devices', 'Android: tap the three dots at the top. iPhone: tap Settings.'],
  ['Tap Link a device', 'Then hold the phone in front of the code.'],
];
const WORK: [IconName, string, string, string][] = [
  ['truck', 'Order news', 'When an order is packed, sent or delivered.', 'orders'],
  ['megaphone', 'Offers', 'For people who asked for messages. You approve each one.', 'campaigns'],
  ['spark', 'Shopping helper', 'The AI finds products and orders, day and night.', 'inbox'],
  ['chat', 'Rescue chat', 'Asks the customer when a delivery has failed.', 'deliveries'],
];
const LIMITS: [IconName, string, string][] = [
  ['user', 'Only people who joined get messages', 'They write to you first, from their order page. Messages from strangers and groups are ignored and not saved.'],
  ['close', 'STOP always works', 'One word from the customer ends all messages.'],
  ['clock', 'Offers go out slowly', 'One by one, at most 100 a day if you do not change it, and one a week for each person. Nothing goes out between 21:00 and 9:00.'],
  ['chat', 'Answers come at any time', 'At most 30 an hour for each person.'],
  ['bell', 'New messages can take 10 minutes', 'They come at once while this page or the inbox is open, and while people write.'],
];
const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function WhatsApp() {
  const [seconds, setSeconds] = useState(60);
  const { data, error } = useLive<Data>('ops/whatsapp?watch=1', seconds);
  const waiting = data?.state === 'connecting' || data?.state === 'reconnecting';
  useEffect(() => setSeconds(waiting ? 2 : 60), [waiting]); // Codes change, and a scan should show at once.
  if (!data) return <Loading error={error} />;
  const { state, phone, subscribers, out, day } = data;
  const [name, tone] = STATE[state];
  return (
    <>
      <Hero icon="phone" title="WhatsApp" about="Order news, offers, a shopping helper and the rescue chat, from your own number." tiles={[
        { label: 'Your number', value: name, note: phone ? phoneText(phone) : 'Link it once with a QR code', tone },
        { label: 'People who joined', value: subscribers.toLocaleString('en-IN'), note: out ? `${out} said STOP` : 'They wrote to you first', href: '#/inbox' },
        { label: 'Sent in 24 hours', value: day.sent.toLocaleString('en-IN'), note: `${day.offers} of at most ${day.limit} offers` },
        { label: 'Read', value: day.sent ? `${Math.round((day.read / day.sent) * 100)}%` : '–', note: day.sent ? `${day.arrived} of ${day.sent} arrived` : 'Nothing sent in 24 hours' },
      ]}><a className="plain" href="#/inbox"><Icon name="chat" />Open the inbox</a></Hero>
      <div className="wa-top">
        {phone ? <Linked link={data} /> : <Scan link={data} />}
        <section className="panel wa-limits">
          <h2>Who gets messages, and how many</h2>
          <ul>{LIMITS.map(([icon, title, text]) => <li key={title}><Icon name={icon} /><div><b>{title}</b><small>{text}</small></div></li>)}</ul>
        </section>
      </div>
      <section className="panel wa-sent">
        <header><h2>Last messages</h2>{data.messages.length > 0 && <a href="#/inbox">See the chats</a>}</header>
        {data.messages.length ? <ul>{data.messages.map(({ id, offer, text, status, seen, at }) => (
          <li key={id}><Icon name={offer ? 'megaphone' : 'chat'} /><p>{text}<small>{offer ? 'Offer' : 'Order or chat'} · {when(at)}</small></p><Ticks tick={tickOf(status, seen)} /></li>
        ))}</ul> : <Empty icon="chat" title="Nothing sent yet"><p>{phone ? 'Shoppers join from their order page. Your first message to them shows here.' : 'Link your number first. Every message then shows here, with its ticks.'}</p></Empty>}
      </section>
    </>
  );
}

/** The card with the code, and what to do on the phone. */
function Scan({ link }: { link: Data }) {
  const [asking, setAsking] = useState(false);
  const isOwner = useMe().can('POST', '/whatsapp/connect');
  const { state, problem, scanned } = link;
  const start = async () => {
    setAsking(true);
    try { await api('ops/whatsapp/connect', 'POST'); } finally { setAsking(false); }
  };
  useEffect(() => { if (isOwner && cameToLink() && (state === 'disconnected' || state === 'expired')) start().catch(() => {}); }, []);
  if (state === 'off') return <section className="panel wa-scan"><Note icon="plug" title="WhatsApp is not set up on this server yet, and everything else in the shop works." /></section>;
  const ready = state === 'connecting' && !scanned && !asking && link.qr;
  const busy = scanned ? 'Phone found. WhatsApp is getting ready.' : !asking && state !== 'connecting' ? '' : isOwner ? 'Asking WhatsApp for a code.' : 'The owner is linking a number now.';
  return (
    <section className="panel wa-scan">
      <div className="wa-how">
        <h2>{state === 'logged_out' ? 'The phone removed this link' : 'Link your WhatsApp'}</h2>
        <p>{state === 'logged_out' ? 'Shoppers get no messages now. Scan a new code to go on.' : 'Scan one code, and the shop can write for you. Your phone keeps working as before.'}</p>
        <ol>{STEPS.map(([title, text]) => <li key={title}><div><b>{title}</b><small>{text}</small></div></li>)}</ol>
        <Note tone="warn" icon="alert" title="Use a spare number">WhatsApp does not officially support this kind of link and can block a number that sends too much.</Note>
      </div>
      <div className="wa-code">
        <div className={`wa-frame ${ready ? 'is-ready' : busy ? 'is-busy' : ''}`}>
          {ready ? <Code key={link.qr} text={link.qr!} label="QR code to link WhatsApp" /> : <Code text="https://web.whatsapp.com" />}
          {!ready && <div className="wa-over" role="status">
            {busy ? <><i className="wa-wait" /><b>{busy}</b></> : <>
              {state === 'expired' && <p>Nobody scanned the last code.</p>}
              {isOwner ? <Do className="main" action={start}><Icon name="phone" />{state === 'disconnected' ? 'Show the QR code' : 'Show a new code'}</Do> : <OwnerDoor>Log in to see the QR code</OwnerDoor>}
            </>}
          </div>}
        </div>
        {ready && <Age link={link}><Do className="small" action={start}><Icon name="spark" />New code</Do></Age>}
        {!busy && problem && <p className="problem" role="alert">{problem}</p>}
      </div>
    </section>
  );
}

/** With the white edge that a camera needs. */
function Code({ text, label }: { text: string; label?: string }) {
  const grid = useMemo(() => qr(text), [text]);
  const size = grid.length + 8;
  return <svg viewBox={`-4 -4 ${size} ${size}`} shapeRendering="crispEdges" role={label && 'img'} aria-label={label} aria-hidden={label ? undefined : true}><path d={drawing(grid)} /></svg>;
}

/** How old the code is, and how long it can still be scanned. The clock of this computer can be wrong, so only the difference counts. */
function Age({ link, children }: { link: Data; children: ReactNode }) {
  const shift = useMemo(() => link.now! - Date.now(), [link]);
  const [, count] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => count((seconds) => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now() + shift;
  const age = Math.max(0, Math.round((now - link.madeAt!) / 1000));
  const left = Math.max(0, Math.round((link.until! - now) / 1000));
  return (
    <div className="wa-age">
      <p><b>{age < 2 ? 'Fresh code' : `${age} seconds old`}</b><small>It renews itself. {minutes(left)} left to scan.</small></p>{children}
    </div>
  );
}

function Linked({ link }: { link: Data }) {
  const [ask, setAsk] = useState<'switch' | 'leave' | null>(null);
  const isOwner = useMe().can('POST', '/whatsapp/connect');
  const leave = async () => {
    await api('ops/whatsapp/disconnect', 'POST');
    if (ask === 'switch') await api('ops/whatsapp/connect', 'POST');
    setAsk(null);
  };
  const online = link.state === 'connected';
  return (
    <section className="panel wa-linked">
      <div className="wa-number">
        <span className={`wa-mark ${online ? '' : 'waits'}`}>{online ? <svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5.500 12.500 10 17l8.500-9.500" /></svg> : <i className="wa-wait" />}</span>
        <div><small>{online ? 'Connected' : 'Connecting again'}{link.name && ` as ${link.name}`}</small><h2>{phoneText(link.phone!)}</h2><p>{online ? 'Shoppers see this number on their order page.' : 'New messages wait, and go out after that.'}</p></div>
      </div>
      {isOwner && <div className="buttons">
        <Do className="main" action={() => api('ops/whatsapp/test', 'POST')} done="Sent. Look at the chat with yourself in WhatsApp."><Icon name="chat" />Send me a test</Do>
        <button className="plain" onClick={() => setAsk('switch')}>Switch number</button>
        <button className="plain" onClick={() => setAsk('leave')}>Disconnect</button>
      </div>}
      <h3>What runs through this number</h3>
      <ul className="wa-work">{WORK.map(([icon, title, text, page]) => <li key={title}><a href={`#/${page}`}><Icon name={icon} /><div><b>{title}</b><small>{text}</small></div></a></li>)}</ul>
      {ask && <Modal title={ask === 'switch' ? 'Switch to another number?' : 'Disconnect WhatsApp?'} onClose={() => setAsk(null)} footer={<>
        <button className="plain" onClick={() => setAsk(null)}>Keep this number</button>
        <Do className="danger" action={leave} done={ask === 'switch' ? 'Scan the code with the new phone.' : 'Disconnected.'}>{ask === 'switch' ? 'Switch' : 'Disconnect'}</Do>
      </>}>
        <p>{ask === 'switch' ? `The shop leaves ${phoneText(link.phone!)} and shows a new code to scan.` : `The shop leaves ${phoneText(link.phone!)}. Customers get no order news, offers or answers until you link a number again.`} The people who joined and your chats stay here.</p>
      </Modal>}
    </section>
  );
}
