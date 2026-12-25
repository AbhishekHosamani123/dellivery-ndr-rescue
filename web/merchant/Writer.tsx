/** Better names and texts, written by AI from the product's own facts. The merchant reads each one before the shop shows it. */

import { Fragment, useEffect, useRef, useState } from 'react';
import { MOST } from '../../src/product-input';
import { changedWords, LANGUAGES, TONES, type Copy, type Part, type Tone, type Topic, type WriterLanguage } from '../../src/product-rules';
import { api, useLive } from './api';
import { Field, Note } from './kit';
import { useMe } from './me';
import { Pic, TOPIC } from './product-bits';
import { Badge, Do, go, Icon, Loading, PageTitle, Tabs, toast } from './ui';

interface Text extends Copy { id: string; hidden: boolean; page: Part; complaint: Topic | null; suggestion: (Copy & { tone: Tone; language: WriterLanguage }) | null; old: Copy | null }
const isWeak = ({ page, complaint, suggestion }: Text) => !!suggestion || !!complaint || page.score! < 75;

/** Words that the old text does not have are marked. */
const Marked = ({ old, text }: { old: string; text: string }) => changedWords(old, text).map(({ text: words, changed }, index) => <Fragment key={index}>{index > 0 && ' '}{changed ? <mark>{words}</mark> : words}</Fragment>);

const Now = ({ item }: { item: Text }) => <div><h3>In your shop now</h3><b>{item.name}</b><p>{item.about}</p><small>{item.about.length} letters</small></div>;

/** The new text beside the old one. */
function Compare({ item, onWrite, onDone }: { item: Text; onWrite: () => Promise<unknown>; onDone: () => Promise<unknown> }) {
  const [own, setOwn] = useState<Copy | null>(null);
  const { id, name, about, suggestion } = item;
  const next = own ?? suggestion!;
  return (
    <>
      <div className="pr-compare">
        <Now item={item} />
        <Icon name="right" />
        <div className="new"><h3>New text<Badge kind="new">{TONES[suggestion!.tone]}, {LANGUAGES[suggestion!.language]}</Badge></h3>
          {own ? <><Field label="Name"><input value={own.name} maxLength={MOST.name} onChange={(event) => setOwn({ ...own, name: event.target.value })} /></Field><Field label="Text"><textarea rows={4} value={own.about} maxLength={MOST.about} onChange={(event) => setOwn({ ...own, about: event.target.value })} /></Field></>
            : <><b><Marked old={name} text={next.name} /></b><p><Marked old={about} text={next.about} /></p></>}
          <small>{next.about.length} letters{!own && '. New words are marked.'}</small></div>
      </div>
      <div className="buttons">
        <Do className="main" action={async () => { await api(`ops/product-texts/${id}`, 'PUT', { name: next.name, about: next.about }); await onDone(); }} done="The shop shows the new text now."><Icon name="check" />Use it</Do>
        <Do className="plain" action={onWrite}>Try again</Do>
        <button className="plain" onClick={() => setOwn(own ? null : { name: next.name, about: next.about })}>{own ? 'Leave it as the AI wrote it' : 'Change some words'}</button>
      </div>
    </>
  );
}

