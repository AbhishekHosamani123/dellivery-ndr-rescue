/** Preparing one campaign: who gets an offer and why, how much off, what it says, and where they see it. Nothing is sent before someone approves it. */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DAY, fill, GROUPS, messageProblem, type Group } from '../../src/growth';
import { languageOf, LANGUAGES, lastDay, standardText } from '../../src/messages';
import { afterOffer, ENOUGH, type PersonOffer } from '../../src/offers';
import type { Language } from '../../src/understand';
import { api, useLive } from './api';
import { DataTable, Pages, type Column } from './DataTable';
import { Bars, Dial, Empty, Note, Switch, SendButton } from './kit';
import { useMe } from './me';
import { count, Interest, Person, persons, Reach, Story, type Audience, type Chosen, type Data, type Happened, type Proposal } from './offers';
import { Preview, type Offer } from './Preview';
import { Badge, Do, Drawer, go, Icon, Loading, PageTitle, rupees, Tabs, Thumb, toast, type IconName } from './ui';

type Own = Record<string, { percent?: number; message?: string }>;
/** A waiting campaign, with the people it is for. */
export interface Idea extends Proposal { own: Own; rows: Chosen[]; problem: string | null }

const HOLES = [['{name}', 'Name'], ['{product}', 'Product'], ['{offer}', 'Discount'], ['{code}', 'Code'], ['{until}', 'Last day']];
const PAGE = 8;
const TOP = 50;

/** The time as an input wants it. */
const localTime = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** A discount slider. Up to `all` it is safe for everyone, and it stops at `most`. */
function Percent({ value, all, most, label, onChange }: { value: number; all: number; most: number; label: string; onChange: (percent: number) => void }) {
  const at = (percent: number) => (percent - 1) / (TOP - 1);
  return (
    <div className="cam-percent" style={{ '--all': at(all), '--most': at(most) } as CSSProperties}>
      <output>{value}%</output>
      <div><input type="range" min={1} max={TOP} value={value} aria-label={label} onChange={(event) => onChange(Math.min(most, Number(event.target.value)))} /><small>Safe up to {most}%</small></div>
    </div>
  );
}

/** The text with its holes, which we fill in for each person. */
function Words({ value, onChange, onWrite, children }: { value: string; onChange: (text: string) => void; onWrite: () => Promise<{ message: string; byAi: boolean }>; children?: ReactNode }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState('');
  const problem = messageProblem(value);
  const add = (hole: string) => {
    const { selectionStart: from, selectionEnd: to } = box.current!;
    onChange(value.slice(0, from) + hole + value.slice(to));
    requestAnimationFrame(() => { box.current!.focus(); box.current!.setSelectionRange(from + hole.length, from + hole.length); });
  };
  const write = async () => {
    const { message, byAi } = await onWrite();
    onChange(message);
    setNote(byAi ? 'Written by AI. Please read it before you go on.' : 'The AI had no safe text this time, so this is our standard text.');
  };
  return (
    <div className="cam-words">
      <textarea ref={box} rows={4} maxLength={500} value={value} aria-label="Message" aria-invalid={!!problem} onChange={(event) => { onChange(event.target.value); setNote(''); }} />
      <div className="cam-holes"><small>Fill in</small>{HOLES.map(([hole, name]) => <button key={hole} type="button" onClick={() => add(hole)}>{name}</button>)}<small>{value.length} of 500 letters</small></div>
      {problem ? <p className="problem" role="alert">{problem}</p> : note && <p className="muted" role="status">{note}</p>}
      <div className="buttons"><Do className="small strong" action={write}><Icon name="spark" />Write it with AI</Do>{children}</div>
    </div>
  );
}

function LeftOut({ out }: { out: Audience['out'] }) {
  const [open, setOpen] = useState('');
  const shown = out.find(({ why }) => why === open);
  if (!out.length) return null;
  return (
    <section className="panel cam-out">
      <header><h2>Who gets nothing, and why</h2></header>
      <div className="chips">{out.map(({ why, name, people }) => <button key={why} aria-expanded={why === open} aria-pressed={why === open} onClick={() => setOpen(why === open ? '' : why)}>{name} <b>{people.length}</b></button>)}</div>
      {shown && <div className="cam-names" key={open}><p>{shown.about}</p><p>{shown.people.slice(0, 40).map(({ id, name }) => <a key={id} href={`#/customers/${id}`}>{name}</a>)}{shown.people.length > 40 && <small>and {shown.people.length - 40} more</small>}</p></div>}
    </section>
  );
}

