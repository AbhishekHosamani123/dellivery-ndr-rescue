/** The owner's login, right where the demo stops. The public demo may not link a phone or a mailbox: a stranger would then write to real customers. */

import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api';
import { useMe } from './me';
import { Icon } from './ui';

const NEXT = 'owner-next';

/** True once, after the owner came in through this door, so that the page goes straight on. */
export function cameToLink(): boolean {
  const came = sessionStorage.getItem(NEXT) === 'yes';
  sessionStorage.removeItem(NEXT);
  return came;
}

export function OwnerDoor({ children }: { children: ReactNode }) {
  const { actor } = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (actor.role !== 'demo') return <p>Only the owner of the shop can do this.</p>;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', { password });
      sessionStorage.setItem(NEXT, 'yes');
      location.reload(); // The same page again, now as the owner.
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  return (
    <form className="owner-door" onSubmit={submit}>
      <b>{children}</b>
      <input type="password" name="password" aria-label="Owner password" placeholder="Owner password" autoComplete="current-password" required />
      <button className="main" disabled={busy}><Icon name="user" />{busy ? 'Checking…' : 'Log in as owner'}</button>
      {error && <p className="problem" role="alert">{error}</p>}
      <small>You are in the public demo. Here only the owner can link, so that no stranger writes to your customers.</small>
    </form>
  );
}
