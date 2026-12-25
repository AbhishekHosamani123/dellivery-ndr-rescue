/** The login, and the look around for guests, which the owner can allow on the Team page. */

import { useEffect, useState, type FormEvent } from 'react';
import { GUEST } from '../../src/roles';
import { api, LOGGED_OUT } from './api';
import { useMe } from './me';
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
        {guests && <button type="button" className="look-around" disabled={busy} onClick={() => enter({ guest: true })}><Icon name="search" /><span><b>Look around without a login</b>See every number and the AI. Customer names stay hidden, and nothing can be changed.</span></button>}
        <a href="/">Back to the shop</a>
      </form>
    </main>
  );
}

/** Tells a guest what they can do here. */
export function GuestBar() {
  const { actor } = useMe();
  if (actor.id !== GUEST.id) return null;
  return <p className="guest-bar"><Icon name="search" /><span>You are looking around as a guest. Customer names are hidden, and nothing can be changed.</span><button className="small" onClick={async () => { await api('logout', 'POST'); dispatchEvent(new Event(LOGGED_OUT)); }}>Log in</button></p>;
}
