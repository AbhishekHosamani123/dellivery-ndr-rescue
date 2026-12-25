/** Offers for groups of customers, and coupon codes. Nothing goes out before the merchant has read it. */

import { useCallback, useState } from 'react';
import { productById } from '../../src/catalogue';
import { fill, GROUPS, type Group } from '../../src/growth';
import { api, useLive } from './api';
import { DataTable } from './DataTable';
import { useMe } from './me';
import { Badge, Do, Drawer, go, Icon, Loading, PageTitle, rupees, Thumb, toast, when } from './ui';

interface Suggestion { group: Group; name: string; about: string; message: string; people: number; ready: number; real: number; whatsapp: number; waiting: number; percent: number; most: number; example: { name: string; product: string } | null }
interface Campaign { id: number; group: Group; status: string; percent: number; code: string; message: string; whatsapp: boolean; starts: number; ends: number; people: number; samples: number; seen: number; messages: Record<string, number>; read: number; orders: number; sales: number; discounts: number }
interface Proposal { id: number; group: Group; percent: number; message: string; whatsapp: boolean; days: number; starts?: number; by: string; app: string | null; at: number; state: string; decidedBy: string | null }
interface Data { suggestions: Suggestion[]; campaigns: Campaign[]; proposals: Proposal[]; whatsapp: boolean }
interface Coupon { code: string; percent: number; ends: number; active: boolean; campaign: number | null; uses: number }

const STATE: Record<string, [string, string]> = { planned: ['Planned', 'needs_ops'], running: ['Running', 'delivered'], ended: ['Ended', 'none'], stopped: ['Stopped', 'none'] };

function Editor({ offer, whatsapp, onClose, onDone }: { offer: Suggestion; whatsapp: boolean; onClose: () => void; onDone: (page: string) => Promise<unknown> }) {
  const [percent, setPercent] = useState(offer.percent);
  const [message, setMessage] = useState(offer.message);
  const [days, setDays] = useState(3);
  const [send, setSend] = useState(whatsapp && offer.whatsapp > 0);
  const [later, setLater] = useState('');
  const product = productById(offer.example?.product ?? '');
  const until = new Date((later ? +new Date(later) : Date.now()) + days * 86_400_000).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  const save = async (propose: boolean) => {
    await api('ops/campaigns', 'POST', { group: offer.group, percent, message, days, whatsapp: send, starts: later ? +new Date(later) : undefined, propose });
    await onDone(propose ? 'approve' : 'results');
  };
  return (
    <Drawer title={`Offer for “${offer.name}”`} onClose={onClose}>
      <div className="order editor">
        <p className="muted">{offer.about} {offer.ready} {offer.ready === 1 ? 'person' : 'people'} can get it now{offer.ready > offer.real && `, ${offer.ready - offer.real} of them made-up samples`}. Everyone gets one offer a week at most.</p>
        <label><span>Discount: <b>{percent}%</b></span><input type="range" min="1" max={offer.most} value={percent} onChange={(event) => setPercent(Number(event.target.value))} /><small>Up to {offer.most}%. More would leave you less than 15% on one of the products.</small></label>
        <label>Message<textarea rows={4} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} /><small>We fill in {'{name}, {product}, {offer}, {code} and {until}'} for each person.</small></label>
        <Do className="small" action={async () => setMessage((await api<{ message: string }>('ops/campaigns/write', 'POST', { group: offer.group })).message)} done="Please read the new message.">Write it with AI</Do>
        {product && <div className="preview"><Thumb id={product.id} /><p>{fill(message, { name: offer.example!.name, product: product.name, offer: `${percent}%`, code: 'CODE-1234', until })}</p></div>}
        <label>The code works for<select value={days} onChange={(event) => setDays(Number(event.target.value))}>{[1, 3, 7, 14].map((one) => <option key={one} value={one}>{one} {one === 1 ? 'day' : 'days'}</option>)}</select></label>
        <label>Start<input type="datetime-local" value={later} onChange={(event) => setLater(event.target.value)} /><small>Leave it empty to start now.</small></label>
        <fieldset><legend>Where they see it</legend>
          <label><input type="checkbox" checked disabled />In the shop, on their next visit</label>
          <label><input type="checkbox" checked={send} disabled={!whatsapp} onChange={(event) => setSend(event.target.checked)} />WhatsApp ({offer.whatsapp} {offer.whatsapp === 1 ? 'person' : 'people'} asked for messages)</label>
        </fieldset>
        {!whatsapp && <p className="muted"><a href="#/whatsapp">Connect WhatsApp</a> to send messages too.</p>}
        <Do className="main" action={async () => { await save(false); toast(later ? 'The campaign is planned.' : 'The campaign is running.'); }}>{later ? 'Approve and plan it' : 'Approve and start'}</Do>
        <Do className="plain" action={async () => { await save(true); toast('Saved. Nobody gets it before it is approved.'); }}>Save it for approval</Do>
      </div>
    </Drawer>
  );
}

