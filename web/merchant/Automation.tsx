/** The rules of the shop: what each one does, how much it may do alone, what it would do now, and the log. */

import { useEffect, useState, type FormEvent } from 'react';
import type { AutomationsView, LogEntry, Preview, RuleDetails, RuleView, Shown } from '../../src/automation-views';
import type { Draft } from '../../src/rule-words';
import { RULES, type LogState, type Mode, type RuleGroup, type RuleId, type Settings } from '../../src/rules';
import { api, useLive } from './api';
import { Pages } from './DataTable';
import { Empty, Hero, Modal, Note, Switch, Timeline } from './kit';
import { useMe } from './me';
import { NumberIn, RuleSentence } from './RuleSentence';
import { Badge, Count, Do, Drawer, go, Icon, Loading, PageTitle, Tabs, toast, when, type IconName } from './ui';
import './automation.css';

const GROUPS: Record<RuleGroup, IconName> = { Orders: 'orders', Deliveries: 'truck', Stock: 'box', Offers: 'gift', Reviews: 'star', Money: 'money' };
const modeName = (id: RuleId, mode: Mode) => ({ off: 'Off', ask: 'Ask me first', alone: RULES[id].modes.length > 2 ? 'Does it alone' : 'On' }[mode]);
const times = (count: number) => (count === 1 ? 'once' : `${count.toLocaleString('en-IN')} times`);

/** Runs a change and shows its problem, if there is one. */
async function attempt(action: () => Promise<unknown>, done?: string) {
  try {
    await action();
    if (done) toast(done);
  } catch (problem) {
    toast((problem as Error).message, true);
  }
}

export function Automation({ argument }: { argument: string }) {
  return argument === 'log' ? <Log /> : <Rules opened={argument} />;
}

/** `opened` is the rule whose details are open. */
function Rules({ opened }: { opened: string }) {
  const { data, error, reload } = useLive<AutomationsView>('ops/automations');
  const mayChange = useMe().can('PUT', '/automations');
  const [group, setGroup] = useState('');
  if (!data) return <Loading error={error} />;
  const { rules, questions, stopped, checked, week } = data;
  const on = rules.filter(({ mode }) => mode !== 'off').length;
  const change = (id: RuleId, body: object, done = 'Saved.') => attempt(async () => { await api(`ops/automations/${id}`, 'PUT', body); await reload(); }, done);
  const setMode = (id: RuleId, mode: Mode) => change(id, { mode }, mode === 'off' ? 'The rule is off.' : mode === 'ask' ? 'The rule asks you before it does anything.' : 'The rule works alone now.');
  const open = rules.find(({ id }) => id === opened);
  return (
    <>
      <Hero icon="bolt" title="Rules" about="Small jobs that your shop does while you sleep. You choose which rules ask first, and which work alone."
        tiles={[
          { label: 'Rules on', value: `${on} of ${rules.length}`, note: stopped ? 'All are stopped now' : 'They look every 15 minutes', tone: stopped ? 'warn' : 'calm' },
          { label: 'Done in 7 days', value: <Count value={week} format={(value) => String(Math.round(value))} />, note: 'See the log', href: '#/automation/log' },
          { label: 'Waiting for your yes', value: questions.length, note: questions.length ? 'Answer below' : 'Nothing to decide', tone: questions.length ? 'warn' : 'calm' },
          { label: 'Last look', value: checked ? when(checked) : 'Not yet', note: stopped ? 'The rules are stopped' : 'The next one within 15 minutes' },
        ]}>
        {mayChange && <label className="au-stop">Stop all rules<Switch on={stopped} label="Stop all rules" onChange={(stop) => attempt(async () => { await api('ops/automations/stop', 'POST', { stop }); await reload(); }, stop ? 'All rules are stopped.' : 'The rules work again.')} /></label>}
      </Hero>
      {stopped && <div className="au-gap"><Note tone="warn" icon="alert" title="All rules are stopped.">They do nothing and send no alerts until you start them again.</Note></div>}
      {questions.length > 0 && <Questions list={questions} mayAnswer={mayChange} onChange={reload} />}
      {mayChange && <OwnWords rules={rules} onChange={reload} />}
      <div className="au-tabs"><Tabs label="Kind of rule" chosen={group} onChoose={setGroup} options={[['', 'All', rules.length], ...Object.keys(GROUPS).map((name): [string, string, number] => [name, name, rules.filter(({ id }) => RULES[id].group === name).length])]} /></div>
      {(Object.keys(GROUPS) as RuleGroup[]).filter((name) => !group || name === group).map((name) => (
        <section key={name} className="au-group">
          <h2><Icon name={GROUPS[name]} />{name}</h2>
          <ul className="au-cards">{rules.filter(({ id }) => RULES[id].group === name).map((rule) => <Card key={rule.id} rule={rule} mayChange={mayChange} onMode={(mode) => setMode(rule.id, mode)} onSettings={(settings) => change(rule.id, { settings })} />)}</ul>
        </section>
      ))}
      {open && <Details key={open.id} rule={open} mayChange={mayChange} onMode={(mode) => setMode(open.id, mode)} onSettings={(settings) => change(open.id, { settings })} onChange={reload} />}
    </>
  );
}

