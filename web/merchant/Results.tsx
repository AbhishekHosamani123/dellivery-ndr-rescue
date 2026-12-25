/** What each campaign brought, told honestly: against a group that got no offer, and "too early to say" when it is. */

import { useCallback, useState } from 'react';
import { productById } from '../../src/catalogue';
import { GROUPS } from '../../src/growth';
import { api, useLive } from './api';
import { Bars, Empty, Note } from './kit';
import { useMe } from './me';
import { count, day, GroupSign, offers, persons, type Campaign, type Data } from './offers';
import { Badge, Do, Drawer, Icon, Loading, PageTitle, rupees, Thumb } from './ui';

interface One { id: string; name: string; sample: boolean; held: boolean; product: string; percent: number; text: string; opened: boolean; reached: boolean; ordered: boolean; messages: { channel: string; status: string; seen: string | null }[] }

const STATE: Record<string, [string, string]> = { planned: ['Planned', 'needs_ops'], running: ['Running', 'delivered'], ended: ['Ended', 'none'], stopped: ['Stopped', 'none'] };

/** From everyone who got the offer to those who ordered. The band gets thinner where people were lost. */
function Path({ steps }: { steps: [string, number][] }) {
  const half = (value = 0) => 1.500 + (value / Math.max(1, steps[0][1])) * 18;
  return (
    <div className="cam-funnel">
      <ol>{steps.map(([name, value]) => <li key={name}><b>{value.toLocaleString('en-IN')}</b><span>{name}</span><small>{steps[0][1] ? `${Math.round((value / steps[0][1]) * 100)}%` : ''}</small></li>)}</ol>
      <svg viewBox={`0 0 ${steps.length * 100} 40`} preserveAspectRatio="none" aria-hidden="true">
        {steps.map(([name, value], index) => {
          const [from, to, x] = [half(value), half(steps[index + 1]?.[1] ?? value), index * 100];
          return <path key={name} style={{ animationDelay: `${index * 90}ms` }} opacity={0.32 + index * 0.22} d={`M${x} ${20 - from}H${x + 58}C${x + 80} ${20 - from} ${x + 80} ${20 - to} ${x + 100} ${20 - to}V${20 + to}C${x + 80} ${20 + to} ${x + 80} ${20 + from} ${x + 58} ${20 + from}H${x}Z`} />;
        })}
      </svg>
    </div>
  );
}

const state = ({ held, sample, ordered, opened, reached, messages }: One): [string, string] =>
  sample ? ['Made up, gets nothing', 'none'] : held ? [ordered ? 'No offer, ordered anyway' : 'No offer, to compare', 'none'] : ordered ? ['Ordered', 'delivered'] : opened ? ['Opened it', 'shipped'] : reached ? ['Reached', 'new'] : messages.some(({ status }) => status === 'queued') ? ['Message waits', 'needs_ops'] : ['Not reached yet', 'none'];

function People({ one, onClose }: { one: Campaign; onClose: () => void }) {
  const { data, error } = useLive<One[]>(`ops/campaigns/${one.id}/people`);
  return (
    <Drawer title={`People in “${GROUPS[one.group].name}”`} onClose={onClose}>
      {!data ? <Loading error={error} /> : (
        <ul className="rows cam-people">{data.map((person) => {
          const [text, kind] = state(person);
          return <li key={person.id}><Thumb id={person.product} /><span><a className="link" href={`#/customers/${person.id}`}>{person.name}</a><small>{person.held ? 'In the comparison group' : `${person.percent}% off the ${productById(person.product)?.name}`}</small></span><Badge kind={kind}>{text}</Badge></li>;
        })}</ul>
      )}
    </Drawer>
  );
}