/** `argument` is the product that is open. */
export function Writer({ argument }: { argument: string }) {
  const { data: texts, error, reload } = useLive<{ samples: boolean; list: Text[] }>('ops/product-texts');
  const mayChange = useMe().can('PUT', '/product-texts');
  const [q, setQ] = useState('');
  const [list, setList] = useState('weak');
  const [tone, setTone] = useState<Tone>('simple');
  const [language, setLanguage] = useState<WriterLanguage>('en');
  const [chosen, setChosen] = useState(new Set<string>());
  const [run, setRun] = useState<{ done: number; all: number; name: string } | null>(null);
  const [writing, setWriting] = useState('');
  const stop = useRef(false);
  const open = useRef<HTMLElement>(null);
  useEffect(() => () => { stop.current = true; }, []);
  if (!texts) return <Loading error={error} />;
  const data = texts.list;
  const waiting = data.filter(({ suggestion }) => suggestion);
  const weak = data.filter(isWeak).sort((a, b) => Number(!!b.suggestion) - Number(!!a.suggestion) || Number(!!b.complaint) - Number(!!a.complaint) || a.page.score! - b.page.score!);
  const shown = (list === 'weak' ? weak : list === 'waiting' ? waiting : data).filter(({ name }) => name.toLowerCase().includes(q.trim().toLowerCase()));
  const item = data.find(({ id }) => id === argument) ?? shown[0] ?? data[0];
  async function write(id: string) {
    setWriting(id);
    try {
      await api(`ops/product-texts/${id}`, 'POST', { tone, language });
      await reload();
    } finally {
      setWriting('');
    }
  }
  const tick = (id: string) => setChosen((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  /** One after the other, so that the AI is not asked for everything at once. */
  async function writeMany() {
    const todo = data.filter(({ id }) => chosen.has(id));
    let written = 0;
    stop.current = false;
    for (const [done, { id, name }] of todo.entries()) {
      if (stop.current) break;
      setRun({ done, all: todo.length, name });
      await write(id).then(() => { written++; setChosen((old) => new Set([...old].filter((one) => one !== id))); }, () => null);
    }
    setRun(null);
    toast(written === todo.length ? `${written} new texts are ready. Read them, then use them.` : `${written} of ${todo.length} texts are ready. The others are still ticked, so you can try again.`, !written);
    if (written) setList('waiting');
  }

  return (
    <>
      <PageTitle title="AI writer" about="Better names and texts for your products. The shop changes only after you press “Use it”." />
      <div className="pr-writer">
        <section className="panel table-panel">
          <div className="tools">
            <Tabs label="Products to show" options={[['weak', 'Needs work', weak.length], ['waiting', 'New texts', waiting.length], ['all', 'All', data.length]]} chosen={list} onChoose={setList} />
            <label className="search"><Icon name="search" /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search products" aria-label="Search products" /></label>
          </div>
          <ul className="pr-list">{shown.map((one) => (
            <li key={one.id} className={one.id === item.id ? 'is-open' : ''}>
              {mayChange && <input type="checkbox" aria-label={`Choose ${one.name}`} checked={chosen.has(one.id)} disabled={!!run} onChange={() => tick(one.id)} />}
              <button aria-current={one.id === item.id || undefined} onClick={() => { go(`products/writer/${one.id}`); open.current?.scrollIntoView({ block: 'nearest' }); }}><Pic id={one.id} /><span><b>{one.name}</b><small>{one.complaint ? `Reviews complain about ${TOPIC[one.complaint]}` : one.page.note}</small></span></button>
              {one.suggestion ? <Badge kind="new">New text</Badge> : one.old && <Badge kind="delivered">Changed</Badge>}
            </li>
          ))}</ul>
          {!shown.length && <p className="empty">{list === 'waiting' ? 'No new texts wait for you.' : list === 'weak' && !q ? 'Every product has a good text.' : 'No product fits.'}</p>}
        </section>
        <div className="pr-desk">
          <section className="panel">
            <div className="pr-wish">
              <div><h3>Tone</h3><Tabs label="Tone" options={Object.entries(TONES)} chosen={tone} onChoose={(value) => setTone(value as Tone)} /></div>
              <div><h3>Language</h3><Tabs label="Language" options={Object.entries(LANGUAGES)} chosen={language} onChoose={(value) => setLanguage(value as WriterLanguage)} /></div>
              {mayChange && chosen.size > 0 && !run && <Do className="main" action={writeMany}><Icon name="spark" />Write {chosen.size} {chosen.size === 1 ? 'text' : 'texts'}</Do>}
            </div>
            {run && <div className="pr-run" role="status"><span className="pr-bar"><i style={{ width: `${((run.done + 0.5) / run.all) * 100}%` }} /></span><span>{run.done + 1} of {run.all}: {run.name}</span><button className="small" onClick={() => { stop.current = true; }}>Stop after this one</button></div>}
          </section>
          <section className="panel" key={item.id}>
            <header ref={open}><div className="cell"><Pic id={item.id} /><div><h2>{item.name}</h2><small>{item.complaint ? `Several reviews complain about ${TOPIC[item.complaint]}.` : item.page.note}</small></div></div><a href={`#/products/${item.id}`}>Open the product</a></header>
            {writing === item.id ? <div className="pr-compare"><Now item={item} /><Icon name="right" /><div className="new pr-writing" role="status"><h3>The AI is writing</h3><i /><i /><i /></div></div>
              : item.suggestion ? <Compare key={item.suggestion.about} item={item} onWrite={() => write(item.id)} onDone={reload} />
                : <><div className="pr-compare is-one"><Now item={item} /></div>{mayChange && <Do className="main" action={() => write(item.id)} done="Here is a new text. Read it before you use it."><Icon name="spark" />Write a better text</Do>}</>}
            {item.old && <div className="pr-old"><div><b>The text before: {item.old.name}</b><p>{item.old.about}</p></div>{mayChange && <Do className="small" action={async () => { await api(`ops/product-texts/${item.id}/undo`, 'POST'); await reload(); }} done="The old text is back.">Bring it back</Do>}</div>}
          </section>
          <Note icon="guide" title="The AI keeps to the facts">It only knows this product’s name, text, kind, colour, material and reviews. We check every answer, and refuse a text with a material, a number or a promise that you did not write yourself.{texts.samples && ' Some reviews are samples now, so check what the text takes from them.'}</Note>
        </div>
      </div>
    </>
  );
}
