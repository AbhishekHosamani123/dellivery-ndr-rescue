/** Campaigns that a person or an AI app prepared. A person reads who gets what, and says yes or no. */

import { useCallback, useState } from 'react';
import { DAY, fill, GROUPS } from '../../src/growth';
import { languageOf, lastDay } from '../../src/messages';
import { afterOffer, WHYS, type Why } from '../../src/offers';
import { api, useLive } from './api';
import { Chips, Empty, Field, Modal, Note, SendButton } from './kit';
import { useMe } from './me';
import { GroupSign, offers, persons, type Data, type Proposal } from './offers';
import { Generate } from './Generate';
import { Preview } from './Preview';
import type { Idea } from './Studio';
import { Avatar, Badge, Do, go, Icon, Loading, PageTitle, rupees, Thumb, when } from './ui';

const FIRST = 5;
const STATE: Record<string, [string, string]> = { approved: ['Approved', 'delivered'], rejected: ['Said no', 'failed'], replaced: ['Changed', 'none'] };

const by = ({ by: name, app }: Proposal) => (app ? `${app} for ${name}` : name);

function SayNo({ one, onClose, reload }: { one: Proposal; onClose: () => void; reload: () => Promise<unknown> }) {
  const [why, setWhy] = useState<Why | ''>('');
  const [note, setNote] = useState('');
  const save = async () => { await api(`ops/campaigns/proposals/${one.id}`, 'POST', { yes: false, why, note }); await reload(); };
  return (
    <Modal title="Why not?" onClose={onClose} footer={<><button className="plain" onClick={onClose}>Cancel</button><fieldset disabled={!why}><Do className="danger" action={save} done="Nobody gets it. The idea stays away for 30 days.">Say no</Do></fieldset></>}>
      <div className="cam-no">
        <p>Your answer helps: the AI does not bring the same idea back for 30 days. After “too much discount” it may come back with a smaller one.</p>
        <Chips label="Reason" options={Object.entries(WHYS)} chosen={why ? [why] : []} onChange={(chosen) => setWhy((chosen.at(-1) ?? '') as Why | '')} />
        <Field label="Note" hint="You can leave it empty."><textarea rows={2} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function Waiting({ one, reload }: { one: Proposal; reload: () => Promise<unknown> }) {
  const { data, error } = useLive<Idea>(`ops/campaigns/proposals/${one.id}`);
  const mayDecide = useMe().can('POST', '/campaigns/proposals');
  const [off, setOff] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [saysNo, setSaysNo] = useState(false);
  const [seen, setSeen] = useState('');
  const close = useCallback(() => setSaysNo(false), []);
  const rows = data?.rows ?? [];
  const list = rows.filter(({ id }) => !off.includes(id));
  const sums = list.map(({ product, percent }) => afterOffer(product, percent));
  const shown = rows.find(({ id }) => id === seen) ?? rows[0];
  const percents = rows.map(({ percent }) => percent);
  const approve = () => api(`ops/campaigns/proposals/${one.id}`, 'POST', { yes: true, people: list.map(({ id }) => id) });
  const showResults = async () => { await reload(); go('campaigns/results'); };
  return (
    <section className="panel cam-idea">
      <header>
        <span className="cam-sign"><GroupSign group={one.group} /></span>
        <div><h2>{offers(Math.min(...percents, one.percent), Math.max(...percents, 0) || one.percent)} for “{GROUPS[one.group].name}”</h2><small className="cam-by">{one.app ? <Icon name="spark" /> : <Avatar name={one.by} />}{by(one)}, {when(one.at)}</small></div>
        {one.app && <Badge kind="new">Made by an AI app</Badge>}
      </header>
      {!data ? <Loading error={error} /> : data.problem ? <Note tone="warn" icon="alert" title="This cannot start now">{data.problem} Say no, or prepare a new one.</Note> : (
        <div className="cam-idea-body">
          <div>
            <p>{GROUPS[one.group].about} {one.fitted ? 'Everyone gets the discount that fits them.' : 'Everyone gets the same discount, or less where it would not be safe.'}</p>
            <dl className="cam-sums"><div><dt>People</dt><dd>{list.length}{list.length > 0 && list.every(({ sample }) => sample) && <small>all made up</small>}</dd></div><div><dt>Discounts, if all buy</dt><dd>{rupees(sums.reduce((sum, { off: less }) => sum + less, 0))}</dd></div><div><dt>You keep, if all buy</dt><dd>{rupees(sums.reduce((sum, { left }) => sum + left, 0))}</dd></div></dl>
            <ul className="rows cam-people">
              {rows.slice(0, all ? undefined : FIRST).map(({ id, name, sample, reason, product, percent }) => (
                <li key={id} className={off.includes(id) ? 'off' : ''}>
                  <input type="checkbox" checked={!off.includes(id)} aria-label={name} onChange={(event) => setOff(event.target.checked ? off.filter((gone) => gone !== id) : [...off, id])} />
                  <Thumb id={product.id} />
                  <span><button className="link" aria-pressed={id === shown?.id} onClick={() => setSeen(id)}>{name}</button><small>{sample && 'Made up. '}{reason}</small></span>
                  <b>{percent}%</b>
                </li>
              ))}
            </ul>
            {rows.length > FIRST && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${persons(rows.length)}`}</button>}
          </div>
          {shown && <Preview key={shown.id} first={one.whatsapp ? 'whatsapp' : one.email ? 'email' : 'shop'} product={shown.product} percent={shown.percent} code={`${GROUPS[one.group].code}-7K2M9Q`}
            {...words(shown.message, one, shown.name, shown.product.name, shown.percent)} />}
        </div>
      )}
      <footer>
        <span>{one.starts && one.starts > Date.now() ? `Starts ${when(one.starts)}, for ${one.days} days.` : `Starts at once, for ${one.days} ${one.days === 1 ? 'day' : 'days'}.`} {['In the shop', one.whatsapp && 'WhatsApp', one.email && 'email'].filter(Boolean).join(', ')}.</span>
        {mayDecide && <><button className="plain" onClick={() => setSaysNo(true)}>Say no</button>
          {!data?.problem && <><a className="plain" href={`#/campaigns/${one.group}/idea-${one.id}`}><Icon name="edit" />Change it</a><SendButton disabled={!list.length} label={data ? `Approve for ${persons(list.length)}` : 'Approve'} done="Approved" action={approve} onDone={showResults} /></>}</>}
      </footer>
      {saysNo && <SayNo one={one} onClose={close} reload={reload} />}
    </section>
  );
}

function words(message: string, { group, days, starts }: Proposal, name: string, product: string, percent: number) {
  const until = lastDay(Math.max(starts ?? 0, Date.now()) + days * DAY, languageOf(message));
  return { until, text: fill(message, { name, product, offer: `${percent}%`, code: `${GROUPS[group].code}-7K2M9Q`, until }) };
}

export function Approvals({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [making, setMaking] = useState(false);
  const mayMake = useMe().can('POST', '/campaigns');
  const close = useCallback(() => setMaking(false), []);
  const waiting = data.proposals.filter(({ state }) => state === 'waiting');
  const decided = data.proposals.filter(({ state }) => state !== 'waiting');
  return (
    <>
      <PageTitle title="To approve" about="Campaigns that your team or an AI app prepared. Nothing is sent before you approve it, here or through your AI app.">{mayMake && <button className="main" onClick={() => setMaking(true)}><Icon name="spark" />Generate campaigns</button>}</PageTitle>
      {making && <Generate data={data} onClose={close} reload={reload} />}
      {waiting.map((one) => <Waiting key={one.id} one={one} reload={reload} />)}
      {!waiting.length && <section className="panel"><Empty icon="check" title="Nothing waits for you"><p>Ask your AI app to prepare an offer, or start with the people who almost bought.</p><div className="buttons"><a className="main" href="#/campaigns">See the opportunities</a><a className="plain" href="#/ai/campaigns"><Icon name="spark" />Let AI do it</a></div></Empty></section>}
      {decided.length > 0 && (
        <section className="panel">
          <header><h2>Decided before</h2></header>
          <ul className="rows">{decided.map((one) => (
            <li key={one.id}><GroupSign group={one.group} /><span><b>Up to {one.percent}% off for “{GROUPS[one.group].name}”</b><small>From {by(one)}. {one.decidedBy ? `${one.decidedBy} decided, ${when(one.decidedAt ?? one.at)}.` : when(one.at)}{one.why && ` ${WHYS[one.why]}.`}{one.note && ` “${one.note}”`}</small></span><Badge kind={STATE[one.state][1]}>{STATE[one.state][0]}</Badge></li>
          ))}</ul>
        </section>
      )}
    </>
  );
}
