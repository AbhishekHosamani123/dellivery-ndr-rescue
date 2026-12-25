/** The first page of the day: what happened, what to do first, and what the AI did meanwhile. */

import { useEffect, useState } from 'react';
import { dayWord } from '../../src/figures';
import { show, type Figure } from '../../src/insight-report';
import type { Task } from '../../src/tasks';
import type { Language } from '../../src/understand';
import { api, useLive } from './api';
import { Empty, Timeline } from './kit';
import { useMe } from './me';
import { Change, Do, Icon, Loading, rupees, Tabs, toast, when } from './ui';
import './briefing.css';

interface Report {
  /** The day of today, and in `date` the day of yesterday. */
  now: string; date: string; weekday: string; weeks: number; hello: string; figures: Figure[]; good: string[]; samples: boolean; open: number;
  first: (Task & { worth: { rupees: number; how: string } | null })[];
  ai: { since: number; total: number; rows: { at: number; name: string; app: string; text: string; link: string }[]; chats: number; rescued: number; waiting: number };
  today: { text: string; link: string }[];
  note: { language: Language; facts: string[]; text: string | null; writing: boolean };
}

const LANGUAGES: [Language, string][] = [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்']];
/** Hinglish is written in Latin letters, so an Indian English voice reads it best. */
const VOICES: Record<Language, { code: string; name: string; rupees: string }> = {
  en: { code: 'en-IN', name: 'English', rupees: 'rupees' }, hinglish: { code: 'en-IN', name: 'English', rupees: 'rupaye' }, hi: { code: 'hi-IN', name: 'Hindi', rupees: 'रुपये' }, ta: { code: 'ta-IN', name: 'Tamil', rupees: 'ரூபாய்' },
};
const savedLanguage = () => LANGUAGES.find(([one]) => one === localStorage.getItem('briefing-language'))?.[0] ?? 'en';

/** Reads the text with a voice of this device. Nothing is sent anywhere. */
function ReadAloud({ text, language }: { text: string; language: Language }) {
  const [reading, setReading] = useState(false);
  useEffect(() => {
    speechSynthesis.getVoices(); // The first call makes the browser load its voices.
    return () => speechSynthesis.cancel();
  }, []);
  useEffect(() => { speechSynthesis.cancel(); setReading(false); }, [language]);
  function press() {
    speechSynthesis.cancel();
    if (reading) return setReading(false);
    const { code, name, rupees: word } = VOICES[language];
    const voices = speechSynthesis.getVoices().filter(({ lang }) => lang.startsWith(code.slice(0, 2)));
    if (!voices.length) return toast(`This device has no ${name} voice. Add one in its settings, or choose another language.`, true);
    const speech = new SpeechSynthesisUtterance(text.replace(/₹([\d,]+)/g, `$1 ${word}`));
    speech.voice = voices.find(({ lang }) => lang.replace('_', '-') === code) ?? voices[0];
    speech.lang = speech.voice.lang;
    speech.rate = 0.95;
    speech.onend = speech.onerror = () => setReading(false);
    speechSynthesis.speak(speech);
    setReading(true);
  }
  return <button className="plain" aria-pressed={reading} onClick={press}><Icon name={reading ? 'close' : 'megaphone'} />{reading ? 'Stop' : 'Read it to me'}</button>;
}

function First({ data, onDone }: { data: Report; onDone: () => Promise<unknown> }) {
  const { can } = useMe();
  if (!data.first.length) return <Empty icon="check" title="Nothing waits for you"><p>New orders and questions show up here.</p></Empty>;
  return (
    <ol className="brief-first">
      {data.first.map(({ key, title, detail, evidence, urgent, worth, act, link, kind }) => (
        <li key={key}>
          <div><b>{title}</b>{urgent && <span className="badge failed">Urgent</span>}<p>{detail}</p><small>{evidence}</small></div>
          {worth && <p className="brief-worth"><b>{rupees(worth.rupees)}</b><small>{worth.how}</small></p>}
          <div className="buttons">
            {act && can('POST', `/${act.path}`) && <Do className="small strong" action={async () => { await api(`ops/${act.path}`, 'POST', act.body); await onDone(); }} done="Done.">{act.label}</Do>}
            {kind === 'team' ? can('POST', '/tasks') && <Do className="small" action={async () => { await api(`ops/tasks/${key}/done`, 'POST'); await onDone(); }} done="Well done."><Icon name="check" />Done</Do> : <a className="small" href={`#/${link}`}>Open</a>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

export function Briefing(_: { argument: string }) {
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const { data, error, reload } = useLive<Report>(`ops/briefing?language=${language}`);
  if (!data) return <Loading error={error} />;
  const { note, ai } = data;
  const ready = note.language === language;
  const written = ready ? note.text : null;
  const text = written ?? note.facts.join(' ');
  const end = text.search(/(?<=[.।])\s/);
  const from = !ready || note.writing ? `The AI is writing this in ${LANGUAGES.find(([one]) => one === language)![1]}.`
    : written ? 'Written by AI from the figures below. Each number was checked against them.'
    : language === 'en' ? 'Made from the figures below.' : 'The AI could not write it just now, so this is the plain English text.';
  return (
    <>
      <section className="panel brief-top">
        <div className="brief-tools"><p>{dayWord(data.now, { weekday: 'long', day: 'numeric', month: 'long' })}</p><div className="buttons"><Tabs label="Language" options={LANGUAGES} chosen={language} onChoose={(value) => { localStorage.setItem('briefing-language', value); setLanguage(value as Language); }} /><ReadAloud text={text} language={written ? language : 'en'} /></div></div>
        <h1>{data.hello}</h1>
        <div key={text} className="brief-text" lang={written && language !== 'hinglish' ? language : 'en'}><p className="brief-news">{end < 0 ? text : text.slice(0, end)}</p>{end > 0 && <p>{text.slice(end + 1)}</p>}</div>
        <small className={!ready || note.writing ? 'brief-writing' : ''}><Icon name={language === 'en' && !written && !note.writing ? 'chart' : 'spark'} />{from}</small>
      </section>

      <section className="panel">
        <header><h2>Yesterday, {dayWord(data.date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>{data.weeks > 0 && <span className="legend brief-key"><span><i />Yesterday</span><span><i />Average of the last {data.weeks} {data.weekday}s</span></span>}</header>
        <ul className="brief-figures">
          {data.figures.map(({ label, value, unit, before }) => {
            const most = Math.max(value, before ?? 0, 1);
            return (
              <li key={label}><span>{label}</span><b>{show(value, unit)}</b>
                {before === undefined ? <small>Not enough {data.weekday}s yet to compare</small> : <>
                  <span className="brief-bars" aria-hidden="true"><i style={{ width: `${(Math.max(0, value) / most) * 100}%` }} /><i style={{ width: `${(Math.max(0, before) / most) * 100}%` }} /></span>
                  <small>Usual: {unit === 'number' ? before.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : show(before, unit)} <Change now={value} before={before} /></small>
                </>}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="two wide brief-main">
        <section className="panel">
          <header><h2>Do this first</h2><a href="#/tasks">{data.open > data.first.length ? `All ${data.open} tasks` : 'All tasks'}</a></header>
          <First data={data} onDone={reload} />
        </section>
        <div>
          <section className="panel">
            <header><h2>Good news</h2></header>
            {data.good.length ? <ul className="brief-list good">{data.good.map((one) => <li key={one}><Icon name="check" />{one}</li>)}</ul> : <p className="muted">Nothing stands out since yesterday. A quiet day is fine too.</p>}
          </section>
          <section className="panel">
            <header><h2>Planned for today</h2></header>
            {data.today.length ? <ul className="brief-list">{data.today.map(({ text: what, link }) => <li key={what}><Icon name="clock" /><a href={`#/${link}`}>{what}</a></li>)}</ul> : <p className="muted">Nothing is planned for today. You can plan an offer under <a href="#/campaigns">Opportunities</a>.</p>}
          </section>
          <section className="panel">
            <header><h2>What the AI did</h2><span className="muted">Since {when(ai.since)}</span></header>
            {ai.waiting > 0 && <p className="brief-waits"><Icon name="chat" /><a href="#/deliveries">{plural(ai.waiting, 'customer needs', 'customers need')} a person now</a></p>}
            {ai.chats + ai.rescued + ai.total > 0 ? (
              <ul className="brief-ai">
                <li><b>{ai.chats}</b>{ai.chats === 1 ? 'chat' : 'chats'} with customers whose delivery failed</li>
                <li><b>{ai.rescued}</b>{ai.rescued === 1 ? 'parcel' : 'parcels'} rescued</li>
                <li><b>{ai.total}</b>{ai.total === 1 ? 'change' : 'changes'} by your AI apps</li>
              </ul>
            ) : <p className="muted">Nothing since then. The AI agent starts by itself when a delivery fails. Connect ChatGPT, Claude or Gemini under <a href="#/ai">Ask AI</a>, and what they do for you shows up here.</p>}
            {ai.rows.length > 0 && <Timeline items={ai.rows.map(({ at, name, app, text: what, link }) => ({ id: `${at}${what}`, at: `${when(at)}, ${app} for ${name}`, title: <a href={`#/${link}`}>{what}</a>, icon: 'spark' as const }))} />}
          </section>
        </div>
      </div>
      <p className="samples">Sales are what shoppers paid for the products, without delivery. {data.samples && 'Made-up sample orders are included. '}<a className="link" href="#/reports/owner">Read the full report</a></p>
    </>
  );
}
