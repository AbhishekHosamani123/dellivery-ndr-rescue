/** Lets a delivery fail, so that a visitor can see how the AI agent rescues it. */

import { useRef, useState, type FormEvent } from 'react';
import { sizesOf } from '../../src/catalogue';
import SplitFlapText from '../react-bits/SplitFlapText';
import { Icon } from './media';
import { reveal } from './motion';
import { LANGUAGES } from './names';
import { go } from './route';
import { failOrder, onSale, placeOrder } from './store';

const REASONS = [
  ['CUSTOMER_NOT_REACHABLE', 'I was not at home'],
  ['ADDRESS_ISSUE', 'The address was wrong or incomplete'],
  ['COD_NOT_READY', 'I did not have cash'],
  ['CUSTOMER_REFUSED', 'I refused it'],
  ['FUTURE_DELIVERY_REQUESTED', 'I asked for a later day'],
];
const PROBLEMS = ['NOT AT HOME', 'WRONG ADDRESS', 'NO CASH READY'];
const FIXES = ['FRI EVENING', 'ADDRESS FIXED', 'PAY LINK SENT'];

/**
 * Orders one piece of the product with the most stock, and lets its delivery fail. The page of the order then shows what
 * the agent agrees in the chat. When something did not work, the next try uses the same order.
 */
function useDemo(onChat: (id: string) => void) {
  const made = useRef('');
  return async (reason: string, language: string) => {
    if (!made.current) {
      const [product] = onSale().sort((a, b) => (b.stock ?? 0) - (a.stock ?? 0));
      if (!product) throw new Error('The shop has no products right now.');
      made.current = (await placeOrder([{ id: product.id, qty: 1, size: sizesOf(product)[0] }])).id;
    }
    const { id, chat } = await failOrder(made.current, reason, language);
    made.current = '';
    go(`order/${id}`);
    onChat(chat!);
  };
}

/** One tap: a test order, a failed delivery, and the chat with the AI agent opens. */
export function DemoTile({ onChat }: { onChat: (id: string) => void }) {
  const start = useDemo(onChat);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function press() {
    setBusy(true);
    setError('');
    await start(REASONS[0][0], LANGUAGES[0][0]).catch((problem: Error) => setError(problem.message));
    setBusy(false);
  }
  return (
    <section className="hero-demo" aria-label="Try the rescue agent">
      <p><Icon name="truck" /> Nobody at home?</p>
      <h2>Our AI agent saves the delivery in chat</h2>
      <button className="pill gold" disabled={busy} onClick={press}>{busy ? 'Making a test order…' : 'See the AI fix a failed delivery'}</button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

/** `onFail` fails the delivery and opens the chat. An order that is `paid` cannot fail because there was no cash. */
export function FailForm({ onFail, title, paid }: { onFail: (reason: string, language: string) => Promise<void>; title: string; paid?: boolean }) {
  const [language, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    setBusy(true);
    setError('');
    try {
      await onFail(reason, language);
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }
  return (
    <form className="fail" onSubmit={submit}>
      <h3>{title}</h3>
      <label>Why did it fail?
        <select name="reason">{REASONS.filter(([code]) => !paid || code !== 'COD_NOT_READY').map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
      </label>
      <fieldset>
        <legend>Language</legend>
        <div className="languages">
          {LANGUAGES.map(([code, label]) => (
            <label key={code}><input type="radio" name="language" checked={language === code} onChange={() => setLanguage(code)} /><span lang={code === 'hinglish' ? undefined : code}>{label}</span></label>
          ))}
        </div>
      </fieldset>
      <button className="solid" disabled={busy}>{busy ? 'Contacting you…' : 'Fail this delivery'}</button>
      {error && <p className="problem" role="alert">{error}</p>}
    </form>
  );
}

export function RescueBand({ onChat }: { onChat: (id: string) => void }) {
  const start = useDemo(onChat);
  return (
    <section className="rescue reveal" ref={reveal}>
      <div>
        <h2>Missed your delivery? Fix it over chat</h2>
        <p>If a cash on delivery order fails, Dellivery's AI agent messages you in your language, agrees a fix and updates the courier.</p>
        <div className="board">
          {[['Problem', PROBLEMS] as const, ['Fix', FIXES] as const].map(([label, words]) => (
            <div className="board-row" key={label}>
              <span>{label}</span>
              <SplitFlapText words={[...words]} padTo={13} cycleDelay={3200} flipsPerChar={5} fontSize="var(--flap)" gap="0.07em" tileRadius={4} tileColor="#0d3563" textColor="#ffd34d" />
            </div>
          ))}
        </div>
      </div>
      <FailForm onFail={start} title="Choose what goes wrong" />
    </section>
  );
}