function Channel({ icon, name, about, connect, on, onChange }: { icon: IconName; name: string; about: string; connect?: string; on?: boolean; onChange?: (on: boolean) => void }) {
  const { can } = useMe();
  return (
    <li><Icon name={icon} /><span><b>{name}</b><small>{about}</small></span>
      {connect ? !can('GET', `/${connect}`) ? <Badge kind="none">Not connected</Badge> : <a className="small" href={`#/${connect}`}>Connect</a> : onChange ? <Switch on={!!on} onChange={onChange} label={name} /> : <Badge kind="delivered">Always on</Badge>}
    </li>
  );
}

function OnePerson({ one, offer, own, changed, write, onOwn, onClose }: { one: PersonOffer; offer: Offer; own: string; changed: Own[string] | undefined; write: () => Promise<{ message: string; byAi: boolean }>; onOwn: (change: Own[string]) => void; onClose: () => void }) {
  const { data } = useLive<{ timeline: Happened[] }>(`ops/customers/${one.id}`);
  const [editing, setEditing] = useState(!!changed?.message);
  const { off, pays, left } = afterOffer(offer.product, offer.percent);
  return (
    <Drawer title={one.name} onClose={onClose}>
      <div className="order cam-one">
        <p className="who"><span>{one.city}{one.sample && ', a made-up sample'}</span><a className="link" href={`#/customers/${one.id}`}>Open the customer page</a></p>
        <section><h3>Why this person</h3><p>{one.reason}</p>
          <div className="cam-why"><Dial value={one.intent.score} label="Interest" size={92} /><ul>{one.intent.why.map(({ points, text }) => <li key={text}><b>+{points}</b>{text}</li>)}</ul></div>
        </section>
        <section><h3>Their discount</h3>
          <Percent value={offer.percent} all={one.safe} most={one.safe} label="Discount for this person" onChange={(percent) => onOwn({ ...changed, percent })} />
          <p className="muted">{changed?.percent ? 'You chose this discount.' : one.how.join(' ')}</p>
          <dl className="sums"><dt>{offer.product.name}</dt><dd>{rupees(offer.product.price)}</dd><dt>Discount</dt><dd>−{rupees(off)}</dd><dt>They pay</dt><dd><b>{rupees(pays)}</b></dd><dt>It costs you</dt><dd>{rupees(offer.product.cost)}</dd><dt>You keep</dt><dd><b>{rupees(left)}</b></dd></dl>
        </section>
        <section><h3>Their message</h3>
          <Preview {...offer} />
          {editing ? <Words value={own} onChange={(message) => onOwn({ ...changed, message })} onWrite={write} /> : <button className="small" onClick={() => setEditing(true)}><Icon name="edit" />Change it for this person</button>}
          {changed && <button className="link" onClick={() => { onOwn({}); setEditing(false); }}>Use the offer of the group again</button>}
        </section>
        <section><h3>What they did</h3>{data ? <Story items={data.timeline.slice(0, 8)} /> : <Loading />}</section>
      </div>
    </Drawer>
  );
}

