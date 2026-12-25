/** The login, and the demo without a password, which the owner can close on the Team page. */

import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';
import { Icon } from './ui';
import './login.css';

export const Logo = () => <span className="logo"><span><Icon name="spark" /></span>Shopi</span>;

export function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [guests, setGuests] = useState(false);
  useEffect(() => { api<{ on: boolean }>('guests').then(({ on }) => setGuests(on), () => {}); }, []);
  async function enter(as: { password: FormDataEntryValue | null } | { guest: true }) {
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', as);
      onDone();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    enter({ password: new FormData(event.currentTarget).get('password') });
  }
  return (
    <main className="login">
      <form onSubmit={submit}>
        <Logo />
        <h1>Merchant dashboard</h1>
        <p>For the shop owner and the team.</p>
        <label>Password or login code<input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
        <button className="main" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
        {error && <p className="problem" role="alert">{error}</p>}
        {guests && <button type="button" className="look-around" disabled={busy} onClick={() => enter({ guest: true })}><Icon name="search" /><span><b>Open the demo, without a password</b>The real dashboard, with the AI. Real customers stay hidden.</span></button>}
        <a href="/">Back to the shop</a>
      </form>
    </main>
  );
}
