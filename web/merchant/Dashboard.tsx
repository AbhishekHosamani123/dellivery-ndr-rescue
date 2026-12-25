/** The merchant dashboard: login, menu and pages. */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, LOGGED_OUT, useLive } from './api';
import { Campaigns } from './Campaigns';
import { Connect } from './Connect';
import { Customers } from './Customers';
import { Deliveries, Rules } from './Deliveries';
import { Ideas } from './Ideas';
import { Money } from './Money';
import { NewOrderAlert, Orders } from './Orders';
import { Overview } from './Overview';
import { Products } from './Products';
import { Drawer, Icon, Loading, Toast } from './ui';
import { WhatsApp } from './WhatsApp';

const MENU = [['', 'Overview', 'home'], ['orders', 'Orders', 'orders'], ['deliveries', 'Failed deliveries', 'truck'], ['products', 'Products', 'products'], ['customers', 'Customers', 'people'], ['campaigns', 'Campaigns', 'megaphone'], ['money', 'Profit and returns', 'money'], ['ideas', 'Ideas', 'idea'], ['whatsapp', 'WhatsApp', 'chat'], ['rules', 'Agent rules', 'rules'], ['connect', 'Connect AI', 'plug']] as const;
const QUESTIONS = ['How were sales this month?', 'Which products should I restock?', 'Which products earn the most?', 'What should I do first today?'];

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', { password: new FormData(event.currentTarget).get('password') });
      onDone();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <form onSubmit={submit}>
        <span className="logo"><Icon name="spark" /> Shopi</span>
        <h1>Merchant dashboard</h1>
        <p>Log in to handle orders, products and failed deliveries.</p>
        <label>Password<input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
        <button className="main" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
        {error && <p className="problem" role="alert">{error}</p>}
        <a href="/">Back to the shop</a>
      </form>
    </main>
  );
}

function AskAi({ onClose }: { onClose: () => void }) {
  const [talk, setTalk] = useState<{ mine?: boolean; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [talk, busy]);
  async function ask(question: string) {
    if (busy || !question.trim()) return;
    setText('');
    setTalk((old) => [...old, { mine: true, text: question }]);
    setBusy(true);
    const answer = await api<{ text: string }>('ops/ask', 'POST', { text: question }).catch((problem: Error) => ({ text: problem.message }));
    setTalk((old) => [...old, { text: answer.text }]);
    setBusy(false);
  }
  return (
    <Drawer title="Ask AI" onClose={onClose}>
      <div className="ask-talk" aria-live="polite">
        <div className="message agent">Ask me about your sales, orders, stock or products. I read your store's figures, and I cannot change anything.</div>
        {talk.map((one, index) => <div key={index} className={`message ${one.mine ? 'ops' : 'agent'}`}>{one.text}</div>)}
        {busy && <div className="message agent"><Loading /></div>}
        <div ref={end} />
      </div>
      <div className="questions">{QUESTIONS.map((question) => <button key={question} className="small" disabled={busy} onClick={() => ask(question)}>{question}</button>)}</div>
      <form className="reply" onSubmit={(event) => { event.preventDefault(); ask(text); }}><input value={text} onChange={(event) => setText(event.target.value)} placeholder="Type a question" aria-label="Type a question" maxLength={1000} /><button className="main" disabled={busy}>Ask</button></form>
      <p className="muted ask-note">AI can make mistakes. Check a figure before you act on it.</p>
    </Drawer>
  );
}

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const change = () => setRoute(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return route;
}

export function Dashboard() {
  const [page, argument = ''] = useRoute();
  const [out, setOut] = useState(false);
  const [asking, setAsking] = useState(false);
  const { data, error } = useLive<{ counts: Record<string, number>; needsOps: number }>(out ? null : 'ops/overview?days=7');
  useEffect(() => {
    const leave = () => setOut(true);
    addEventListener(LOGGED_OUT, leave);
    return () => removeEventListener(LOGGED_OUT, leave);
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [page]);
  if (out) return <Login onDone={() => { setOut(false); }} />;
  if (!data) return <Loading error={error} />;
  const waiting: Record<string, number> = { orders: data.counts.new ?? 0, deliveries: data.needsOps };
  return (
    <div className="dashboard">
      <nav className="side" aria-label="Pages">
        <a className="logo" href="#/"><Icon name="spark" /> Shopi <small>Merchant</small></a>
        {MENU.map(([path, label, icon]) => (
          <a key={path} href={`#/${path}`} aria-current={page === path ? 'page' : undefined}><Icon name={icon} /><span>{label}</span>{waiting[path] > 0 && <b aria-label={`${waiting[path]} waiting`}>{waiting[path]}</b>}</a>
        ))}
        <a className="to-shop" href="/" target="_blank" rel="noopener"><Icon name="shop" /><span>Open the shop</span></a>
      </nav>
      <main>
        <div className="topbar"><span className={`live ${error ? 'behind' : ''}`}>{error ? 'Not connected' : 'Live'}</span><button className="ask" onClick={() => setAsking(true)}><Icon name="spark" />Ask AI</button></div>
        <div className="page" key={page}>
          {page === 'orders' ? <Orders argument={argument} /> : page === 'products' ? <Products filter={argument} /> : page === 'deliveries' ? <Deliveries awb={argument} /> : page === 'customers' ? <Customers key={argument} group={argument} /> : page === 'campaigns' ? <Campaigns argument={argument} /> : page === 'money' ? <Money /> : page === 'ideas' ? <Ideas /> : page === 'whatsapp' ? <WhatsApp /> : page === 'connect' ? <Connect /> : page === 'rules' ? <Rules /> : <Overview />}
        </div>
      </main>
      {asking && <AskAi onClose={() => setAsking(false)} />}
      <NewOrderAlert count={data.counts.new ?? 0} />
      <Toast />
    </div>
  );
}