interface CardProps { rule: RuleView; mayChange: boolean; onMode: (mode: Mode) => void; onSettings: (settings: Settings) => void }

const ModeSwitch = ({ rule: { id, mode }, onMode }: Pick<CardProps, 'rule' | 'onMode'>) => (
  <Tabs label={`How “${RULES[id].name}” works`} chosen={mode} onChoose={(value) => value !== mode && onMode(value as Mode)} options={RULES[id].modes.map((one): [string, string] => [one, modeName(id, one)])} />
);

function Card({ rule, mayChange, onMode, onSettings }: CardProps) {
  const { id, mode, settings, last, ready } = rule;
  const { name, why, needs } = RULES[id];
  return (
    <li className={`au-card ${mode === 'off' ? '' : 'au-on'}`}>
      <header><h3>{name}</h3>{last && <small>Last time {when(last)}</small>}</header>
      <RuleSentence id={id} settings={settings} onSave={mayChange ? onSettings : undefined} />
      <p className="muted">{why}</p>
      {!ready && needs && <p className="au-needs"><Icon name="alert" /><span>{needs[0]} <a className="link" href={`#/${needs[1]}`}>Open</a></span></p>}
      <footer>{mayChange ? <ModeSwitch rule={rule} onMode={onMode} /> : <Badge kind={mode === 'off' ? 'none' : 'open'}>{modeName(id, mode)}</Badge>}<a className="small" href={`#/automation/${id}`}>Try it</a></footer>
    </li>
  );
}

function Questions({ list, mayAnswer, onChange }: { list: LogEntry[]; mayAnswer: boolean; onChange: () => Promise<void> }) {
  const answer = (id: number, yes: boolean) => async () => { try { await api(`ops/automations/log/${id}`, 'POST', { yes }); } finally { await onChange(); } };
  return (
    <section className="panel au-questions">
      <header><h2>Waiting for your yes</h2><small>A question goes away when it is not needed any more.</small></header>
      <ul className="rows">{list.map(({ id, rule, text, why, link, at }) => (
        <li key={id}><Icon name={GROUPS[RULES[rule].group]} /><span><b>{text}?</b><small>{why} <a className="link" href={`#/${link}`}>Look at it</a></small><small>{RULES[rule].name}, asked {when(at)}</small></span>
          {mayAnswer && <div className="buttons"><Do className="small" action={answer(id, false)} done="The rule leaves this alone for 30 days.">No</Do><Do className="small strong" action={answer(id, true)} done="Done.">Yes, do it</Do></div>}</li>
      ))}</ul>
    </section>
  );
}

// One rule: how it works, what it would do, and what came of it

