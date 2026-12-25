/** The AI chat beside every page. It answers from the shop's figures, and asks before it changes anything. */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Action, Answer } from '../../src/ask';
import { productById } from '../../src/catalogue';
import { skillsFor } from '../../src/skills';
import type { Table } from '../../src/tools';
import { api } from './api';
import './ask.css';
import { saveCsv } from './DataTable';
import { useMe } from './me';
import { PAGES, pageFor } from './nav';
import { go, Icon } from './ui';

const EVENT = 'ask-ai';
const SAVED = 'ask-ai';

/** Opens the chat from any page. With a text it asks at once, with a skill it follows the steps of that job. */
export const askAi = (text = '', skill = '') => dispatchEvent(new CustomEvent(EVENT, { detail: { text, skill } }));

type Outcome = 'done' | 'no';
type Entry = { by: 'merchant'; text: string } | { by: 'ai'; answer: Answer; outcomes: Record<number, Outcome> } | { by: 'problem'; text: string };

const saved = (): Entry[] => {
  try { return JSON.parse(sessionStorage.getItem(SAVED) ?? '[]'); } catch { return []; }
};

/** Sends the question. The server says what it reads before the answer comes. */
async function send(question: object, onDoing: (title: string) => void): Promise<Answer> {
  const response = await fetch('/api/ops/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(question) });
  if (!response.ok || !response.body) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'Something went wrong. Please try again.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The answer stopped on the way. Please try again.');
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const said = JSON.parse(line) as { doing?: string; error?: string; answer?: Answer };
      if (said.error) throw new Error(said.error);
      if (said.answer) return said.answer;
      if (said.doing) onDoing(said.doing);
    }
  }
}

const LABELS: Record<string, string> = {
  group: 'Customers', percent: 'Discount in percent', message: 'Message', days: 'Days', whatsapp: 'Also on WhatsApp', email: 'Also by email', order_id: 'Order', order_ids: 'Orders', status: 'New status',
  product_id: 'Product', price: 'New price in ₹', cost: 'Your cost in ₹', stock: 'Pieces in stock', on_sale: 'On sale', member_id: 'Person', chat_id: 'Chat', tracking_number: 'Delivery', text: 'Text', title: 'Name', due: 'Until',
};
const shown = (key: string, value: unknown): string =>
  key === 'product_id' ? productById(String(value))?.name ?? String(value) : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : Array.isArray(value) ? value.join(', ') : String(value);

