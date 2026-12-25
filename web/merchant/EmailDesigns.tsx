/** The letters that customers get, as they look on a computer and on a phone. The customer in them is made up. */

import { useEffect, useState } from 'react';
import { DESIGNS, type Design } from '../../src/mailbox';
import { api } from './api';
import { Icon, Loading, Tabs } from './ui';

interface Letter { subject: string; html: string }

/** The frame runs no scripts, and nothing in it can be clicked. It gets the height of its letter, so there is no second scroll bar. */
export function LetterView({ design, phone }: { design: Design; phone: boolean }) {
  const [letter, setLetter] = useState<Letter>();
  const [error, setError] = useState('');
  const [height, setHeight] = useState(0);
  useEffect(() => {
    let gone = false;
    api<Letter>(`ops/email/preview?kind=${design}`).then((fresh) => { if (!gone) setLetter(fresh); }, (problem: Error) => { if (!gone) setError(problem.message); });
    return () => { gone = true; };
  }, [design]);
  if (!letter) return <Loading error={error} />;
  return (
    <figure className={`mail-view ${phone ? 'is-phone' : ''}`}>
      <figcaption><i><Icon name="mail" /></i><span><small>Subject</small><b>{letter.subject}</b></span></figcaption>
      <div className="mail-paper">
        <iframe key={`${letter.subject} ${phone}`} title={`The letter “${letter.subject}”`} sandbox="allow-same-origin" srcDoc={letter.html} tabIndex={-1} style={{ height }}
          onLoad={(event) => setHeight(event.currentTarget.contentDocument!.documentElement.scrollHeight)} />
      </div>
    </figure>
  );
}

const ABOUT: Record<Design, string> = {
  new: 'Goes out when someone orders', shipped: 'When you hand it to the courier', failed: 'Leads to the chat with your AI agent', delivered: 'Asks for a review', cancelled: 'When an order is cancelled', returned: 'When a parcel comes back',
  offer: 'Only after you approve a campaign', confirm: 'Asks a new address for its yes', report: 'For you, not for customers',
};

export function EmailDesigns() {
  const [design, setDesign] = useState<Design>('new');
  const [size, setSize] = useState('computer');
  return (
    <div className="mail-designs">
      <div className="panel mail-list" role="group" aria-label="Letters">
        {(Object.keys(DESIGNS) as Design[]).map((id) => <button key={id} aria-pressed={id === design} onClick={() => setDesign(id)}><b>{DESIGNS[id]}</b><small>{ABOUT[id]}</small></button>)}
      </div>
      <section className="panel">
        <header className="mail-size"><div><h2>{DESIGNS[design]}</h2><p className="muted">Your sender name and your products fill it in by themselves.</p></div>
          <Tabs label="Screen" options={[['computer', 'Computer'], ['phone', 'Phone']]} chosen={size} onChoose={setSize} /></header>
        <LetterView design={design} phone={size === 'phone'} />
      </section>
    </div>
  );
}
