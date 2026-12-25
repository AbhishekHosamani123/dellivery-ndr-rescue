/** The rescue agent on the phone. It rings, speaks and listens in the browser, and what it hears goes the same way as a typed message. */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { canListen, hush, listen, speak } from '../speech';
import type { Tongue } from '../voice';
import './call.css';

type Stage = 'quiet' | 'ringing' | 'speaking' | 'listening' | 'thinking' | 'waiting' | 'over';
interface Chat { ringing: boolean; over: boolean; language: Tongue; brand: string; messages: { text: string }[] }

const LINES: Record<Stage, string> = {
  quiet: '', ringing: 'The AI agent is calling about your delivery', speaking: 'Speaking', listening: 'Listening to you', thinking: 'One moment', waiting: 'Your turn', over: 'Call ended',
};
const LANGUAGES: [Tongue, string][] = [['en', 'English'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்']];
const EVENT = 'call-me';
/** Starts a call because the customer asked for it. */
export const callMe = (chat: string) => dispatchEvent(new CustomEvent(EVENT, { detail: chat }));

const send = async <Answer,>(chat: string, path = '', body?: object): Promise<Answer | null> => {
  const response = await fetch(`/api/chat/${chat}${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return response?.ok ? response.json() : null;
};
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Two soft tones every three seconds, until the returned function is called. */
function ring() {
  const audio = new AudioContext();
  const tone = () => [0, 0.45].forEach((wait) => {
    const at = audio.currentTime + wait;
    const [sound, volume] = [audio.createOscillator(), audio.createGain()];
    sound.frequency.value = wait ? 660 : 520;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.12, at + 0.04);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.4);
    sound.connect(volume).connect(audio.destination);
    sound.start(at);
    sound.stop(at + 0.42);
  });
  tone();
  navigator.vibrate?.([300, 150, 300]);
  const timer = setInterval(tone, 3000);
  return () => { clearInterval(timer); void audio.close(); };
}

/** `chat` is the delivery the agent may call about. Without one nothing rings. */
export function Call({ chat }: { chat: string | null }) {
  const [stage, setStage] = useState<Stage>('quiet');
  const [brand, setBrand] = useState('');
  const [said, setSaid] = useState('');
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState('');
  const [typing, setTyping] = useState(!canListen);
  const [seconds, setSeconds] = useState(0);
  const [tongue, setTongue] = useState<Tongue>('en');
  const [offered, setOffered] = useState<Tongue[]>([]);
  /** The chat of the present call. An older call stops as soon as this is another object. */
  const call = useRef({ chat: '' });
  const turn = useRef<{ take: (text: string) => void; listen: () => void }>(null);
  const ear = useRef<{ stop: () => void }>(null);

  // This also runs while the tab is in the background, so the shop can ring there.
  useEffect(() => {
    if (!chat || (stage !== 'quiet' && stage !== 'ringing')) return;
    const look = async () => {
      const now = await send<Chat>(chat);
      if (!now) return;
      if (now.over) clearInterval(timer);
      setBrand(now.brand);
      setStage((old) => (old === 'quiet' && now.ringing ? 'ringing' : old === 'ringing' && !now.ringing ? 'quiet' : old));
    };
    const timer = setInterval(look, 4000);
    look();
    return () => clearInterval(timer);
  }, [chat, stage]);

  useEffect(() => {
    if (stage !== 'ringing') return;
    const title = document.title;
    document.title = 'Incoming call';
    const stop = ring();
    return () => { stop(); document.title = title; };
  }, [stage]);

  const talking = stage !== 'quiet' && stage !== 'ringing' && stage !== 'over';
  useEffect(() => {
    if (!talking) return;
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - start) / 1000)), 500);
    return () => clearInterval(timer);
  }, [talking]);

  useEffect(() => {
    const start = (event: Event) => talk((event as CustomEvent<string>).detail);
    addEventListener(EVENT, start);
    return () => { removeEventListener(EVENT, start); hush(); };
  }, []);

  /** Waits for spoken or typed words. After a silence the person can tap to talk. */
  const hear = (tongue: Tongue) => new Promise<string>((done) => {
    let open = true;
    const take = (text: string) => { open = false; ear.current?.stop(); done(text); };
    const start = () => {
      setStage('listening');
      const listener = listen(tongue, (text) => open && setWords(text));
      ear.current = listener;
      listener.heard.then((text) => { if (open) { if (text) take(text); else setStage('waiting'); } }, () => {
        setProblem('The microphone is not available. Please type your answer.');
        setTyping(true);
        setStage('waiting');
      });
    };
    turn.current = { take, listen: start };
    if (canListen) start();
    else setStage('waiting');
  });

  async function talk(id: string, wanted?: Tongue) {
    const mine = call.current = { chat: id };
    const ended = () => call.current !== mine;
    setSaid('');
    setWords('');
    setProblem('');
    hush();
    turn.current?.take('');
    if (!wanted) setSeconds(0);
    setStage('thinking');
    const opening = await send<{ text: string; language: Tongue; languages: Tongue[] }>(id, '/call', { step: 'answer', language: wanted });
    if (ended()) return;
    if (!opening) return finish('There is nothing left to talk about for this delivery.');
    let { text, language } = opening;
    setOffered(opening.languages);
    for (;;) {
      setTongue(language);
      setSaid(text);
      setStage('speaking');
      if (!(await speak(text, language))) {
        setProblem('This browser has no voice for this language, so please read along.');
        await pause(1500);
      }
      const now = !ended() && (await send<Chat>(id));
      if (ended()) return;
      if (!now || now.over) return finish();
      setBrand(now.brand);
      setWords('');
      const heard = await hear(now.language);
      if (ended()) return;
      setWords(heard);
      setStage('thinking');
      const reply = await send<{ messages: { text: string }[] }>(id, '/messages', { text: heard });
      const after = reply && (await send<Chat>(id));
      if (ended()) return;
      if (!after) return finish('The connection was lost. Your chat is still open.');
      language = after.language;
      text = reply.messages.map((one) => one.text).join(' ') || 'A person from the shop reads this now.';
    }
  }

  function finish(text?: string) {
    const { chat: id } = call.current;
    const over = call.current = { chat: id };
    hush();
    turn.current?.take('');
    if (text) setSaid(text);
    setStage('over');
    void send(id, '/call', { step: 'end' });
    setTimeout(() => call.current === over && setStage('quiet'), 5000);
  }
  const decline = () => { setStage('quiet'); void send(chat!, '/call', { step: 'end' }); };
  const type = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('text')).trim();
    event.currentTarget.reset();
    if (text) turn.current?.take(text);
  };

  if (stage === 'quiet') return null;
  return createPortal(
    <div className="call-back">
      <section className={`call ${stage}`} role="dialog" aria-label="Call from the delivery team">
        <div className="call-face" aria-hidden="true"><i /><i /><i /><svg viewBox="0 0 24 24"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg></div>
        <h2>{brand || 'Dellivery'}</h2>
        <p className="call-state" role="status">{LINES[stage]}{stage !== 'ringing' && <time>{clock(seconds)}</time>}</p>
        {talking && (
          <div className="call-tongues" role="group" aria-label="Language">
            {LANGUAGES.filter(([code]) => offered.includes(code)).map(([code, name]) => <button key={code} aria-pressed={code === (tongue === 'hinglish' ? 'hi' : tongue)} onClick={() => talk(call.current.chat, code)}>{name}</button>)}
          </div>
        )}
        {stage !== 'ringing' && (
          <>
            <div className="call-wave" aria-hidden="true">{Array.from({ length: 21 }, (_, bar) => <i key={bar} style={{ animationDelay: `${(bar * 137) % 900}ms` }} />)}</div>
            <p className="call-said">{said}</p>
            {words && <p className="call-heard">{words}</p>}
            {problem && <p className="call-problem">{problem}</p>}
            {typing && talking && <form onSubmit={type}><input name="text" aria-label="Your answer" placeholder="Type your answer" autoComplete="off" maxLength={300} autoFocus disabled={stage === 'thinking'} /><button disabled={stage === 'thinking'}>Send</button></form>}
          </>
        )}
        <div className="call-buttons">
          {stage === 'ringing' ? (
            <><button className="call-no" onClick={decline}>Decline</button><button className="call-yes" onClick={() => talk(chat!)}>Answer</button></>
          ) : talking && (
            <>
              {canListen && stage === 'waiting' && <button className="call-yes" onClick={() => turn.current?.listen()}>Tap to talk</button>}
              {!typing && <button className="call-soft" onClick={() => setTyping(true)}>Type instead</button>}
              <button className="call-no" onClick={() => finish()}>End call</button>
            </>
          )}
        </div>
        {talking && <small>Your browser turns your voice into text. We keep only the words.</small>}
      </section>
    </div>,
    document.body,
  );
}
