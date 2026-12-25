/** WhatsApp chats with customers. The AI answers, until a person takes over. */

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatCounts, ChatCustomer, ChatDetail, ChatLine, ChatRow, Writer } from '../../src/chats';
import { api, useLive } from './api';
import { Note } from './kit';
import { useMe } from './me';
import { Ticks } from './Ticks';
import { Avatar, Badge, Do, Icon, Loading, PageTitle, rupees, STATUS, Tabs, toast, when, type IconName } from './ui';
import './inbox.css';

const LABEL: Record<Writer, [string, IconName] | null> = { customer: null, mark: null, ai: ['AI', 'spark'], person: ['Shop', 'user'], news: ['Order news', 'truck'], offer: ['Offer', 'megaphone'] };
const ASK_OWNER = 'The owner or a manager can link it.';
const NOT_TEXT = 'Not a text message. You can see it on the phone.';

const india = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const clock = (at: number) => india(at, { hour: 'numeric', minute: '2-digit' });
const date = (at: number) => india(at, { day: 'numeric', month: 'long' });
const dayOf = (at: number) => (date(at) === date(Date.now()) ? 'Today' : date(at) === date(Date.now() - 86_400_000) ? 'Yesterday' : date(at));

export function Inbox({ argument: chosen }: { argument: string }) {
  const mayLink = useMe().can('GET', '/whatsapp');
  const [view, setView] = useState('');
  const [search, setSearch] = useState('');
  const { data, error } = useLive<{ linked: boolean; counts: ChatCounts; chats: ChatRow[] }>(`ops/inbox?view=${view}&q=${encodeURIComponent(search)}`);
  if (!data) return <Loading error={error} />;
  const { linked, counts, chats } = data;
  const title = (
    <PageTitle title="Inbox" about="WhatsApp chats with your customers. The AI answers first, and you can take over at any time.">
      {counts.waiting > 0 && <Badge kind="needs_ops">{counts.waiting === 1 ? '1 customer waits' : `${counts.waiting} customers wait`} for a person</Badge>}
      {mayLink && <a className="plain" href="#/whatsapp"><Icon name="phone" />{linked ? 'Your number' : 'Link WhatsApp'}</a>}
    </PageTitle>
  );
  if (!counts.all) return <>{title}<HowToJoin linked={linked} /></>;
  return (
    <>
      {title}
      {!linked && <div className="in-off"><Note tone="warn" icon="plug" title="WhatsApp is not linked">You can read the chats, but nothing comes in or goes out. {mayLink ? <a href="#/whatsapp">Link it</a> : ASK_OWNER}</Note></div>}
      <section className={`panel in-box ${chosen ? 'has-chat' : ''}`}>
        <div className="in-list">
          <label className="in-search"><Icon name="search" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, words or last 4 digits" aria-label="Search the chats" /></label>
          <Tabs label="Which chats" chosen={view} onChoose={setView} options={[['', 'All', counts.all], ['unread', 'Unread', counts.unread], ['person', 'A person answers', counts.person]]} />
          <ul>{chats.map((chat) => <Row key={chat.id} chat={chat} here={chat.id === chosen} />)}</ul>
          {!chats.length && <p className="empty">{search ? 'No chat has these words.' : view === 'unread' ? 'You have read everything.' : 'The AI answers in all chats.'}</p>}
        </div>
        {chosen ? <Chat key={chosen} id={chosen} linked={linked} /> : <div className="in-none"><Icon name="chat" /><b>Choose a chat</b><p>You can read along while the AI answers, or take over.</p></div>}
      </section>
    </>
  );
}

function Row({ chat: { id, name, unread, person, out, last }, here }: { chat: ChatRow; here: boolean }) {
  const day = dayOf(last.at);
  return (
    <li><a href={`#/inbox/${id}`} aria-current={here || undefined} className={unread ? 'is-new' : ''}>
      <Avatar name={name} />
      <span><b>{name}</b><time>{day === 'Today' ? clock(last.at) : day}</time></span>
      <span><small>{last.by === 'ai' ? 'AI: ' : last.by === 'person' ? 'Shop: ' : ''}{last.text || 'Not a text message'}</small>{unread > 0 && <i aria-label={`${unread} unread`}>{unread}</i>}</span>
      {out ? <em>Said STOP</em> : person && <em className={last.by === 'person' ? '' : 'waits'}>{last.by === 'person' ? 'A person answers' : 'Waits for a person'}</em>}
    </a></li>
  );
}

function Chat({ id, linked }: { id: string; linked: boolean }) {
  const { data: chat, error, reload } = useLive<ChatDetail>(`ops/inbox/${id}`);
  const { can } = useMe();
  const mayWrite = can('POST', `/inbox/${id}/messages`);
  const thread = useRef<HTMLUListElement>(null);
  const atEnd = useRef(true);
  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (unread && mayWrite) api(`ops/inbox/${id}/read`, 'POST').catch(() => {});
  }, [id, unread, mayWrite]);
  useLayoutEffect(() => { if (thread.current && atEnd.current) thread.current.scrollTop = thread.current.scrollHeight; }, [chat]);
  if (!chat) return <Loading error={error} />;
  const { name, phone, person, out, lines } = chat;
  return (
    <div className="in-chat">
      <header>
        <a className="round" href="#/inbox" aria-label="Back to all chats"><Icon name="back" /></a>
        <Avatar name={name} />
        <div><h2>{name}</h2><small>{phone}</small></div>
        <Badge kind={person ? 'needs_ops' : 'open'}><Icon name={person ? 'user' : 'spark'} />{person ? 'A person answers' : 'The AI answers'}</Badge>
        {mayWrite && <Do key={String(person)} className={person ? 'small' : 'small strong'} action={() => api(`ops/inbox/${id}/person`, 'POST', { on: !person })} done={person ? 'The AI answers again.' : 'You answer now. The AI is quiet in this chat.'}>{person ? 'Give back to the AI' : 'Take over'}</Do>}
      </header>
      <Customer id={id} />
      <ul className="in-thread" ref={thread} onScroll={({ currentTarget: box }) => { atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60; }}><Lines lines={lines} /></ul>
      {out ? <Note icon="close" title="This customer said STOP">You can write again when they send START.</Note>
        : !linked ? <Note tone="warn" icon="plug" title="WhatsApp is not linked">{can('GET', '/whatsapp') ? <><a href="#/whatsapp">Link it</a> to write.</> : ASK_OWNER}</Note>
          : mayWrite && <Write id={id} person={person} onSent={() => setTimeout(reload, 3000)} />}
    </div>
  );
}

