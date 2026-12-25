/** Failed deliveries of every brand, with the agent's chats. A person can take over at any time. */

import { useEffect, useRef, useState } from 'react';
import { api, useLive } from './api';
import { useMe } from './me';
import { Badge, Do, go, Icon, Loading, PageTitle, rupees, Tabs, toast, when } from './ui';

interface Metrics {
  shipments: number; contacted: number; resolved: number; needsOps: number; rescued: number; medianMs: number | null;
  costPerRescue: number | null; importing: boolean; brands: string[]; reasons: string[];
}
interface Row { awb: string; brand: string; reason: string; name: string; city: string; id: string | null; status: string | null; controller: string; rescued: number; last_message: string | null }
interface List { rows: Row[]; total: number; pageSize: number }
interface Detail {
  event: { awb: string; brand: string; reason_code: string; courier_remark: string; cod_amount: number; items: { name: string }[]; customer: { name: string; phone: string }; address: { line1: string; city: string; pincode: string } };
  conversation: { id: string; status: string; language: string; controller: string; rescued: number } | null;
  messages: { sender: string; text: string; at: number }[];
  timeline: { at: number; kind: string; detail: string }[];
}

const STATUS: Record<string, string> = { open: 'Chatting', rescued: 'Rescued', cancelled: 'Cancelled', closed: 'Closed', opted_out: 'Opted out', needs_ops: 'Needs a person', none: 'Not contacted' };
/** A chat that ended with an answer: the customer takes the order after all, or cancelled it. */
const stateOf = (chat: { status: string | null; rescued: number } | null) => (chat?.status === 'resolved' ? (chat.rescued ? 'rescued' : 'cancelled') : chat?.status ?? 'none');
const LANGUAGE: Record<string, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };
const SENDER: Record<string, string> = { agent: 'AI agent', customer: 'Customer', ops: 'Your team' };
const VIEWS: [string, string][] = [['', 'All'], ['needs_ops', 'Needs a person'], ['open', 'Chatting'], ['rescued', 'Rescued'], ['closed', 'Closed'], ['waiting', 'Not contacted']];
const CALLS: Record<string, string> = { CALL_STARTED: 'The agent rings the customer', CALL_ANSWERED: 'The customer picked up', CALL_MISSED: 'No answer', CALL_DECLINED: 'The customer declined the call', CALL_ENDED: 'The call ended' };
const EVENTS: Record<string, string> = {
  ...CALLS, CONVERSATION_STARTED: 'The agent wrote to the customer', NOT_CONTACTED: 'No message was sent', REMINDER_SENT: 'The agent sent a reminder',
  CONVERSATION_NEEDS_OPS: 'The chat needs a person', CONVERSATION_RESOLVED: 'The customer has decided', CONVERSATION_CLOSED: 'The agent ended the chat', CONVERSATION_OPTED_OUT: 'The customer asked for no messages', CONVERSATION_OPEN: 'The customer wrote again',
  OPS_TOOK_OVER: 'Your team took over the chat', OPS_HANDED_BACK: 'The agent has the chat again',
  REATTEMPT_SCHEDULED: 'New delivery day agreed', ADDRESS_UPDATED: 'Address corrected', SWITCHED_TO_PREPAID: 'Changed to online payment', RTO_CONFIRMED: 'The customer cancelled', CUSTOMER_OPTED_OUT: 'The courier knows: no more messages',
  TMS_WRITE_PENDING: 'Waiting for the courier to confirm', TMS_WRITE_FAILED: 'The courier did not confirm', TMS_REFUSED: 'The courier refused the change',
};
const words = (code: string) => code.toLowerCase().replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()).replace(/\b(cod|tms|rto)\b/gi, (word) => word.toUpperCase()).replace(/\bops\b/g, 'team');

