/** Connects the merchant's own email address: choose the provider, make an app password, log in. */

import { useState, type FormEvent } from 'react';
import { MAILS_A_DAY } from '../../src/mailbox';
import { Field, Note } from './kit';
import { Icon, toast } from './ui';

interface Provider {
  name: string;
  about: string;
  host: string;
  port: number;
  /** For a provider with more than one server. */
  hosts?: [string, string][];
  steps: [string, string, string];
  /** `at` is the step that the link belongs to. */
  link?: { at: number; label: string; url: string };
  password: string;
  hint?: string;
  note?: string;
  warning?: string;
}

const PROVIDERS: Record<string, Provider> = {
  gmail: {
    name: 'Gmail', about: 'Home or work', host: 'smtp.gmail.com', port: 465, password: 'App password', hint: '16 letters. Spaces do not matter.',
    steps: ['Switch on 2-Step Verification in your Google account. App passwords need it.', 'Open App passwords, type the name Shopi, and press Create.', 'Copy the 16 letters and paste them below. Google shows them only once.'],
    link: { at: 1, label: 'Open App passwords', url: 'https://myaccount.google.com/apppasswords' },
    note: 'Is the page missing? Then your company or school does not allow app passwords.',
  },
  outlook: {
    name: 'Outlook', about: 'Microsoft 365', host: 'smtp.office365.com', port: 587, password: 'Password', hint: 'With two-step login, use an app password.',
    steps: ['Open the Microsoft 365 admin center. Choose Users, then Active users, then your mailbox.', 'Under Mail, choose Manage email apps, and tick Authenticated SMTP.', 'Wait a few minutes. Then type the address and password of this mailbox below.'],
    link: { at: 0, label: 'Open the admin center', url: 'https://admin.microsoft.com' },
    warning: 'Free Outlook, Hotmail and Live addresses do not work here. Microsoft has switched this off for them. Use Gmail or Zoho instead.',
  },
  zoho: {
    name: 'Zoho', about: 'Home or work', host: 'smtp.zoho.in', port: 465, password: 'App password', hint: 'Without two-step login, use your normal password.',
    hosts: [['smtp.zoho.in', 'India, free or personal'], ['smtppro.zoho.in', 'India, with your own domain'], ['smtp.zoho.com', 'Other countries, free or personal'], ['smtppro.zoho.com', 'Other countries, with your own domain']],
    steps: ['Log in to your Zoho account and open Security.', 'Choose App passwords, press Generate, and type the name Shopi.', 'Copy the password and paste it below. Zoho shows it only once.'],
    link: { at: 1, label: 'Open App passwords', url: 'https://accounts.zoho.in/home#security/app_password' },
    note: 'Your account may be in another country. Zoho Mail shows your server in its settings, under Mail accounts.',
  },
  other: {
    name: 'Other', about: 'Any mail server', host: '', port: 465, password: 'Password or app password',
    steps: ['Look for “SMTP” or “outgoing mail” in the help pages of your provider. You need the name of the server.', 'If you use two-step login there, make an app password.', 'Type everything below. The port is 465 or 587.'],
  },
};

export function EmailConnect({ sender = 'Shopi', onDone }: { sender?: string; onDone: () => Promise<unknown> }) {
  const [chosen, setChosen] = useState('gmail');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ field?: string; error: string } | null>(null);
  const { host, port, hosts, steps, link, password, hint, note, warning } = PROVIDERS[chosen];
  const wrong = (field: string) => (problem?.field === field ? problem.error : undefined);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch('/api/ops/email/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host, port, ...Object.fromEntries(new FormData(form)) }) });
      const answer = (await response.json()) as { field?: string; error?: string };
      if (answer.error) {
        setProblem({ field: answer.field && form.elements.namedItem(answer.field) ? answer.field : undefined, error: answer.error });
        (form.elements.namedItem(answer.field ?? '') as HTMLElement | null)?.focus();
      } else {
        toast('Connected. Look in your inbox for the test.');
        await onDone();
      }
    } catch {
      setProblem({ error: 'Something went wrong. Please try again.' });
    }
    setBusy(false);
  }

  return (
    <section className="panel mail-connect">
      <div>
        <h2>Which email do you use?</h2>
        <div className="mail-providers" role="group" aria-label="Your email provider">
          {Object.entries(PROVIDERS).map(([id, { name, about }]) => (
            <button key={id} type="button" aria-pressed={id === chosen} onClick={() => { setChosen(id); setProblem(null); }}><i>{id === 'other' ? <Icon name="mail" /> : name[0]}</i><span><b>{name}</b><small>{about}</small></span></button>
          ))}
        </div>
      </div>
      <div className="mail-how" key={chosen}>
        <h2>{chosen === 'outlook' ? 'Allow the login' : 'Make an app password'}</h2>
        {warning && <Note tone="warn" icon="alert">{warning}</Note>}
        <ol className="mail-steps">
          {steps.map((step, index) => <li key={step}><span>{step}{link?.at === index && <a className="small" href={link.url} target="_blank" rel="noopener noreferrer"><Icon name="open" />{link.label}</a>}</span></li>)}
        </ol>
        {note && <p className="muted">{note}</p>}
      </div>
      <form className="mail-form" onSubmit={connect} noValidate>
        <h2>Connect</h2>
        <Field label="Your email address" error={wrong('address')}><input name="address" type="email" autoComplete="email" placeholder={chosen === 'gmail' ? 'yourshop@gmail.com' : 'shop@yourshop.in'} /></Field>
        <Field label={password} hint={hint} error={wrong('password')}><input key={chosen} name="password" type="password" autoComplete="new-password" /></Field>
        {hosts && <Field label="Your account" error={wrong('host')}><select name="host">{hosts.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></Field>}
        {chosen === 'other' && <Field label="Mail server" error={wrong('host')}><input name="host" autoComplete="off" spellCheck={false} placeholder="smtp.yourprovider.com" /></Field>}
        {chosen === 'other' && <Field label="Port" hint="465 or 587" error={wrong('port')}><input name="port" inputMode="numeric" defaultValue="465" /></Field>}
        <Field label="Sender name" hint="People see it in their inbox."><input name="name" maxLength={60} defaultValue={sender} /></Field>
        {host && !hosts && <div className="field"><span>Mail server</span><p>{host}, port {port}</p></div>}
        {problem && !problem.field && <Note tone="bad" icon="alert">{problem.error}</Note>}
        <button className="main" disabled={busy}>{busy ? 'Logging in' : 'Connect and send me a test'}</button>
        <p className="muted" role="status">{busy ? 'This takes a few seconds.' : 'The test goes only to your own address.'}</p>
      </form>
      <ul className="mail-promise">
        <li><Icon name="check" />Use an app password, not your normal one. You can delete it at any time.</li>
        <li><Icon name="check" />We keep it locked. Nobody can read it here, and no AI app gets it.</li>
        <li><Icon name="check" />Gmail allows about 500 letters a day. Your shop sends {MAILS_A_DAY} at most, so your own mail always goes through.</li>
      </ul>
    </section>
  );
}
