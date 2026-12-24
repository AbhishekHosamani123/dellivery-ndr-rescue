/** The start page: explains the product and lets a visitor try it as a customer. */

import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import SplitFlapText from './react-bits/SplitFlapText';

// Each problem lines up with its fix, so both rows of the board flip together.
const PROBLEMS = ['NOT AT HOME', 'WRONG ADDRESS', 'NO CASH READY'];
const FIXES = ['FRI EVENING', 'ADDRESS FIXED', 'PAY LINK SENT'];

const REASONS = [
  ['CUSTOMER_NOT_REACHABLE', 'Customer could not be reached'],
  ['ADDRESS_ISSUE', 'Wrong or incomplete address'],
  ['COD_NOT_READY', 'Cash was not ready'],
  ['CUSTOMER_REFUSED', 'Customer refused it'],
  ['FUTURE_DELIVERY_REQUESTED', 'Customer asked for a later day'],
];

const LANGUAGES = [
  ['en', 'English', 'Tomorrow evening please'],
  ['hinglish', 'Hinglish', 'Kal shaam ko bhej do'],
  ['hi', 'हिन्दी', 'कल शाम को भेज दीजिए'],
  ['ta', 'தமிழ்', 'நாளை மாலை வாருங்கள்'],
];

const STEPS = [
  ['The delivery fails', 'The delivery system reports it, and the customer gets a chat message straight away.'],
  ['The customer replies', 'They pick a new time, correct the address, pay online or send it back.'],
  ['The courier gets the update', 'Once the customer says yes, the change is saved for the next run.'],
];

function BoardRow({ label, words }: { label: string; words: string[] }) {
  return (
    <div className="board-row">
      <span>{label}</span>
      <SplitFlapText
        words={words} padTo={13} cycleDelay={3200} flipsPerChar={5} fontSize="var(--flap)" gap="0.07em" tileRadius={4}
        tileColor="#1d2a47" textColor="#ffc53d"
      />
    </div>
  );
}

function DemoForm() {
  const [language, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason');
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, language }),
      });
      const body = (await response.json()) as { id: string; error?: string };
      if (!response.ok) throw new Error(body.error);
      location.href = `/chat#${body.id}`;
    } catch (problem) {
      setError((problem instanceof Error && problem.message) || 'Could not start the chat. Please try again.');
      setBusy(false);
    }
  }

  const example = LANGUAGES.find(([code]) => code === language)![2];
  return (
    <form className="demo" onSubmit={start}>
      <h2>Try it as a customer</h2>
      <label>
        Why did the delivery fail?
        <select name="reason">
          {REASONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Language</legend>
        <div className="choices">
          {LANGUAGES.map(([code, label]) => (
            <label key={code}>
              <input type="radio" name="language" checked={language === code} onChange={() => setLanguage(code)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="muted">You could reply: <q>{example}</q></p>
      <button className="primary" disabled={busy}>{busy ? 'Starting…' : 'Start a chat'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function StartPage() {
  return (
    <>
      <header className="hero">
        <nav>
          <strong>Dellivery NDR Rescue</strong>
          <a href="/console">Ops console</a>
        </nav>
        <div className="hero-body">
          <div className="pitch">
            <h1>Failed deliveries, fixed over chat</h1>
            <p>An AI agent messages the customer in their own language, agrees a fix and updates the delivery system.</p>
            <div className="board">
              <BoardRow label="Problem" words={PROBLEMS} />
              <BoardRow label="Fix" words={FIXES} />
            </div>
          </div>
          <DemoForm />
        </div>
      </header>
      <main className="steps">
        <h2>What happens after a failed delivery</h2>
        <ol>
          {STEPS.map(([title, detail]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{detail}</p>
            </li>
          ))}
        </ol>
        <p className="muted">The ops team can read every chat and take over at any time. This demo uses a test delivery system, so no real orders change.</p>
      </main>
    </>
  );
}

createRoot(document.getElementById('app')!).render(<StartPage />);