function One({ one, mayStop, reload }: { one: Campaign; mayStop: boolean; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { given, held, sent, waiting, failed, skipped, reached, opened, buyers, heldBuyers, verdict } = one;
  const [name, kind] = STATE[one.status];
  const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
  const letters = [sent.whatsapp && count(sent.whatsapp, 'WhatsApp message'), sent.email && count(sent.email, 'email'), waiting && `${waiting} waiting`, failed && `${failed} not delivered`, skipped && `${skipped} no longer needed`].filter(Boolean).join(', ');
  return (
    <section className="panel cam-result">
      <header>
        <span className="cam-sign"><GroupSign group={one.group} /></span>
        <div><h2>{GROUPS[one.group].name}, {offers(one.least, one.percent)}</h2><small>{day(one.starts)} to {day(one.ends)}{one.by && `, by ${one.app ? `${one.app} for ${one.by}` : one.by}`}{one.approvedBy && one.approvedBy !== one.by && `, approved by ${one.approvedBy}`}</small></div>
        <Badge kind={kind}>{name}</Badge>
      </header>
      <Note tone={verdict.tone} icon={verdict.tone === 'good' ? 'check' : verdict.tone === 'warn' ? 'alert' : 'clock'}>{verdict.text}</Note>
      {given > 0 && <Path steps={[['Got an offer', given], ['Reached', reached], ['Opened it', opened], ['Ordered', buyers]]} />}
      <div className="cam-result-body">
        {given > 0 && <dl className="cam-sums"><div><dt>Orders</dt><dd>{one.orders}</dd></div><div><dt>Sales</dt><dd>{rupees(one.sales)}</dd></div><div><dt>Discounts given</dt><dd>{rupees(one.discounts)}</dd></div><div><dt>Profit</dt><dd className={one.profit < 0 ? 'low' : ''}>{rupees(one.profit)}</dd></div></dl>}
        {held > 0 && <div><h3>Did the offer make the difference?</h3><Bars format={(value) => `${value}%`} rows={[{ id: 'with', label: 'With the offer', value: share(buyers, given), note: `${buyers} of ${given} ordered` }, { id: 'without', label: 'Without it', value: share(heldBuyers, held), note: `${heldBuyers} of ${held} ordered` }]} /></div>}
      </div>
      <footer><span>{letters || (one.samples === one.people ? 'Nothing is sent to made-up customers.' : 'Shown in the shop.')}</span>
        <button className="small" onClick={() => setOpen(true)}><Icon name="people" />{persons(one.people)}</button>
        {mayStop && (one.status === 'running' || one.status === 'planned') && <Do className="small" action={async () => { await api(`ops/campaigns/${one.id}/stop`, 'POST'); await reload(); }} done="Stopped. The codes do not work any more.">Stop it</Do>}
      </footer>
      {open && <People one={one} onClose={close} />}
    </section>
  );
}

export function Results({ data: { campaigns }, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const mayStop = useMe().can('POST', '/campaigns');
  const sum = (what: 'given' | 'reached' | 'orders' | 'sales' | 'profit') => campaigns.reduce((total, one) => total + one[what], 0);
  return (
    <>
      <PageTitle title="Results" about="What each campaign brought, and whether the offer made the difference."><a className="main" href="#/campaigns">New campaign</a></PageTitle>
      {campaigns.length ? (
        <>
          <div className="kpis cam-kpis">{([['Campaigns', campaigns.length], ['People reached', sum('reached')], ['Orders with a code', sum('orders')], ['Sales', rupees(sum('sales'))], ['Profit', rupees(sum('profit'))]] as const).map(([label, value]) => <div className="kpi" key={label}><span>{label}</span><b>{value}</b></div>)}</div>
          {campaigns.map((one) => <One key={one.id} one={one} mayStop={mayStop} reload={reload} />)}
        </>
      ) : <section className="panel"><Empty icon="chart" title="No campaign yet"><p>Start with the people who left at checkout. They were one step away from an order.</p><a className="main" href="#/campaigns/checkout">See who they are</a></Empty></section>}
    </>
  );
}