/** A change that the AI prepared. Nothing happens before the merchant presses the button. */
function Card({ action, outcome, onOutcome }: { action: Action; outcome?: Outcome; onOutcome: (outcome: Outcome) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async () => {
    setBusy(true);
    setProblem('');
    try {
      await api('ops/ask/do', 'POST', { tool: action.tool, input: action.input });
      onOutcome('done');
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className={`helper-card ${outcome ?? ''}`}>
      <h3>{action.title}</h3>
      <dl>{Object.entries(action.input).filter(([, value]) => value !== undefined).map(([key, value]) => <div key={key}><dt>{LABELS[key] ?? key.replaceAll('_', ' ')}</dt><dd>{shown(key, value)}</dd></div>)}</dl>
      {outcome === 'done' && <p className="helper-done"><Tick /> Done. <a className="link" href="#/activity">See it in the activity log</a></p>}
      {outcome === 'no' && <p className="muted">You said no. Nothing was changed.</p>}
      {!outcome && (
        <>
          {action.careful && <p className="helper-careful"><Icon name="alert" /> This reaches customers or cannot be undone.</p>}
          {problem && <p className="problem" role="alert">{problem}</p>}
          <footer><button className="main" disabled={busy} onClick={run}>{busy ? 'Working…' : 'Yes, do it'}</button><button className="plain" disabled={busy} onClick={() => onOutcome('no')}>No</button></footer>
        </>
      )}
    </section>
  );
}

const Tick = () => <svg className="helper-tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.5 12.5 3 3 6-7" /></svg>;

/** Bars stand behind the last column when it holds plain figures. */
function Rows({ table: { title, columns, rows } }: { table: Table }) {
  const last = columns.length - 1;
  const figure = (cell: string | number) => (typeof cell === 'number' ? cell : /^₹?[\d,.]+$/.test(cell) ? Number(cell.replace(/[₹,]/g, '')) : NaN);
  const values = rows.map((row) => figure(row[last]));
  const top = values.every((value) => value >= 0) ? Math.max(...values) : 0;
  return (
    <figure className="helper-table">
      <figcaption>{title || columns.join(', ')}<button className="link" onClick={() => saveCsv('answer', [columns, ...rows])}>Download</button></figcaption>
      <div><table>
        <thead><tr>{columns.map((name) => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>{rows.map((row, at) => <tr key={at}>{row.map((cell, index) => <td key={index} className={Number.isNaN(figure(cell)) ? '' : 'number'}>{index === last && top > 0 && <i style={{ width: `${(values[at] / top) * 100}%` }} />}<span>{typeof cell === 'number' ? cell.toLocaleString('en-IN') : cell}</span></td>)}</tr>)}</tbody>
      </table></div>
    </figure>
  );
}

/** The words appear one after the other. Only the newest answer moves. */
const Text = ({ text, fresh }: { text: string; fresh: boolean }): ReactNode =>
  <p className={fresh ? 'helper-text fresh' : 'helper-text'}>{fresh ? text.split(/(?<=\s)/).map((word, index) => <span key={index} style={{ animationDelay: `${Math.min(index * 22, 1400)}ms` }}>{word}</span>) : text}</p>;

const Microphone = () => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>;
interface Listener { lang: string; onresult: (event: { results: { transcript: string }[][] }) => void; onend: () => void; start(): void; stop(): void }
const Speech = (window as unknown as { webkitSpeechRecognition?: new () => Listener }).webkitSpeechRecognition;

/** Where the merchant is now, without the tab or order number behind it. */
const here = () => pageFor(location.hash.slice(2)).path;

export function AskPanel() {
  const { actor, can } = useMe();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState(saved);
  const [doing, setDoing] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [listening, setListening] = useState<Listener | null>(null);
  const [fresh, setFresh] = useState(-1);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const now = useRef(entries);
  now.current = entries;

  const keep = (next: Entry[]) => {
    setEntries(next);
    now.current = next;
    sessionStorage.setItem(SAVED, JSON.stringify(next.slice(-30)));
  };

  const ask = async (question: string, skill = '') => {
    if (!question.trim() || doing) return;
    const said = now.current.flatMap((entry) => (entry.by === 'problem' ? [] : [{ by: entry.by, text: entry.by === 'ai' ? entry.answer.text : entry.text }])).slice(-8);
    keep([...now.current, { by: 'merchant', text: question.trim() }]);
    setText('');
    setDoing([]);
    try {
      const pages = PAGES.filter(({ needs }) => can('GET', needs)).map(({ path, label }) => [path, label]);
      const answer = await send({ text: question, said, skill, page: here(), pages }, (title) => setDoing((old) => [...(old ?? []), title]));
      setFresh(now.current.length);
      keep([...now.current, { by: 'ai', answer, outcomes: {} }]);
    } catch (error) {
      keep([...now.current, { by: 'problem', text: (error as Error).message }]);
    }
    setDoing(null);
  };
  const latest = useRef(ask);
  latest.current = ask;

  useEffect(() => {
    const listen = (event: Event) => {
      const { text, skill } = (event as CustomEvent<{ text: string; skill: string }>).detail;
      setOpen(true);
      if (text) latest.current(text, skill);
    };
    addEventListener(EVENT, listen);
    return () => removeEventListener(EVENT, listen);
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [entries.length, doing?.length, open]);

  if (!open) return null;

  const decide = (at: number, card: number, outcome: Outcome) =>
    keep(now.current.map((entry, index) => (index === at && entry.by === 'ai' ? { ...entry, outcomes: { ...entry.outcomes, [card]: outcome } } : entry)));
  const talk = () => {
    if (listening) return listening.stop();
    const listener = new Speech!();
    listener.lang = 'en-IN';
    listener.onresult = ({ results }) => ask(results[0][0].transcript);
    listener.onend = () => setListening(null);
    listener.start();
    setListening(listener);
  };
  const submit = (event?: FormEvent) => { event?.preventDefault(); ask(text); };

  return (
    <aside className="helper" aria-label="Shopi AI" onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      <header>
        <span className={doing ? 'helper-orb busy' : 'helper-orb'} aria-hidden="true"><Icon name="spark" /></span>
        <div><h2>Shopi AI</h2><small>Reads your real figures. Changes nothing without your yes.</small></div>
        {entries.length > 0 && <button className="round" onClick={() => keep([])} aria-label="Start a new chat" title="Start a new chat"><Icon name="plus" /></button>}
        <button className="round" onClick={() => setOpen(false)} aria-label="Close"><Icon name="close" /></button>
      </header>

      <div className="helper-talk" aria-live="polite">
        {!entries.length && (
          <div className="helper-start">
            <h3>What do you want to know, {actor.name}?</h3>
            <ul>{skillsFor(actor.role).slice(0, 8).map(({ id, title, about, ask: question }, index) => (
              <li key={id} style={{ animationDelay: `${index * 35}ms` }}><button onClick={() => ask(question, id)}><b>{title}</b><small>{about}</small></button></li>
            ))}</ul>
          </div>
        )}
        {entries.map((entry, at) => entry.by === 'merchant' ? <p key={at} className="helper-mine">{entry.text}</p> : entry.by === 'problem' ? <p key={at} className="problem" role="alert">{entry.text}</p> : (
          <article key={at} className="helper-answer">
            <Text text={entry.answer.text} fresh={at === fresh} />
            {entry.answer.tables.map((table, index) => <Rows key={index} table={table} />)}
            {entry.answer.actions.map((action, index) => <Card key={index} action={action} outcome={entry.outcomes[index]} onOutcome={(outcome) => decide(at, index, outcome)} />)}
            {entry.answer.pages.length > 0 && <nav>{entry.answer.pages.map((path) => <button key={path} className="small" onClick={() => go(path)}>Open {PAGES.find((page) => page.path === path)?.label}<Icon name="right" /></button>)}</nav>}
            {at === entries.length - 1 && !doing && entry.answer.next.length > 0 && <div className="helper-next">{entry.answer.next.map((question) => <button key={question} onClick={() => ask(question)}>{question}</button>)}</div>}
          </article>
        ))}
        {doing && <ul className="helper-doing">{(doing.length ? doing : ['']).map((title, index, all) => <li key={index} className={index === all.length - 1 ? 'now' : ''}>{index === all.length - 1 ? <i /> : <Icon name="check" />}{title ? `Reading: ${title}` : 'Thinking about your question'}</li>)}</ul>}
        <div ref={end} />
      </div>

      <form onSubmit={submit}>
        <textarea ref={input} rows={1} value={text} maxLength={1000} placeholder={listening ? 'Listening…' : 'Ask about your shop'} aria-label="Your question"
          onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && submit(event)} />
        {Speech && <button type="button" className={listening ? 'helper-voice on' : 'helper-voice'} onClick={talk} aria-label={listening ? 'Stop listening' : 'Speak your question'}><Microphone /></button>}
        <button className="helper-send" disabled={!text.trim() || !!doing} aria-label="Ask"><Icon name="up" /></button>
      </form>
    </aside>
  );
}