function Desk({ audience, only, idea, data, reload }: { audience: Audience; only?: string; idea?: Idea; data: Data; reload: () => Promise<unknown> }) {
  const { group, rows } = audience;
  const mayStart = useMe().can('POST', '/campaigns');
  const [chosen, setChosen] = useState<Set<string> | null>(() => (only ? new Set([only]) : idea ? new Set(idea.rows.map(({ id }) => id)) : null));
  const [same, setSame] = useState(idea && !idea.fitted ? idea.percent : 0);
  const [own, setOwn] = useState<Own>(idea?.own ?? {});
  const [language, setLanguage] = useState<Language>(idea ? languageOf(idea.message) : 'en');
  const [texts, setTexts] = useState<Partial<Record<Language, string>>>(idea ? { [languageOf(idea.message)]: idea.message } : {});
  const [whatsapp, setWhatsapp] = useState(idea?.whatsapp ?? true);
  const [email, setEmail] = useState(idea?.email ?? true);
  const [days, setDays] = useState(idea?.days ?? 3);
  const [later, setLater] = useState('');
  const [sort, setSort] = useState<{ key: string; up: boolean } | null>(null);
  const [page, setPage] = useState(1);
  const [seen, setSeen] = useState(0);
  const [open, setOpen] = useState('');
  const close = useCallback(() => setOpen(''), []);

  const ticked = chosen ?? new Set(rows.map(({ id }) => id));
  const list = rows.filter(({ id }) => ticked.has(id));
  const real = list.filter(({ sample }) => !sample);
  const reached = (channel: 'whatsapp' | 'email') => real.filter(({ channels }) => channels.includes(channel)).length;
  const message = texts[language] ?? standardText(group, language);
  const percentOf = (one: PersonOffer) => Math.min(own[one.id]?.percent ?? (same || one.percent), one.safe);
  const starts = later ? +new Date(later) : undefined;
  const offerOf = (one: PersonOffer): Offer => {
    const words = own[one.id]?.message ?? message;
    const [code, until] = [`${GROUPS[group].code}-7K2M9Q`, lastDay((starts ?? Date.now()) + days * DAY, languageOf(words))];
    return { text: fill(words, { name: one.name, product: one.product!.name, offer: `${percentOf(one)}%`, code, until }), percent: percentOf(one), code, until, product: one.product! };
  };
  const sums = list.map((one) => afterOffer(one.product!, percentOf(one)));
  const total = (what: 'off' | 'left') => sums.reduce((sum, one) => sum + one[what], 0);
  const safe = rows.map((one) => one.safe);
  const write = (person?: string) => api<{ message: string; byAi: boolean }>('ops/campaigns/write', 'POST', { group, language, person });
  const send = async (propose: boolean) => {
    await api('ops/campaigns', 'POST', { group, percent: same || undefined, message, whatsapp: whatsapp && data.whatsapp, email: email && data.email, starts, days, people: list.map(({ id }) => id), own, propose, idea: idea?.id });
    if (propose) await showNext('It waits for approval now.', 'campaigns/approve');
  };
  const showNext = async (text: string, page: string) => { await reload(); toast(text); go(page); };

  const columns: Column<PersonOffer>[] = [
    { key: 'name', label: 'Person', value: ({ name }) => name, cell: (one) => <Person {...one} /> },
    { key: 'reason', label: 'Why', cell: ({ reason }) => <p className="cam-reason">{reason}</p> },
    { key: 'product', label: 'Product', value: ({ product }) => product!.name, cell: ({ product }) => <span className="cell"><Thumb id={product!.id} /><span>{product!.name}</span></span> },
    { key: 'price', label: 'Price', right: true, value: ({ product }) => product!.price, cell: ({ product }) => <>{rupees(product!.price)}<small className="cam-cost">costs {rupees(product!.cost)}</small></> },
    { key: 'percent', label: 'Discount', right: true, value: percentOf, cell: (one) => <><b>{percentOf(one)}%</b><small>{own[one.id]?.percent ? 'your choice' : `−${rupees(afterOffer(one.product!, percentOf(one)).off)}`}</small></> },
    { key: 'left', label: 'You keep', right: true, value: (one) => afterOffer(one.product!, percentOf(one)).left, cell: (one) => <b>{rupees(afterOffer(one.product!, percentOf(one)).left)}</b> },
    { key: 'channels', label: 'Reached in', cell: ({ channels }) => <Reach channels={channels} /> },
    { key: 'intent', label: 'Interest', value: ({ intent }) => intent.score, cell: ({ intent }) => <Interest score={intent.score} /> },
  ];
  const by = columns.find(({ key }) => key === sort?.key)?.value;
  const sorted = [...rows].sort((a, b) => {
    if (!by) return Number(b.id === only) - Number(a.id === only);
    const [x, y] = [by(a), by(b)];
    return (x < y ? -1 : x > y ? 1 : 0) * (sort!.up ? 1 : -1);
  });
  const at = Math.min(page, Math.ceil(rows.length / PAGE) || 1);
  const spread = [...new Set(list.map(percentOf))].sort((a, b) => a - b);
  const shown = list[seen % list.length];
  const opened = rows.find(({ id }) => id === open);
  if (!rows.length) return <><section className="panel"><Empty icon="people" title="Nobody can get an offer now"><p>Everyone here got one already, or cannot be reached. The list fills again by itself.</p></Empty></section><LeftOut out={audience.out} /></>;
  return (
    <div className="cam-desk">
      {only && !rows.some(({ id }) => id === only) && <Note tone="warn" icon="alert">This person cannot get an offer from this group now. Choose others below.</Note>}
      {data.rules.stopped && <Note tone="warn" icon="alert" title="All offers are stopped">You can prepare one now. It can start after you <a href="#/campaigns">allow offers again</a>.</Note>}
      <DataTable
        name="audience" rows={sorted.slice((at - 1) * PAGE, at * PAGE)} columns={columns} id={({ id }) => id} onOpen={({ id }) => setOpen(id)} empty=""
        chosen={ticked} onChosen={setChosen} sort={{ key: '', up: false, ...sort, keys: columns.filter(({ value }) => value).map(({ key }) => key), onSort: (key, up) => { setSort({ key, up }); setPage(1); } }}
        tools={<><h2 className="cam-step">Who gets it</h2><span className="muted">{list.length} of {persons(rows.length)} chosen</span><button className="link" onClick={() => setChosen(list.length === rows.length ? new Set() : null)}>{list.length === rows.length ? 'Choose nobody' : 'Choose everyone'}</button></>}
        footer={rows.length > PAGE && <Pages page={at} total={rows.length} size={PAGE} name="people" onPage={setPage} />}
      />
      <LeftOut out={audience.out} />
      <div className="cam-cols">
        <div>
          <section className="panel">
            <header><h2 className="cam-step">How much off</h2><Tabs label="Discount" chosen={same ? 'same' : 'fit'} onChoose={(way) => setSame(way === 'same' ? Math.min(GROUPS[group].offer, ...safe) : 0)} options={[['fit', 'Fits each person'], ['same', 'The same for all']]} /></header>
            {same ? (
              <><Percent value={same} all={Math.min(...safe)} most={Math.max(...safe)} label="Discount for all" onChange={setSame} />
                <p className="muted">{same > Math.min(...safe) ? `${count(list.filter((one) => one.safe < same).length, 'person gets', 'people get')} less, because their product allows only a smaller discount.` : 'This is safe for every product on the list.'}</p></>
            ) : (
              <><Bars rows={spread.map((percent) => ({ id: String(percent), label: `${percent}% off`, value: list.filter((one) => percentOf(one) === percent).length }))} format={persons} />
                <p className="muted">People who reached checkout get more than people who only looked, and people who came back get a little more. At least 15% of every price stays with you.</p></>
            )}
          </section>
          <section className="panel">
            <header><h2 className="cam-step">What it says</h2><Tabs label="Language" chosen={language} onChoose={(id) => setLanguage(id as Language)} options={Object.entries(LANGUAGES)} /></header>
            <Words key={language} value={message} onChange={(text) => setTexts({ ...texts, [language]: text })} onWrite={() => write()}>
              {message !== standardText(group, language) && <button className="small" onClick={() => setTexts({ ...texts, [language]: undefined })}>Our standard text</button>}
            </Words>
          </section>
          <section className="panel">
            <header><h2 className="cam-step">Where and when</h2></header>
            <ul className="rows cam-channels">
              <Channel icon="shop" name="In the shop" about="Everyone sees it on their next visit." />
              <Channel icon="chat" name="WhatsApp" about={data.whatsapp ? `${reached('whatsapp')} of ${count(real.length, 'real person', 'real people')} wrote to the shop first. Only they get a message.` : 'Link your number, and people who wrote to you first get it there too.'} connect={data.whatsapp ? undefined : 'whatsapp'} on={whatsapp} onChange={setWhatsapp} />
              <Channel icon="mail" name="Email" about={data.email ? `${reached('email')} of ${count(real.length, 'real person', 'real people')} asked for offers and confirmed their address.` : 'Add your email address, and people who asked for offers get it there too.'} connect={data.email ? undefined : 'email'} on={email} onChange={setEmail} />
            </ul>
            {data.whatsapp && data.email && whatsapp && email && <p className="muted">Who has both gets WhatsApp first. The email follows a day later, only if they did not open the offer.</p>}
            <div className="cam-when">
              <div><h3>Start</h3><Tabs label="Start" chosen={later ? 'later' : 'now'} onChoose={(when) => setLater(when === 'now' ? '' : localTime(Date.now() + DAY))} options={[['now', 'Now'], ['later', 'Later']]} />{later && <input type="datetime-local" aria-label="Start time" value={later} min={localTime(Date.now())} max={localTime(Date.now() + 29 * DAY)} onChange={(event) => event.target.value && setLater(event.target.value)} />}</div>
              <div><h3>The code works for</h3><Tabs label="The code works for" chosen={String(days)} onChoose={(id) => setDays(Number(id))} options={[['1', '1 day'], ['3', '3 days'], ['7', '7 days'], ['14', '14 days']]} /></div>
            </div>
          </section>
        </div>
        <section className="panel cam-look">
          <header><div><h2>What {!shown ? 'nobody' : shown.name.startsWith('Shopper ') ? shown.name : shown.name.split(' ')[0]} sees</h2><small>Everyone gets a code of their own.</small></div>
            <div className="buttons"><button className="round" aria-label="Person before" onClick={() => setSeen((seen + list.length - 1) % list.length)} disabled={list.length < 2}><Icon name="back" /></button><button className="round" aria-label="Next person" onClick={() => setSeen((seen + 1) % list.length)} disabled={list.length < 2}><Icon name="right" /></button></div></header>
          {shown ? <Preview {...offerOf(shown)} /> : <p className="empty">Choose at least one person.</p>}
        </section>
      </div>
      <div className="cam-bar">
        <dl>
          <div><dt>People</dt><dd>{list.length}{list.length > real.length && <small>{real.length ? `${list.length - real.length} made up` : 'all made up'}</small>}</dd></div>
          <div><dt>Discounts, if all buy</dt><dd>{rupees(total('off'))}</dd></div>
          <div><dt>You keep, if all buy</dt><dd>{rupees(total('left'))}</dd></div>
        </dl>
        {data.rules.control && real.length >= ENOUGH && <p className="muted">{persons(Math.round(real.length / 10))} of them get no offer, so that you can compare.</p>}
        {mayStart && <fieldset className="buttons" disabled={!list.length || !!messageProblem(message)}>
          <Do className="plain" action={() => send(true)}>Send for approval</Do>
          <SendButton action={() => send(false)} label={later ? 'Approve and plan it' : 'Approve and start'} done="Approved" onDone={() => showNext(later ? 'The campaign is planned.' : 'The campaign has started.', 'campaigns/results')} />
        </fieldset>}
      </div>
      {opened && <OnePerson key={open} one={opened} offer={offerOf(opened)} own={own[open]?.message ?? message} changed={own[open]?.percent || own[open]?.message ? own[open] : undefined} write={() => write(open)} onOwn={(change) => setOwn({ ...own, [open]: change })} onClose={close} />}
    </div>
  );
}

/** `rest` is a person of the group, or idea- and the number of a waiting campaign. */
export function Studio({ group, rest, data, reload }: { group: Group; rest?: string; data: Data; reload: () => Promise<unknown> }) {
  const number = rest?.match(/^idea-(\d+)$/)?.[1];
  const { data: audience, error } = useLive<Audience>(`ops/campaigns/people/${group}`);
  const { data: idea, error: lost } = useLive<Idea>(number ? `ops/campaigns/proposals/${number}` : null);
  useEffect(() => scrollTo(0, 0), [group]);
  return (
    <>
      <a className="go-back" href={number ? '#/campaigns/approve' : '#/campaigns'}><Icon name="back" />{number ? 'To approve' : 'Opportunities'}</a>
      <PageTitle title={GROUPS[group].name} about={`${GROUPS[group].about} Nothing is sent before you approve it.`} />
      {audience?.group !== group || (number && !idea) ? <Loading error={error || lost} /> : <Desk key={`${group}/${rest}`} audience={audience} only={number ? undefined : rest} idea={idea} data={data} reload={reload} />}
    </>
  );
}