function Chat({ awb, onChange }: { awb: string; onChange: () => unknown }) {
  const { data, error, reload } = useLive<Detail>(`ops/shipments/${encodeURIComponent(awb)}`, 5); // Somebody waits here for an answer.
  const [reply, setReply] = useState('');
  const mayChange = useMe().can('POST', '/conversations');
  const thread = useRef<HTMLDivElement>(null);
  const count = data && data.messages.length + data.timeline.length;
  useEffect(() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [count]);
  if (!data || data.event.awb !== awb) return <Loading error={error} />;
  const { event, conversation: chat } = data;
  const act = (path: string, body?: unknown) => async () => { await api(`ops/${path}`, 'POST', body); await Promise.all([reload(), onChange()]); };
  const remind = async () => {
    const { sent } = await api<{ sent: boolean }>(`ops/conversations/${chat!.id}/remind`, 'POST');
    toast(sent ? 'Reminder sent.' : 'Nothing was sent, because this customer already had a reminder. Your team should write now.');
    await Promise.all([reload(), onChange()]);
  };
  const person = mayChange && chat?.controller === 'human' && chat.status !== 'opted_out';
  const withAgent = mayChange && chat?.status === 'open' && !person;
  const story = [
    ...data.messages.map(({ sender, text, at }) => ({ at, sender, text })),
    ...data.timeline.filter(({ kind }) => kind in CALLS).map(({ kind, detail, at }) => ({ at, sender: 'call', text: `${CALLS[kind]}${detail && `, ${detail}`}` })),
  ].sort((a, b) => a.at - b.at);
  return (
    <div className="chat-detail">
      <button className="link back" onClick={() => go('deliveries')}>← Back to the list</button>
      <header>
        <div><h2>{event.customer.name}</h2><p>{event.brand} · {event.items.map((item) => item.name).join(', ')} · {rupees(event.cod_amount)}</p></div>
        <Badge kind={stateOf(chat)}>{STATUS[stateOf(chat)]}</Badge>
      </header>
      <p className="why"><Icon name="alert" /><span><b>{words(event.reason_code)}.</b> {event.courier_remark}</span></p>
      <div className="chat-actions">
        {mayChange && !chat && <Do className="main" done="The agent has messaged the customer." action={act(`shipments/${awb}/contact`)}>Start the chat</Do>}
        {mayChange && chat && !person && chat.status !== 'opted_out' && <Do className="main" done="You have the chat now." action={act(`conversations/${chat.id}/takeover`)}>Take over the chat</Do>}
        {person && <Do className="plain" done="The agent has the chat again." action={act(`conversations/${chat.id}/release`)}>Hand back to the agent</Do>}
        {withAgent && <Do className="plain" action={remind}>Send reminder now</Do>}
        {withAgent && <Do className="plain" done="It rings on the customer's chat page. The agent talks when they pick up." action={act(`conversations/${chat.id}/call`)}><Icon name="call" />Call the customer</Do>}
        {chat && <a className="plain" href={`/chat#${chat.id}`} target="_blank" rel="noopener">See it as the customer</a>}
      </div>
      {story.length > 0 && (
        <div className="thread" ref={thread} aria-live="polite">
          {story.map(({ sender, text, at }, index) => (sender === 'call'
            ? <p key={index} className="thread-call"><Icon name="call" />{text}<small>{when(at)}</small></p>
            : <div key={index} className={`message ${sender}`}>{text}<small>{SENDER[sender]} · {when(at)}</small></div>))}
        </div>
      )}
      {person && (
        <form className="reply" onSubmit={async (submit) => {
          submit.preventDefault();
          if (!reply.trim()) return;
          try {
            await act(`conversations/${chat.id}/messages`, { text: reply })();
            setReply('');
          } catch (problem) { toast((problem as Error).message, true); }
        }}>
          <input value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write to the customer" aria-label="Write to the customer" maxLength={1000} /><button className="main">Send</button>
        </form>
      )}
      <details><summary>Delivery details</summary>
        <dl className="sums"><dt>Tracking number</dt><dd>{awb}</dd><dt>Address</dt><dd>{event.address.line1}, {event.address.city}, {event.address.pincode}</dd><dt>Phone</dt><dd>{event.customer.phone}</dd>{chat && <><dt>Language</dt><dd>{LANGUAGE[chat.language]}</dd></>}</dl>
      </details>
      <details><summary>Everything that happened</summary><ol className="history">{data.timeline.map((step, index) => <li key={index}>{EVENTS[step.kind] ?? words(step.kind)}<small>{when(step.at)}{step.detail && ` · ${step.detail}`}</small></li>)}</ol></details>
    </div>
  );
}

