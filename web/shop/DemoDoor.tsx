/** Says that this is a demo before the merchant dashboard opens, and lets the visitor in without a password. */

import { useEffect, useState } from 'react';
import { Icon } from './media';
import { Window } from './Window';

const DASHBOARD = '/console';
const open = () => { location.href = DASHBOARD; };
/** Enter opens the dashboard. Without this the cross would have the focus. */
const focus = (button: HTMLButtonElement | null) => { if (button) requestAnimationFrame(() => button.focus()); };
const isIn = () => fetch('/api/ops/me').then(({ ok }) => ok, () => false);

export function DemoDoor() {
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { // Every link to the dashboard, wherever it is on the page.
    const pressed = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest(`a[href="${DASHBOARD}"]`);
      if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setShown(true);
    };
    document.addEventListener('click', pressed);
    return () => document.removeEventListener('click', pressed);
  }, []);

  /** Somebody who has logged in stays who they are. When the owner has closed the demo view, the dashboard asks for the password. */
  async function enter() {
    setBusy(true);
    if (!(await isIn())) await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"guest":true}' }).catch(() => {});
    open();
  }

  if (!shown) return null;
  return (
    <Window title="This is a demo" className="demo-door" onClose={() => { setShown(false); setBusy(false); }}>
      <p><b>No password is set.</b> You can go straight into the merchant dashboard and use it.</p>
      <p>Try it: pack an order, approve a campaign, ask the AI, or connect ChatGPT with MCP. Real customers stay hidden.</p>
      <div className="buttons">
        <button className="solid" ref={focus} disabled={busy} onClick={enter}>{busy ? 'Opening…' : 'Open the dashboard'} <Icon name="right" /></button>
        <button className="outline" disabled={busy} onClick={(event) => event.currentTarget.closest('dialog')!.close()}>Stay in the shop</button>
      </div>
    </Window>
  );
}