function Details({ rule, mayChange, onMode, onSettings, onChange }: CardProps & { onChange: () => Promise<void> }) {
  const { id, mode, settings } = rule;
  const { name, daily, pause } = RULES[id];
  const { data, reload } = useLive<RuleDetails>(`ops/automations/${id}`);
  const [preview, setPreview] = useState<Preview | string>();
  const numbers = JSON.stringify(settings);
  useEffect(() => {
    let wanted = true;
    api<Preview>(`ops/automations/${id}/run`, 'POST', { try: true, settings: JSON.parse(numbers) }).then((made) => wanted && setPreview(made), (problem: Error) => wanted && setPreview(problem.message));
    return () => { wanted = false; };
  }, [id, numbers]);
  async function run() {
    const { count } = await api<{ count: number }>(`ops/automations/${id}/run`, 'POST', {});
    toast(count ? (mode === 'ask' ? `It asks you ${times(count)}.` : `Done ${times(count)}.`) : 'There was nothing to do.');
    await Promise.all([reload(), onChange()]);
  }
  return (
    <Drawer title={name} onClose={() => go('automation')}>
      <div className="order au-details">
        <Flow id={id} settings={settings} onSettings={mayChange ? onSettings : undefined} />
        <p className="muted">At most {times(daily)} a day. It leaves the same thing alone for {pause === 1 ? 'a day' : `${pause} days`}.</p>
        {mayChange && <div className="buttons au-run"><ModeSwitch rule={rule} onMode={onMode} />{mode !== 'off' && <Do className="small" action={run}>Run it now</Do>}</div>}
        {!preview ? <Loading /> : typeof preview === 'string' ? <Loading error={preview} /> : <Tried id={id} preview={preview} />}
        <section>
          <h3>What came of it in 30 days</h3>
          <p>{data?.result ?? (mode === 'off' ? 'Nothing yet, because the rule is off.' : 'Nothing yet. It has not found anything to do.')}</p>
          {data && data.log.length > 0 && <History entries={data.log} mayUndo={mayChange} onChange={async () => { await Promise.all([reload(), onChange()]); }} />}
          {data && data.log.length > 0 && <a className="link" href="#/automation/log">Open the whole log</a>}
        </section>
      </div>
    </Drawer>
  );
}

/** When, check, do: the way of a rule, from top to bottom. */
function Flow({ id, settings, onSettings }: { id: RuleId; settings: Settings; onSettings?: (settings: Settings) => void }) {
  const { when: start, then, check } = RULES[id];
  const text = (part: string) => part.split(/\{(\w+)\}/).map((word, index) => (index % 2 ? onSettings
    ? <NumberIn key={index} value={settings[word]} label={RULES[id].settings[word].label} onSave={(value) => onSettings({ [word]: value })} />
    : <b key={index}>{settings[word].toLocaleString('en-IN')}</b> : word));
  return (
    <ol className="au-flow">
      <li><i><Icon name="clock" /></i><div><small>When</small><p>{text(start.replace(/^When /, '').replace(/,$/, ''))}</p></div></li>
      <li><i><Icon name="search" /></i><div><small>Check</small><p>{check}</p></div></li>
      <li><i><Icon name="bolt" /></i><div><small>Do</small><p>{text(then.replace(/\.$/, ''))}</p></div></li>
    </ol>
  );
}

function Tried({ id, preview: { now, past, pastCount, real } }: { id: RuleId; preview: Preview }) {
  const samples = now.length !== real.now || pastCount !== real.past;
  return (
    <>
      <section>
        <h3>If it looked now</h3>
        <Finds list={now} none="It would do nothing. There is nothing to do right now." />
      </section>
      <section>
        <h3>In the last 30 days</h3>
        {past ? <><p>It would have done something <b>{times(pastCount)}</b>.</p><Finds list={past} /></> : <p>{RULES[id].noPast}</p>}
      </section>
      {samples && <Note title="This preview counts made-up sample orders too.">With your real orders only, it would act {times(real.now)} now{past && `, and ${times(real.past)} in the last 30 days`}. A rule that is on never touches sample orders.</Note>}
    </>
  );
}

function Finds({ list, none }: { list: Shown[]; none?: string }) {
  const [all, setAll] = useState(false);
  if (!list.length) return none ? <p>{none}</p> : null;
  return (
    <>
      <ul className="au-finds">{list.slice(0, all ? undefined : 4).map(({ what, why, at, sample }, index) => <li key={index}><b>{what}</b><small>{why}</small><small>{at && new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}{sample && <Badge kind="none">Sample</Badge>}</small></li>)}</ul>
      {list.length > 4 && !all && <button className="link" onClick={() => setAll(true)}>Show {list.length - 4} more</button>}
    </>
  );
}