export function Deliveries({ awb }: { awb: string }) {
  const mayChange = useMe().can('POST', '/contact-next');
  const [view, setView] = useState('');
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('');
  const [brand, setBrand] = useState('');
  const [language, setLanguage] = useState('');
  const [page, setPage] = useState(1);
  const metrics = useLive<Metrics>('ops/metrics');
  const query = new URLSearchParams(Object.entries({ status: view, q, reason, brand, language, page: String(page) }).filter(([, value]) => value));
  const { data, error, reload } = useLive<List>(`ops/shipments?${query}`);
  const m = metrics.data;
  if (!data || !m) return <Loading error={error || metrics.error} />;
  const pick = (set: (value: string) => void) => (value: string) => { set(value); setPage(1); };
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const select = (label: string, value: string, set: (value: string) => void, options: [string, string][]) => (
    <select aria-label={label} value={value} onChange={(event) => pick(set)(event.target.value)}><option value="">{label}</option>{options.map(([one, text]) => <option key={one} value={one}>{text}</option>)}</select>
  );
  return (
    <>
      <PageTitle title="Failed deliveries" about="The AI agent messages these customers and agrees a fix. You step in when it asks.">
        {mayChange && <Do className="plain" action={async () => { const { contacted } = await api<{ contacted: number }>('ops/contact-next', 'POST'); toast(`Started ${contacted} chats.`); await Promise.all([reload(), metrics.reload()]); }}>Contact the next 20</Do>}
      </PageTitle>
      <section className="figures small-figures" aria-label="Figures">
        <div><span>{m.importing ? 'Failed deliveries, loading' : 'Failed deliveries'}</span><b>{m.shipments.toLocaleString('en-IN')}</b></div>
        <div><span>Contacted</span><b>{m.contacted}</b></div>
        <div><span>Rescued</span><b>{m.rescued}</b><span className="change">{m.contacted ? `${Math.round((m.rescued / m.contacted) * 100)}% of contacted` : ''}</span></div>
        <div><span>Usual time to fix</span><b>{m.medianMs === null ? '–' : m.medianMs < 60_000 ? 'Under 1 min' : `${Math.round(m.medianMs / 60_000)} min`}</b></div>
        <div><span>AI cost per rescue</span><b>{m.costPerRescue === null ? '–' : `₹${m.costPerRescue.toFixed(3)}`}</b></div>
        <button onClick={() => pick(setView)('needs_ops')} className={m.needsOps ? 'attention' : ''}><span>Needs a person</span><b>{m.needsOps}</b></button>
      </section>
      <Tabs label="Chats to show" options={VIEWS} chosen={view} onChoose={pick(setView)} />
      <div className={`panel desk ${awb ? 'has-chat' : ''}`}>
        <div className="desk-list">
          <label className="search"><Icon name="search" /><input value={q} onChange={(event) => pick(setQ)(event.target.value)} placeholder="Name or tracking number" aria-label="Search name or tracking number" /></label>
          <div className="selects">{select('Any reason', reason, setReason, m.reasons.map((one) => [one, words(one)]))}{select('Any brand', brand, setBrand, m.brands.map((one) => [one, one]))}{select('Any language', language, setLanguage, Object.entries(LANGUAGE))}</div>
          <ul>
            {data.rows.map((row) => (
              <li key={row.awb}><a href={`#/deliveries/${row.awb}`} aria-current={row.awb === awb ? 'true' : undefined}>
                <b>{row.name}</b><Badge kind={stateOf(row)}>{STATUS[stateOf(row)]}</Badge>
                <small>{row.brand} · {row.city} · {words(row.reason)}</small>{row.last_message && <small className="last">{row.last_message}</small>}
              </a></li>
            ))}
          </ul>
          {!data.rows.length && <p className="empty">Nothing here.</p>}
          <footer><span>Page {page} of {pages}</span><button className="small" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><button className="small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></footer>
        </div>
        {awb ? <Chat key={awb} awb={awb} onChange={() => Promise.all([reload(), metrics.reload()])} /> : <p className="empty choose"><Icon name="truck" />Choose a delivery to see its chat.</p>}
      </div>
    </>
  );
}

interface Policy { tone: string; languages: string[]; allowPrepaid: boolean; allowCancel: boolean; calls: boolean }
const USUAL: Policy = { tone: 'formal', languages: Object.keys(LANGUAGE), allowPrepaid: true, allowCancel: true, calls: true };

export function Rules() {
  const mayChange = useMe().can('PUT', '/brands');
  const metrics = useLive<Metrics>('ops/metrics');
  const saved = useLive<Record<string, Partial<Policy>>>('ops/brands');
  const [brand, setBrand] = useState('');
  const [changed, setChanged] = useState<Policy | null>(null);
  if (!metrics.data || !saved.data) return <Loading error={metrics.error || saved.error} />;
  const brands = metrics.data.brands;
  const chosen = brand || (brands.includes('Shopi') ? 'Shopi' : brands[0]);
  if (!chosen) return <p className="empty">Brands appear here after the first failed delivery.</p>;
  const policy: Policy = { ...USUAL, ...saved.data[chosen], ...changed };
  const change = (part: Partial<Policy>) => setChanged({ ...policy, ...part });
  return (
    <>
      <PageTitle title="Agent rules" about="Decide how the AI agent talks for each brand, and what it may offer." />
      <section className="panel rules">
        <label>Brand<select value={chosen} onChange={(event) => { setBrand(event.target.value); setChanged(null); }}>{brands.map((one) => <option key={one}>{one}</option>)}</select></label>
        <fieldset><legend>Tone</legend>{['formal', 'friendly'].map((tone) => <label key={tone}><input type="radio" name="tone" checked={policy.tone === tone} onChange={() => change({ tone })} />{words(tone)}</label>)}</fieldset>
        <fieldset><legend>Languages</legend>{Object.entries(LANGUAGE).map(([code, name]) => (
          <label key={code}><input type="checkbox" checked={policy.languages.includes(code)} onChange={(event) => change({ languages: event.target.checked ? [...policy.languages, code] : policy.languages.filter((one) => one !== code) })} />{name}</label>
        ))}</fieldset>
        <fieldset><legend>The agent may</legend>
          <label><input type="checkbox" checked={policy.allowPrepaid} onChange={(event) => change({ allowPrepaid: event.target.checked })} />Send a link to pay online</label>
          <label><input type="checkbox" checked={policy.allowCancel} onChange={(event) => change({ allowCancel: event.target.checked })} />Accept a cancellation</label>
          <label><input type="checkbox" checked={policy.calls} onChange={(event) => change({ calls: event.target.checked })} />Call when nobody answers the chat</label>
        </fieldset>
        {mayChange && <Do className="main" done={`Saved the rules for ${chosen}. New chats use them.`} action={async () => { await api(`ops/brands/${encodeURIComponent(chosen)}`, 'PUT', policy); await saved.reload(); setChanged(null); }}>Save rules</Do>}
      </section>
    </>
  );
}
