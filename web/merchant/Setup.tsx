/** The first steps for a new merchant, on the home page. It goes away when all are done, or when the merchant hides it. */

import { useState } from 'react';
import { useLive } from './api';
import { useMe } from './me';
import './setup.css';
import { Icon, type IconName } from './ui';

type Step = 'whatsapp' | 'email' | 'costs' | 'campaign' | 'ai' | 'team';
const STEPS: [id: Step, link: string, icon: IconName, title: string, why: string][] = [
  ['whatsapp', 'whatsapp', 'chat', 'Link your WhatsApp', 'Scan one QR code with your phone.'],
  ['email', 'email', 'mail', 'Connect your email', 'Order news and offers go out from your own address.'],
  ['costs', 'money', 'money', 'Type in your costs', 'Then the profit is yours, not a guess.'],
  ['campaign', 'campaigns/approve', 'megaphone', 'Approve your first campaign', 'The AI has written offers. Nothing goes out without your yes.'],
  ['ai', 'ai', 'spark', 'Connect ChatGPT, Claude or Gemini', 'Run the shop by asking for things.'],
  ['team', 'team', 'team', 'Invite your team', 'Each person sees only what their work needs.'],
];
const HIDDEN = 'shopi-setup-hidden';

export function Setup() {
  const { can } = useMe();
  return can('GET', '/setup') ? <List /> : null;
}

function List() {
  const { data } = useLive<Record<Step, boolean>>('ops/setup');
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDDEN) === 'yes');
  if (!data || hidden) return null;
  const done = STEPS.filter(([id]) => data[id]).length;
  if (done === STEPS.length) return null;
  const next = STEPS.find(([id]) => !data[id])![0];
  return (
    <section className="panel setup">
      <header>
        <h2>Get started</h2>
        <span className="setup-bar" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={done} aria-label="Steps done"><i style={{ transform: `scaleX(${done / STEPS.length})` }} /></span>
        <small>{done} of {STEPS.length} done</small>
        <button type="button" className="link" onClick={() => { localStorage.setItem(HIDDEN, 'yes'); setHidden(true); }}>Hide</button>
      </header>
      <ol>
        {STEPS.map(([id, link, icon, title, why]) => (
          <li key={id} className={data[id] ? 'is-done' : id === next ? 'is-next' : ''}>
            <a href={`#/${link}`} aria-label={`${title}. ${data[id] ? 'Done' : why}`}>
              <span className="setup-mark"><Icon name={data[id] ? 'check' : icon} /></span>
              <b>{title}</b><small>{why}</small>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