function Results({ one, reload }: { one: Campaign; reload: () => Promise<unknown> }) {
  const mayChange = useMe().can('POST', '/campaigns');
  const [name, kind] = STATE[one.status];
  const { sent = 0, queued = 0, sending = 0, failed = 0, skipped = 0 } = one.messages;
  return (
    <section className="panel campaign">
      <header><div><h2>{GROUPS[one.group].name}, {one.percent}% off</h2><small>Code {one.code} · {when(one.starts)} to {when(one.ends)}</small></div><Badge kind={kind}>{name}</Badge></header>
      <p>{one.message}</p>
      <dl>
        <div><dt>People</dt><dd>{one.people}</dd></div>
        <div><dt>Saw it in the shop</dt><dd>{one.seen}</dd></div>
        {one.whatsapp && <div><dt>WhatsApp sent</dt><dd>{sent}</dd></div>}
        {one.whatsapp && <div><dt>WhatsApp read</dt><dd>{one.read}</dd></div>}
        <div><dt>Orders with the code</dt><dd>{one.orders}</dd></div>
        <div><dt>Sales</dt><dd>{rupees(one.sales)}</dd></div>
      </dl>
      {one.samples > 0 && <small>{one.samples} are made-up sample customers. They can never see an offer, so they do not count as results.</small>}
      {one.whatsapp && queued + sending + failed + skipped > 0 && <small>WhatsApp: {queued + sending} waiting, {failed} failed, {skipped} not sent because they opted out, bought already, or you stopped it.</small>}
      {mayChange && ['running', 'planned'].includes(one.status) && <Do className="small" action={async () => { await api(`ops/campaigns/${one.id}/stop`, 'POST'); await reload(); }} done="Stopped. The code no longer works.">Stop</Do>}
    </section>
  );
}

const DECIDED: Record<string, string> = { approved: 'Approved', rejected: 'Rejected', replaced: 'Replaced by a newer one' };

function Approvals({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const mayChange = useMe().can('POST', '/campaigns');
  const waiting = data.proposals.filter(({ state }) => state === 'waiting');
  const decided = data.proposals.filter(({ state }) => state !== 'waiting');
  const decide = async (id: number, yes: boolean) => { await api(`ops/campaigns/proposals/${id}`, 'POST', { yes }); await reload(); };
  return (
    <>
      <div className="cards">
        {waiting.map((one) => {
          const group = data.suggestions.find((other) => other.group === one.group)!;
          const product = productById(group.example?.product ?? '');
          return (
            <section className="panel approval" key={one.id}>
              <header><div><h2>{one.percent}% off for “{group.name}”</h2><small>{one.app ? <><Icon name="spark" />{one.app} for {one.by}</> : `Proposed by ${one.by}`} · {when(one.at)}</small></div><Badge kind="needs_ops">Waiting</Badge></header>
              <div className="preview">{product && <Thumb id={product.id} />}<p>{product ? fill(one.message, { name: group.example!.name, product: product.name, offer: `${one.percent}%`, code: 'CODE-1234', until: `${one.days} ${one.days === 1 ? 'day' : 'days'} from now` }) : one.message}</p></div>
              <dl><div><dt>Can get it now</dt><dd>{group.ready}</dd></div><div><dt>Made-up samples</dt><dd>{group.ready - group.real}</dd></div><div><dt>Code works for</dt><dd>{one.days} {one.days === 1 ? 'day' : 'days'}</dd></div><div><dt>WhatsApp</dt><dd>{one.whatsapp ? group.whatsapp : 'No'}</dd></div></dl>
              {mayChange && <div className="buttons"><Do className="main" action={() => decide(one.id, true)} done="Approved. The campaign is running.">{one.starts && one.starts > Date.now() ? 'Approve and plan it' : 'Approve and start'}</Do><Do className="plain" action={() => decide(one.id, false)} done="Rejected. Nobody gets it.">Reject</Do></div>}
            </section>
          );
        })}
        {!waiting.length && <div className="nothing"><Icon name="check" /><b>Nothing waits for you</b><p>Campaigns that your team or an AI app prepares come here first. <a href="#/ai/win-back">Let your AI app write one</a>.</p></div>}
      </div>
      {decided.length > 0 && <section className="panel"><header><h2>Decided</h2></header><ul className="rows">{decided.map((one) => <li key={one.id}><Icon name="megaphone" /><span>{one.percent}% off for “{GROUPS[one.group].name}”<small>By {one.by}{one.app && ` with ${one.app}`} · {when(one.at)}</small></span><Badge kind={one.state === 'approved' ? 'delivered' : 'none'}>{DECIDED[one.state]}{one.decidedBy && ` by ${one.decidedBy}`}</Badge></li>)}</ul></section>}
    </>
  );
}

function Coupons() {
  const { data, error, reload } = useLive<Coupon[]>('ops/coupons');
  const [code, setCode] = useState('');
  const [percent, setPercent] = useState('10');
  const [days, setDays] = useState('30');
  const mayChange = useMe().can('POST', '/coupons');
  if (!data) return <Loading error={error} />;
  return (
    <>
      {mayChange && <section className="panel new-coupon">
        <label>Code<input value={code} maxLength={20} placeholder="FESTIVE10" onChange={(event) => setCode(event.target.value.toUpperCase())} /></label>
        <label>Discount in %<input inputMode="numeric" value={percent} onChange={(event) => setPercent(event.target.value)} /></label>
        <label>Works for (days)<input inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value)} /></label>
        <Do className="main" action={async () => { await api('ops/coupons', 'POST', { code, percent: Number(percent), days: Number(days) }); setCode(''); await reload(); }} done="The code works now.">Add coupon</Do>
        <small>Each shopper can use a code once. It skips products on which you would earn too little.</small>
      </section>}
      <DataTable name="coupons" rows={data} id={(one) => one.code} empty="No coupons yet." columns={[
        { key: 'code', label: 'Code', value: (one) => one.code, cell: (one) => <><b>{one.code}</b><small>{one.campaign ? 'From a campaign' : 'Made by you'}</small></> },
        { key: 'percent', label: 'Discount', right: true, value: (one) => one.percent, cell: (one) => `${one.percent}%` },
        { key: 'uses', label: 'Used', right: true, value: (one) => one.uses, cell: (one) => one.uses },
        { key: 'ends', label: 'Ends', value: (one) => one.ends, cell: (one) => when(one.ends) },
        { key: 'state', label: 'Status', value: (one) => Number(one.active), cell: (one) => (one.active ? (one.campaign || !mayChange ? <Badge kind="delivered">Works</Badge> : <Do className="small" action={async () => { await api(`ops/coupons/${one.code}/end`, 'POST'); await reload(); }} done="The code no longer works.">End it</Do>) : <Badge kind="none">Over</Badge>) },
      ]} />
    </>
  );
}

