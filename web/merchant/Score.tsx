/** The shop's score out of 100: how it moves, what it is made of, how to raise it, and the goals for the month. */

import { useState, type FormEvent } from 'react';
import { sum } from '../../src/figures';
import { GOALS, type Goals, type Progress, type ScorePart } from '../../src/score';
import { api, useLive } from './api';
import { Dial, Empty, Field, Meter, Modal, type Tone } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { DayLine } from './report-charts';
import { Badge, Do, Icon, Loading, PageTitle, rupees, toast } from './ui';
import './score.css';

interface Data {
  score: number | null; parts: ScorePart[]; samples: boolean; change: { by: number; why: string | null } | null;
  history: { day: string; score: number; later: boolean; why: string | null }[];
  goals: Goals; progress: Progress[]; suggested: Goals;
}

const KEYS = Object.keys(GOALS) as (keyof Goals)[];
const percent = (value: number) => `${Math.round(value)}%`;
const SHOW: Record<keyof Goals, (value: number) => string> = { sales: rupees, margin: rupees, returns: percent, arrived: percent };
const points = (count: number) => `${count} ${count === 1 ? 'point' : 'points'}`;
const words = (score: number) => (score >= 75 ? 'Your shop is in good shape' : score >= 50 ? 'Your shop does well, with room to grow' : 'Your shop needs some care');

/** How many points of the whole score a part can still give. Parts without data do not count, so the others weigh more. */
function toWin(parts: ScorePart[]): { part: ScorePart; gain: number }[] {
  const known = parts.filter((part) => part.points !== null);
  const all = sum(known.map(({ most }) => most));
  return known.map((part) => ({ part, gain: Math.round(((part.most - part.points!) / all) * 100) })).filter(({ gain }) => gain).sort((a, b) => b.gain - a.gain);
}

const Part = ({ part: { name, about, how, most, points: got, now, step, link }, best }: { part: ScorePart; best: boolean }) => (
  <li className={got === null ? 'score-empty' : ''}>
    <div><b>{name}</b>{best && <Badge kind="new">Most to win</Badge>}<p>{about}</p></div>
    <div className="score-meter">{got === null ? <small>Does not count yet</small> : <><span><b>{got}</b> of {most}</span><Meter label={name} value={got} of={most} tone={got >= most * 0.75 ? 'good' : got >= most * 0.4 ? 'warn' : 'bad'} /></>}</div>
    <div><p>{now}</p><details><summary>How it is worked out</summary><p>{how}</p></details></div>
    {got !== null && got < most ? <a className="score-step" href={`#/${link}`}><span>{step}</span><Icon name="right" /></a> : <span className="score-full">{got === null ? '' : <><Icon name="check" />All points</>}</span>}
  </li>
);

const STATES: Record<Progress['state'], [Tone, string, string]> = { good: ['good', 'delivered', 'On track'], behind: ['warn', 'needs_ops', 'Behind'], early: ['calm', 'none', 'Too early to say'] };

const Goal = ({ goal: { goal, label, target, now, state, text, gone } }: { goal: Progress }) => {
  const [tone, badge, word] = STATES[state];
  return (
    <li>
      <header><span>{label}</span><Badge kind={badge}>{word}</Badge></header>
      <p className="score-now"><b>{now === null ? '–' : SHOW[goal](now)}</b> of {goal === 'returns' ? 'at most ' : ''}{SHOW[goal](target)}</p>
      <div className="score-bar"><Meter label={label} value={now ?? 0} of={target} tone={tone} />{gone !== undefined && <i style={{ left: `${gone}%` }}><small className={gone > 85 ? 'end' : ''}>Today</small></i>}</div>
      <p>{text}</p>
    </li>
  );
};

function GoalForm({ goals, suggested, onClose, onDone }: { goals: Goals; suggested: Goals; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [typed, setTyped] = useState(() => Object.fromEntries(KEYS.map((key) => [key, String(goals[key] ?? '')])) as Record<keyof Goals, string>);
  const [problem, setProblem] = useState('');
  const units: Record<keyof Goals, string> = { sales: 'In rupees', margin: 'In rupees, after product costs and returned parcels', returns: 'In percent', arrived: 'In percent' };
  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await api('ops/score/goals', 'PUT', Object.fromEntries(KEYS.map((key) => [key, typed[key].trim() ? Number(typed[key].replace(/[₹,%\s]/g, '')) : null])));
      await onDone();
      onClose();
      toast('Your goals are saved.');
    } catch (error) { setProblem((error as Error).message); }
  }
  return (
    <Modal title="Goals for each month" onClose={onClose}>
      <form className="score-form" onSubmit={save}>
        <p className="muted">Leave a goal empty if you do not need it. AI apps read your goals too.</p>
        {KEYS.map((key) => (
          <Field key={key} label={GOALS[key].label} hint={<>{units[key]}.{suggested[key] !== null && <> A good next step is <button type="button" className="link" onClick={() => setTyped({ ...typed, [key]: String(suggested[key]) })}>{SHOW[key](suggested[key])}</button></>}</>}>
            <input inputMode="numeric" value={typed[key]} onChange={({ target }) => setTyped({ ...typed, [key]: target.value })} />
          </Field>
        ))}
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button className="main">Save the goals</button>
      </form>
    </Modal>
  );
}