// The log

const STATE: Record<LogState, { tone: 'good' | 'warn' | 'calm'; icon: IconName; text: string }> = {
  done: { tone: 'good', icon: 'check', text: 'Done' }, refused: { tone: 'calm', icon: 'close', text: 'You said no' }, undone: { tone: 'warn', icon: 'back', text: 'Taken back' }, waiting: { tone: 'calm', icon: 'clock', text: 'Waits for your yes' },
};

const History = ({ entries, mayUndo, onChange }: { entries: LogEntry[]; mayUndo: boolean; onChange: () => Promise<void> }) => (
  <Timeline items={entries.map(({ id, at, rule, text, why, link, state, by, undo }) => ({
    id, at: `${when(at)}, ${RULES[rule].name}${by ? `, by ${by}` : ''}`, icon: STATE[state].icon, tone: STATE[state].tone,
    title: <a className="au-entry" href={`#/${link}`}>{text}</a>,
    detail: <>{state !== 'done' && <><Badge kind="none">{STATE[state].text}</Badge> </>}{why}{undo && mayUndo && <> <Do className="link" action={async () => { await api(`ops/automations/log/${id}/undo`, 'POST'); await onChange(); }} done="Taken back.">Undo</Do></>}</>,
  }))} />
);

function Log() {
  const mayUndo = useMe().can('POST', '/automations');
  const [state, setState] = useState('');
  const [rule, setRule] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useLive<{ rows: LogEntry[]; total: number; pageSize: number }>(`ops/automations/log?rule=${rule}&state=${state}&page=${page}`);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageTitle title="Log of the rules" about="What each rule did, when and why. A task, a price or a sale can be taken back."><a className="plain" href="#/automation"><Icon name="bolt" />All rules</a></PageTitle>
      <section className="panel">
        <div className="au-filters">
          <Tabs label="What happened" chosen={state} onChoose={(value) => { setState(value); setPage(1); }} options={[['', 'All'], ['done', 'Done'], ['refused', 'You said no'], ['undone', 'Taken back']]} />
          <select aria-label="Rule" value={rule} onChange={(event) => { setRule(event.target.value); setPage(1); }}><option value="">Every rule</option>{Object.entries(RULES).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</select>
        </div>
        {data.rows.length ? <History entries={data.rows} mayUndo={mayUndo} onChange={reload} />
          : <Empty icon="clock" title={rule || state ? 'Nothing here.' : 'No rule has done anything yet.'}><p>{rule || state ? 'Choose another rule, or show all.' : 'Switch a rule on, and it writes down here what it does.'}</p>{!rule && !state && <a className="main" href="#/automation">Choose a rule</a>}</Empty>}
        {data.total > data.pageSize && <footer className="au-pages"><Pages page={page} total={data.total} size={data.pageSize} name="entries" onPage={setPage} /></footer>}
      </section>
    </>
  );
}

// A rule in your own words

const EXAMPLES = ['Tell me when the linen shirt is under 5 pieces', 'Order 12 ghante se zyada wait kare to batao', 'जब कोई 1 स्टार दे तो बताओ', 'ஸ்டாக் 8 க்கு குறைந்தால் சொல்'];
type Written = Draft & { by: 'ai' | 'words' };

function OwnWords({ rules, onChange }: { rules: RuleView[]; onChange: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Written>();
  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    await attempt(async () => setDraft(await api<Written>('ops/automations/write', 'POST', { text })));
    setBusy(false);
  }
  return (
    <section className="panel au-write">
      <header><h2>Write a rule in your own words</h2><small>English, Hinglish, हिन्दी or தமிழ்</small></header>
      <form onSubmit={send}><label className="search"><Icon name="spark" /><input value={text} maxLength={300} onChange={(event) => setText(event.target.value)} placeholder="Tell me when …" aria-label="Your rule in your own words" /></label><button className="main" disabled={busy || !text.trim()}>{busy ? 'Reading …' : 'Make a draft'}</button></form>
      <div className="au-examples"><small>For example:</small>{EXAMPLES.map((one) => <button key={one} className="small" onClick={() => setText(one)}>{one}</button>)}</div>
      {draft && <DraftCheck draft={draft} rule={draft.kind === 'rule' ? rules.find(({ id }) => id === draft.rule) : undefined} onClose={() => setDraft(undefined)} onSaved={async () => { setDraft(undefined); setText(''); await onChange(); }} />}
    </section>
  );
}