function Lines({ lines }: { lines: ChatLine[] }) {
  return lines.map((line, index) => (
    <Fragment key={line.id}>
      {(!index || dayOf(line.at) !== dayOf(lines[index - 1].at)) && <li className="in-day">{dayOf(line.at)}</li>}
      <Line line={line} />
    </Fragment>
  ));
}

function Line({ line: { by, text, at, tick } }: { line: ChatLine }) {
  if (by === 'mark') return <li className="in-mark">{text}<small>{clock(at)}</small></li>;
  const label = LABEL[by];
  return (
    <li className={`in-line by-${by}`}>
      {label && <em><Icon name={label[1]} />{label[0]}</em>}
      {/* WhatsApp shows *words* like this in bold. */}
      <p>{text ? text.split(/(\*[^*\n]+\*)/).map((part, index) => (index % 2 ? <b key={index}>{part.slice(1, -1)}</b> : part)) : <i>{NOT_TEXT}</i>}</p>
      <small>{clock(at)}{tick && <Ticks tick={tick} />}</small>
    </li>
  );
}

/** Enter sends, and Shift with Enter starts a new line. */
function Write({ id, person, onSent }: { id: string; person: boolean; onSent: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      await api(`ops/inbox/${id}/messages`, 'POST', { text });
      setText('');
      onSent(); // The first tick comes a moment later.
    } catch (problem) {
      toast((problem as Error).message, true);
    }
    setBusy(false);
  };
  return (
    <form className="in-write" onSubmit={send}>
      <textarea rows={1} value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} aria-label="Your message" placeholder="Write a message"
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} />
      <button className="main" disabled={busy || !text.trim()}><Icon name="up" />Send</button>
      {!person && <small>The AI answers in this chat. When you write, you take over.</small>}
    </form>
  );
}

/** Who this is, beside the chat. */
function Customer({ id }: { id: string }) {
  const { data } = useLive<ChatCustomer>(`ops/inbox/${id}/customer`);
  const { can } = useMe();
  return (
    <aside className="in-side">
      <h3>Last orders</h3>
      {data && !data.orders.length && <p className="muted">No orders yet.</p>}
      <ul>{data?.orders.map(({ id: order, at, status, total, items }) => (
        <li key={order}><a href={`#/orders/${order}`}><span><b>{rupees(total)}</b><Badge kind={status}>{STATUS[status]}</Badge></span><p>{items}</p><small>{when(at)}</small></a></li>
      ))}</ul>
      {data?.who && can('GET', '/customers') && <a className="link" href={`#/customers/person/${encodeURIComponent(data.who)}`}>Open the customer page</a>}
    </aside>
  );
}

const EXAMPLE: [Writer, string][] = [
  ['customer', 'Where is my parcel?'], ['ai', 'Your order is out for delivery.'], ['customer', 'Can I talk to a person?'], ['mark', 'The customer asked for a person.'], ['person', 'Hello, this is the shop. How can I help?'],
];

/** Shown until the first customer writes. */
function HowToJoin({ linked }: { linked: boolean }) {
  const mayLink = useMe().can('GET', '/whatsapp');
  return (
    <section className="panel in-empty">
      <div>
        <h2>{linked ? 'No chats yet' : 'Link WhatsApp, then customers can write to you'}</h2>
        <p>Customers write first. So nobody gets a message that they did not ask for.</p>
        <ol>
          <li><b>They order in your shop</b><small>The order page then shows a WhatsApp button.</small></li>
          <li><b>They press “Get news on WhatsApp”</b><small>WhatsApp opens with a ready message to your number.</small></li>
          <li><b>They press send</b><small>The chat shows here, and the AI answers at once.</small></li>
        </ol>
        {linked ? <a className="main" href="/" target="_blank" rel="noopener"><Icon name="shop" />Try it as a customer</a> : mayLink ? <a className="main" href="#/whatsapp"><Icon name="phone" />Link WhatsApp</a> : <p className="muted">{ASK_OWNER}</p>}
      </div>
      <figure>
        <figcaption>Example, not a real chat</figcaption>
        <ul>{EXAMPLE.map(([by, text]) => <Example key={text} by={by} text={text} />)}</ul>
      </figure>
    </section>
  );
}

function Example({ by, text }: { by: Writer; text: string }) {
  const label = LABEL[by];
  return <li className={by === 'mark' ? 'in-mark' : `in-line by-${by}`}>{label && <em><Icon name={label[1]} />{label[0]}</em>}{by === 'mark' ? text : <p>{text}</p>}</li>;
}
