/** What every AI of this shop should know. People write it here. An AI app can only suggest something. */

import { useState, type FormEvent } from 'react';
import { dayWord } from '../../src/figures';
import { KINDS, LONGEST, type Memory as Entry, type MemoryKind } from '../../src/memory';
import { api, useLive } from './api';
import { Field, Modal, Note, Switch } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { Badge, Do, Icon, Loading, PageTitle, toast, type IconName } from './ui';
import './memory.css';

interface Data { entries: Entry[]; text: string; left: number }

const LIST = Object.keys(KINDS) as MemoryKind[];
const ICONS: Record<MemoryKind, IconName> = { rule: 'check', avoid: 'close', goal: 'star', voice: 'chat', about: 'shop', product: 'products' };
const EXAMPLES: Record<MemoryKind, string> = {
  rule: 'Never give more than 15% off shirts.',
  avoid: 'Leave the watches at full price.',
  goal: 'We want more customers who come back, not only more orders.',
  voice: 'Write warmly, in short and simple sentences.',
  about: 'We are a small family shop, and we pack every order by hand.',
  product: 'The linen shirt runs small. Tell customers to take one size up.',
};

const indianDay = (at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const day = (date: string) => dayWord(date, { day: 'numeric', month: 'short' });
const writer = ({ by, app, at }: Entry) => `${app ? `${app}, for ${by}` : by}, ${day(indianDay(at))}`;

/** `accepted` means that saving also accepts what an AI app suggested. */
type Draft = Pick<Entry, 'kind' | 'text' | 'ends'> & { id?: number; accepted?: true };

function Editor({ draft, onClose, onDone }: { draft: Draft; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [kind, setKind] = useState(draft.kind);
  const [text, setText] = useState(draft.text);
  const [ends, setEnds] = useState(draft.ends ?? '');
  const [problem, setProblem] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    const entry = { kind, text, ends: ends || null };
    try {
      await (draft.id ? api(`ops/memory/${draft.id}`, 'PUT', { ...entry, ...(draft.accepted && { accepted: true }) }) : api('ops/memory', 'POST', entry));
      await onDone();
      onClose();
      toast('Saved. Every AI of your shop knows it now.');
    } catch (error) { setProblem((error as Error).message); }
  }
  return (
    <Modal title={draft.id ? 'Change this entry' : 'Tell your AI something'} onClose={onClose}>
      <form className="memory-form" onSubmit={save}>
        <Field label="What is it about?" hint={KINDS[kind].about}><select value={kind} onChange={({ target }) => setKind(target.value as MemoryKind)}>{LIST.map((id) => <option key={id} value={id}>{KINDS[id].name}</option>)}</select></Field>
        <Field label="In one or two sentences" error={problem} hint={`${text.length} of ${LONGEST} characters. No phone numbers, email addresses or passwords.`}><textarea rows={4} maxLength={LONGEST} required value={text} placeholder={`For example: ${EXAMPLES[kind]}`} onChange={({ target }) => { setText(target.value); setProblem(''); }} /></Field>
        <Field label="Last day" hint="Leave it empty if it counts for good."><input type="date" min={indianDay(Date.now())} value={ends} onChange={({ target }) => setEnds(target.value)} /></Field>
        <button className="main">{draft.accepted ? 'Save and accept' : 'Save'}</button>
      </form>
    </Modal>
  );
}

function Card({ entry, mayChange, onEdit, onDone }: { entry: Entry; mayChange: boolean; onEdit: (draft: Draft) => void; onDone: () => Promise<unknown> }) {
  const [sure, setSure] = useState(false);
  const { id, text, ends, active, kind } = entry;
  const over = ends !== null && ends < indianDay(Date.now());
  const turn = (on: boolean) => api(`ops/memory/${id}`, 'PUT', { active: on }).then(onDone, (problem: Error) => toast(problem.message, true));
  return (
    <li className={active && !over ? '' : 'is-off'}>
      <p>{text}</p>
      <div>
        <small>{writer(entry)}{ends && !over && `, until ${day(ends)}`}{over && <Badge kind="none">Ended on {day(ends)}</Badge>}{!active && <Badge kind="none">Off</Badge>}</small>
        {mayChange && (sure ? <span className="memory-sure"><small>Delete it for good?</small><Do className="small fail-button" action={async () => { await api(`ops/memory/${id}`, 'DELETE'); await onDone(); }} done="Deleted.">Delete</Do><button className="small" onClick={() => setSure(false)}>Keep</button></span> : <span>
          <button className="round" aria-label="Change" title="Change" onClick={() => onEdit({ id, kind, text, ends })}><Icon name="edit" /></button>
          <button className="round" aria-label="Delete" title="Delete" onClick={() => setSure(true)}><Icon name="close" /></button>
          <Switch on={active} label={active ? 'Switch off' : 'Switch on'} onChange={turn} />
        </span>)}
      </div>
    </li>
  );
}

export function Memory(_: { argument: string }) {
  const { label, about } = pageFor('memory');
  const { can } = useMe();
  const { data, error, reload } = useLive<Data>('ops/memory');
  const [draft, setDraft] = useState<Draft>();
  if (!data) return <Loading error={error} />;
  const waiting = data.entries.filter(({ accepted }) => !accepted);
  const mayChange = can('POST', '/memory');
  const write = (kind: MemoryKind, text = '') => setDraft({ kind, text, ends: null });
  return (
    <>
      <PageTitle title={label} about={about}>{mayChange && <button className="main" onClick={() => write('rule')}><Icon name="plus" />Tell your AI something</button>}</PageTitle>
      {waiting.length > 0 && (
        <section className="panel memory-waiting">
          <header><h2>An AI app wants to remember this</h2></header>
          <p className="muted">It counts only after you accept it.</p>
          <ul>{waiting.map((entry) => (
            <li key={entry.id}>
              <div><Badge kind="new">{KINDS[entry.kind].name}</Badge><p>{entry.text}</p><small>{writer(entry)}</small></div>
              {mayChange && <div className="buttons">
                <Do className="link quiet" action={async () => { await api(`ops/memory/${entry.id}`, 'DELETE'); await reload(); }} done="Deleted.">Delete</Do>
                <button className="small" onClick={() => setDraft({ ...entry, accepted: true })}>Change</button>
                <Do className="small strong" action={async () => { await api(`ops/memory/${entry.id}`, 'PUT', { accepted: true }); await reload(); }} done="Accepted. Every AI of your shop knows it now."><Icon name="check" />Accept</Do>
              </div>}
            </li>
          ))}</ul>
        </section>
      )}
      <div className="memory-desk">
        <div className="memory-kinds">
          {LIST.map((kind) => {
            const entries = data.entries.filter((entry) => entry.accepted && entry.kind === kind);
            return (
              <section key={kind} className="panel">
                <header><span className="memory-icon"><Icon name={ICONS[kind]} /></span><div><h2>{KINDS[kind].name}</h2><p>{KINDS[kind].about}</p></div>{mayChange && <button className="round" aria-label={`Add to ${KINDS[kind].name}`} title="Add" onClick={() => write(kind)}><Icon name="plus" /></button>}</header>
                {entries.length ? <ul>{entries.map((entry) => <Card key={entry.id} entry={entry} mayChange={mayChange} onEdit={setDraft} onDone={reload} />)}</ul>
                  : <div className="memory-example"><small>For example</small><p>{EXAMPLES[kind]}</p>{mayChange && <button className="link" onClick={() => write(kind, EXAMPLES[kind])}>Start from this</button>}</div>}
              </section>
            );
          })}
        </div>
        <aside className="panel memory-seen">
          <header><h2>This is what an AI app sees</h2></header>
          {data.text ? <p className="memory-text">{data.text}</p> : <p className="muted">Nothing yet. Write your first sentence, and it shows up here.</p>}
          {data.left > 0 && <Note tone="warn" icon="alert" title={`${data.left} ${data.left === 1 ? 'entry does' : 'entries do'} not fit`}><p>An AI reads 4,000 characters at most. Shorten what you can, or switch off what matters least.</p></Note>}
          <p className="muted">Your goals from the page <a href="#/reports/score">Shop score</a> are in it too. These are wishes. They never switch off a limit of the shop, such as the least profit on a price.</p>
        </aside>
      </div>
      {draft && <Editor draft={draft} onClose={() => setDraft(undefined)} onDone={reload} />}
    </>
  );
}