/** Nothing is switched on before the merchant has seen the draft and saved it. */
function DraftCheck({ draft, rule, onClose, onSaved }: { draft: Written; rule?: RuleView; onClose: () => void; onSaved: () => Promise<void> }) {
  const [settings, setSettings] = useState<Settings>(draft.kind === 'rule' ? draft.settings : {});
  const [wishes, setWishes] = useState(draft.kind === 'watch' ? draft.wishes : { under: null, fall: null, out: false });
  const modes = draft.kind === 'rule' ? RULES[draft.rule].modes.filter((mode) => mode !== 'off') : [];
  const [mode, setMode] = useState<Mode>(rule && rule.mode !== 'off' ? rule.mode : modes[0] ?? 'alone');
  const hints = draft.kind !== 'none' && (
    <>
      {draft.by === 'words' && <Note tone="warn" icon="alert">The AI does not answer right now. This draft comes from single words of your text, so check it well.</Note>}
      {draft.moved && <Note tone="warn" icon="alert">Your number was outside the limits of this rule. The nearest one is filled in.</Note>}
    </>
  );
  if (draft.kind === 'none') {
    return (
      <Modal title="I cannot do this yet" onClose={onClose} footer={<><button className="plain" onClick={onClose}>Close</button><button className="main" onClick={() => { onClose(); go(`automation/${draft.closest}`); }}>Look at this rule</button></>}>
        <div className="au-draft"><p>No rule of your shop does this. This one comes closest:</p><div className="au-card"><h3>{RULES[draft.closest].name}</h3><RuleSentence id={draft.closest} settings={Object.fromEntries(Object.entries(RULES[draft.closest].settings).map(([key, { start }]) => [key, start]))} /></div></div>
      </Modal>
    );
  }
  if (draft.kind === 'watch') {
    const save = async () => { await api(`ops/watchlist/${draft.on}/${encodeURIComponent(draft.id)}`, 'PUT', wishes); await onSaved(); };
    return (
      <Modal title="Is this what you mean?" onClose={onClose} footer={<><button className="plain" onClick={onClose}>Not now</button><Do className="main" action={save} done="It is on your watchlist. You get an alert when it happens.">Save it</Do></>}>
        <div className="au-draft">
          {hints}
          <div className="au-card">
            <h3>An alert for {draft.name}</h3>
            {wishes.under !== null && <p className="au-sentence">Tell me when fewer than <NumberIn value={wishes.under} label="Pieces" onSave={(under) => setWishes({ ...wishes, under })} /> pieces are left.</p>}
            {wishes.out && <p className="au-sentence">Tell me when it is sold out.</p>}
            {wishes.fall !== null && <p className="au-sentence">Tell me when its sales fall by more than <NumberIn value={wishes.fall} label="Per cent" onSave={(fall) => setWishes({ ...wishes, fall })} />% in 30 days.</p>}
          </div>
          <p className="muted">It goes on your watchlist, where you can change it at any time.</p>
        </div>
      </Modal>
    );
  }
  const save = async () => { await api(`ops/automations/${draft.rule}`, 'PUT', { mode, settings }); await onSaved(); };
  return (
    <Modal title="Is this what you mean?" onClose={onClose} footer={<><button className="plain" onClick={onClose}>Not now</button><Do className="main" action={save} done="The rule is on.">Save and switch on</Do></>}>
      <div className="au-draft">
        {hints}
        <div className="au-card"><h3>{RULES[draft.rule].name}</h3><RuleSentence id={draft.rule} settings={settings} onSave={(change) => setSettings({ ...settings, ...change })} /><p className="muted">{RULES[draft.rule].why}</p></div>
        {modes.length > 1 && <div className="au-mode"><b>How may it work?</b><Tabs label="How may it work?" chosen={mode} onChoose={(value) => setMode(value as Mode)} options={modes.map((one): [string, string] => [one, modeName(draft.rule, one)])} /></div>}
      </div>
    </Modal>
  );
}
