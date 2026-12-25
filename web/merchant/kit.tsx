/** Bigger building blocks that many pages share, so that every page looks like one dashboard. */

import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { quietly } from './api';
import { calm } from './motion';
import { Icon, toast, type IconName } from './ui';
import './kit.css';

export { celebrate } from './celebrate';
export { LineChart } from './LineChart';
export { RangePicker, usePeriod } from './RangePicker';

export type Tone = 'good' | 'warn' | 'bad' | 'calm';
export interface Tile { label: string; value: ReactNode; note?: ReactNode; tone?: Tone; href?: string }

/** The top of a page: an icon on a soft purple glow, one sentence, and up to four figures. */
export const Hero = ({ icon, title, about, tiles = [], children }: { icon: IconName; title: string; about: ReactNode; tiles?: Tile[]; children?: ReactNode }) => (
  <section className="hero panel">
    <div className="hero-top"><span className="hero-icon"><Icon name={icon} /></span><div><h1>{title}</h1><p>{about}</p></div>{children && <div className="buttons">{children}</div>}</div>
    {tiles.length > 0 && <div className="hero-tiles">{tiles.map(({ label, value, note, tone = 'calm', href }) => {
      const inside = <><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</>;
      return href ? <a key={label} className={`hero-tile ${tone}`} href={href}>{inside}</a> : <div key={label} className={`hero-tile ${tone}`}>{inside}</div>;
    })}</div>}
  </section>
);

/** An on and off switch. */
export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>
);

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** An open sheet with one crease. kit.css folds it into a dart. */
const PaperPlane = () => <svg className="dart" viewBox="0 0 24 24" aria-hidden="true"><path className="dart-wing" d="M10.5 13.5L10.5 13.5L10.5 13.5Z" /><path className="dart-body" d="M21 3L3 10.5L10.5 13.5L13.5 21Z" /><path d="M21 3L10.5 13.5" /></svg>;

/**
 * For what is sent or approved: the button folds into a paper plane, which waits for the work, flies off and leaves `done` behind.
 * After a problem it offers to try again. The page loads its new data once the plane is gone, `onDone` is for everything else.
 */
export function SendButton({ action, label, done, onDone, className = 'main', disabled }: { action: () => Promise<unknown>; label: string; done: string; onDone?: () => unknown; className?: string; disabled?: boolean }) {
  const [step, setStep] = useState<'ready' | 'fold' | 'fly' | 'done' | 'failed'>('ready');
  async function send(event: MouseEvent) {
    event.stopPropagation(); // The button may stand in a row that opens something.
    if (step !== 'ready' && step !== 'failed') return;
    setStep('fold');
    try {
      await quietly(async () => {
        await Promise.all([action(), wait(calm.matches ? 0 : 620)]);
        setStep('fly');
        await wait(calm.matches ? 0 : 680);
        setStep('done');
        await wait(1000);
      });
    } catch (problem) {
      setStep('failed');
      return toast((problem as Error).message, true);
    }
    await onDone?.();
    await wait(1200);
    setStep('ready');
  }
  return (
    <span className="send" data-step={step}>
      <button type="button" className={className} disabled={disabled} aria-busy={step === 'fold'} aria-label={step === 'failed' ? `${label}: try again` : step === 'done' ? done : label} onClick={send}>
        <span><PaperPlane />{label}</span>
        <span><Icon name="retry" />Try again</span>
        <span><svg className="icon draws" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>{done}</span>
      </button>
      <span className="plane" aria-hidden="true">
        <svg className="trail" viewBox="0 0 110 110"><path d="M4 106Q46 98 104 8" pathLength="1" /><path d="M14 108Q44 104 82 56" pathLength="1" /></svg>
        <PaperPlane />
      </span>
      <span className="hidden-text" role="status">{step === 'done' && done}</span>
    </span>
  );
}

/** A score from 0 to 100 on a ring. */
export function Dial({ value, label, size = 120 }: { value: number; label?: string; size?: number }) {
  const tone = value >= 75 ? 'good' : value >= 50 ? 'warn' : 'bad';
  return (
    <div className={`dial ${tone}`} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Score'}: ${value} of 100`}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="43" /><circle className="dial-value" cx="50" cy="50" r="43" pathLength="100" strokeDasharray={`${value} 100`} /></svg>
      <b>{value}</b>{label && <small>{label}</small>}
    </div>
  );
}

/** Lines of bars, longest first or in any order you give them. The longest bar fills the line, or `of` does. A loss is a bar too, so give it the tone "bad". */
export function Bars({ rows, format = String, of }: { rows: { id: string; label: ReactNode; value: number; note?: ReactNode; tone?: Tone; href?: string }[]; format?: (value: number) => string; of?: number }) {
  const most = of ?? Math.max(...rows.map(({ value }) => Math.abs(value)), 0.001);
  return (
    <ul className="bar-list">
      {rows.map(({ id, label, value, note, tone = 'calm', href }) => (
        <li key={id} className={tone}><span className="bar-label">{href ? <a href={href}>{label}</a> : label}</span><span className="bar-track"><i style={{ width: `${(Math.abs(value) / most) * 100}%` }} /></span><b>{format(value)}</b>{note !== undefined && <small>{note}</small>}</li>
      ))}
    </ul>
  );
}

/** What happened, newest first. */
export const Timeline = ({ items }: { items: { id: string | number; at: ReactNode; title: ReactNode; detail?: ReactNode; icon?: IconName; tone?: Tone }[] }) => (
  <ol className="timeline">{items.map(({ id, at, title, detail, icon, tone = 'calm' }) => <li key={id} className={tone}><i>{icon && <Icon name={icon} />}</i><div><b>{title}</b>{detail && <p>{detail}</p>}<small>{at}</small></div></li>)}</ol>
);

/** A window in the middle of the screen. Escape closes it. */
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [onClose]);
  return createPortal(
    <div className="modal-back" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="round" onClick={onClose} aria-label="Close" autoFocus><Icon name="close" /></button></header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="buttons">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}

/** A label with its input, a hint and a problem. */
export const Field = ({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) => (
  <label className={`field ${error ? 'wrong' : ''}`}><span>{label}</span>{children}{error ? <small role="alert">{error}</small> : hint && <small>{hint}</small>}</label>
);

/** A short message in a coloured box. */
export const Note = ({ tone = 'calm', icon = 'idea', title, children }: { tone?: Tone; icon?: IconName; title?: ReactNode; children?: ReactNode }) => (
  <div className={`note ${tone}`} role="note"><Icon name={icon} /><div>{title && <b>{title}</b>}{children}</div></div>
);

/** Shown when there is nothing to list yet. */
export const Empty = ({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) => <div className="nothing"><Icon name={icon} /><b>{title}</b>{children}</div>;

/** Small choices of which several can be on. */
export const Chips = ({ options, chosen, onChange, label }: { options: [string, string][]; chosen: string[]; onChange: (chosen: string[]) => void; label: string }) => (
  <div className="chips" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={chosen.includes(id)} onClick={() => onChange(chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id])}>{text}</button>)}</div>
);

/** How much of something is used or reached. */
export const Meter = ({ value, of, tone = 'calm', label }: { value: number; of: number; tone?: Tone; label: string }) => (
  <span className={`meter ${tone}`} role="img" aria-label={`${label}: ${value} of ${of}`}><i style={{ width: `${Math.min(100, (value / (of || 1)) * 100)}%` }} /></span>
);
