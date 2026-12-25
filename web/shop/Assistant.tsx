/** The button "Ask Shopi" and its panel. It holds the conversation with Shopi, and the real rescue chat after a delivery fails. */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import './assistant.css';
import { callMe } from './Call';
import { keepOpen, wasOpen } from './conversation';
import { Icon } from './media';
import { Head, onPhone, Sign } from './panel';
import { Shopi } from './Shopi';

const POLL_MS = 4000;

interface ChatMessage { sender: 'agent' | 'customer' | 'ops'; text: string; at: number }

function DeliveryChat({ id, open }: { id: string; open: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState('');
  const [problem, setProblem] = useState('');
  const busy = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  async function refresh() {
    const response = await fetch(`/api/chat/${id}`).catch(() => null);
    if (busy.current) return;
    if (response?.status === 404) return setProblem('This chat is no longer available.');
    if (response?.ok) setMessages(((await response.json()) as { messages: ChatMessage[] }).messages);
  }
  useEffect(() => {
    if (!open) return;
    refresh();
    const timer = setInterval(() => document.hidden || busy.current || refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [id, open]);
  useEffect(() => {
    box.current!.scrollTop = box.current!.scrollHeight;
  }, [messages.length, sending]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const said = text.trim();
    if (!said || sending) return;
    setText('');
    busy.current = true;
    setSending(said);
    setProblem('');
    const response = await fetch(`/api/chat/${id}/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: said }),
    }).catch(() => null);
    busy.current = false;
    await refresh();
    setSending('');
    if (!response?.ok) setProblem('Not sent. Please try again.');
  }

  return (
    <>
      <div className="sa-talk" ref={box} aria-live="polite">
        {messages.map((message, index) => (
          <div key={index} className={message.sender === 'customer' ? 'sa-mine' : 'sa-says'}>
            {message.sender === 'ops' && <small>Dellivery team</small>}
            {message.text}
          </div>
        ))}
        {sending && <><div className="sa-mine">{sending}</div><div className="sa-says sa-typing" aria-label="Typing"><i /><i /><i /></div></>}
        {problem && <p className="sa-problem" role="alert">{problem}</p>}
      </div>
      <form className="sa-ask" onSubmit={send}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Reply in any of the four languages" aria-label="Message" maxLength={1000} autoComplete="off" enterKeyHint="send" />
        <button className="sa-send" disabled={!!sending || !text.trim()} aria-label="Send"><Sign name="send" /></button>
      </form>
    </>
  );
}

export function Assistant({ open, chat, onToggle, onProduct, onShopping }: {
  open: boolean; chat: string | null; onToggle: () => void; onProduct: (id: string) => void; onShopping: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const started = useRef(false);
  useEffect(() => { // After loading the page again, a conversation that was open is open again. On a phone it would hide the page.
    if (!started.current && wasOpen() && !onPhone()) onToggle();
    started.current = true;
  }, []);
  useEffect(() => keepOpen(open && !chat), [open, chat]);
  const close = () => {
    onToggle();
    setTimeout(() => button.current?.focus({ preventScroll: true })); // The button can take the focus only after the panel is closed.
  };

  return (
    <>
      <button className={`sa-open ${open ? 'is-away' : ''}`} ref={button} onClick={onToggle} inert={open} aria-label="Ask Shopi"><Icon name="spark" /><span>Ask Shopi</span></button>
      <div className={`sa-shade ${open ? 'is-open' : ''}`} onClick={close} />
      <section className={`sa-panel ${open ? 'is-open' : ''}`} aria-label="Shopi assistant" inert={!open} onKeyDown={(event) => event.key === 'Escape' && close()}>
        <Shopi open={open} hidden={!!chat} onClose={close} onProduct={onProduct} />
        {chat && <div className="sa-side">
          <Head icon="truck" name="Dellivery" tag="AI agent" text="About your failed delivery" onClose={close}><button onClick={() => callMe(chat)}>Talk</button><button onClick={onShopping}>Shop</button></Head>
          <DeliveryChat key={chat} id={chat} open={open} />
        </div>}
      </section>
    </>
  );
}