const TITLES: Record<string, [string, string]> = {
  '': ['Suggested campaigns', 'Win back shoppers with an offer that still makes a profit. You approve every one.'],
  approve: ['Campaigns to approve', 'Prepared by your team or an AI app. Nobody gets an offer before you say yes.'],
  results: ['Campaign results', 'Who saw each offer, and what it sold.'],
  coupons: ['Coupons', 'Codes that every shopper can use once.'],
};

export function Campaigns({ tab, argument }: { tab: string; argument: string }) {
  const { data, error, reload } = useLive<Data>('ops/campaigns');
  const mayChange = useMe().can('POST', '/campaigns');
  const close = useCallback(() => go('campaigns'), []);
  if (!data) return <Loading error={error} />;
  const chosen = data.suggestions.find(({ group }) => group === argument);
  return (
    <>
      <PageTitle title={TITLES[tab][0]} about={TITLES[tab][1]}><a className="plain" href="#/ai/campaigns"><Icon name="spark" />Let AI do it</a></PageTitle>
      {tab === 'coupons' ? <Coupons /> : tab === 'approve' ? <Approvals data={data} reload={reload} /> : tab === 'results' ? (
        <div className="cards">{data.campaigns.map((one) => <Results key={one.id} one={one} reload={reload} />)}{!data.campaigns.length && <div className="nothing"><Icon name="megaphone" /><b>No campaign yet</b><p>Start with a <a href="#/campaigns">suggested one</a>.</p></div>}</div>
      ) : (
        <div className="cards">
          {data.suggestions.map((one) => (
            <section className="panel suggestion" key={one.group}>
              <header><h2>{one.name}</h2><a href={`#/customers/${one.group}`}>{one.people} {one.people === 1 ? 'person' : 'people'}</a></header>
              <p>{one.about}</p>
              {one.waiting > 0 && <p><b>{rupees(one.waiting)}</b> is waiting in their carts.</p>}
              {one.ready ? mayChange && <button className="main" disabled={one.most < 1} onClick={() => go(`campaigns/${one.group}`)}>Offer {one.percent}%</button> : <small>{one.people ? 'Everyone here has had an offer this week.' : 'Nobody is in this group now.'}</small>}
            </section>
          ))}
        </div>
      )}
      {mayChange && chosen && chosen.ready > 0 && <Editor key={chosen.group} offer={chosen} whatsapp={data.whatsapp} onClose={close} onDone={async (next) => { await reload(); go(`campaigns/${next}`); }} />}
    </>
  );
}