export function Score(_: { argument: string }) {
  const { label, about } = pageFor('reports/score');
  const { can } = useMe();
  const { data, error, reload } = useLive<Data>('ops/score');
  const [editing, setEditing] = useState(false);
  if (!data) return <Loading error={error} />;
  const { score, parts, change, history, goals, progress, suggested, samples } = data;
  if (score === null) return <><PageTitle title={label} about={about} /><section className="panel"><Empty icon="star" title="No score yet"><p>It starts with your first order. Add products and share your shop.</p><a className="button main" href="#/products">Open the catalogue</a></Empty></section></>;
  const [next, second] = toWin(parts);
  const mayChange = can('PUT', '/score/goals');
  const wished = KEYS.filter((key) => suggested[key] !== null);
  const lowest = Math.min(...history.map((one) => one.score));
  const useSuggested = async () => { await api('ops/score/goals', 'PUT', suggested); await reload(); };
  return (
    <>
      <PageTitle title={label} about={about} />
      <section className="panel score-top">
        <Dial value={score} label="of 100" size={148} />
        <div>
          <h2>{words(score)}</h2>
          <p>{!change ? 'Come back in a week to see how it moves.' : change.why ?? 'It is the same as a week ago.'}</p>
        </div>
        {next && (
          <div className="score-next">
            <small>This raises it most</small>
            <b>{next.part.step}</b>
            <p>{next.part.name} can still bring you {points(next.gain)}.{second && <> After that comes {second.part.name}, with {points(second.gain)}.</>}</p>
            <a className="button main" href={`#/${next.part.link}`}>Start here</a>
          </div>
        )}
      </section>

      <section className="panel">
        <header><h2>What it is made of</h2><span className="muted">Always from the last 30 days</span></header>
        <ul className="score-parts">{parts.map((part) => <Part key={part.id} part={part} best={part.id === next?.part.id} />)}</ul>
      </section>

      <section className="panel">
        <header><h2>Goals for this month</h2>{mayChange && progress.length > 0 && <button className="small" onClick={() => setEditing(true)}><Icon name="edit" />Change</button>}</header>
        {progress.length ? <ul className="score-goals">{progress.map((goal) => <Goal key={goal.goal} goal={goal} />)}</ul> : (
          <div className="score-suggest">
            <p>You have no goals yet. {wished.length ? 'After your last 30 days, these would be a good next step:' : 'Write down what you want to reach each month.'}</p>
            {wished.length > 0 && <ul className="score-goals">{wished.map((key) => <li key={key}><header><span>{GOALS[key].label}</span></header><p className="score-now"><b>{SHOW[key](suggested[key]!)}</b></p></li>)}</ul>}
            {mayChange && <div className="buttons">{wished.length > 0 && <Do className="main" action={useSuggested} done="Your goals are saved.">Use these goals</Do>}<button className="plain" onClick={() => setEditing(true)}>Write my own</button></div>}
          </div>
        )}
      </section>

      <section className="panel">
        <header><h2>Your score over time</h2></header>
        {history.length > 1 ? <DayLine points={history.map(({ day, score: value, why }) => ({ date: day, value, note: why }))} name="Score" top={100} bottom={Math.max(0, Math.floor((lowest - 5) / 10) * 10)} axis={String} format={(value) => `${value} of 100`} rest={history.length - 1} restLabel="Today" />
          : <p className="muted">The line starts tomorrow, when there are two days to compare.</p>}
        {history.some(({ later }) => later) && <p className="muted">On some days nobody looked at the score. Those days were worked out afterwards, from the orders and the stock of that day.</p>}
      </section>
      {samples && <p className="samples">Made-up sample orders are included. Remove them, and the score shows only your real orders.</p>}
      {editing && <GoalForm goals={goals} suggested={suggested} onClose={() => setEditing(false)} onDone={reload} />}
    </>
  );
}
