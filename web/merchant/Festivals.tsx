/** The festivals of the next 12 months: what to prepare, by when, and one click that turns it into tasks and an offer. */

import { useState } from 'react';
import type { FestivalInShop, FestivalPlan, FestivalsView } from '../../src/automation-views';
import { istDate } from '../../src/dates';
import { coming, festivalMessage, planKey, stepDates, stepsOf, type Coming } from '../../src/festivals';
import { fill, GROUPS } from '../../src/growth';
import type { Language } from '../../src/understand';
import { api, useLive } from './api';
import { Meter, Note } from './kit';
import { useMe } from './me';
import { Badge, Count, Do, Icon, Loading, PageTitle, Tabs, Thumb } from './ui';
import './festivals.css';

const LANGUAGES: [Language, string][] = [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்']];
const date = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });
const short = (day: string) => date(day, { day: 'numeric', month: 'short' });
const long = (day: string) => date(day, { weekday: 'long', day: 'numeric', month: 'long' });
const names = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const whenText = ({ days }: Coming) => (days ? `in ${days} ${days === 1 ? 'day' : 'days'}` : 'it is on now');

/** `argument` is the festival to show large, for example diwali-2027. */
export function Festivals({ argument }: { argument: string }) {
  const { data, error, reload } = useLive<FestivalsView>('ops/festivals');
  if (!data) return <Loading error={error} />;
  const list = coming(Date.now()).flatMap((one) => { const inShop = data.festivals.find(({ key }) => key === planKey(one)); return inShop ? [{ ...one, inShop }] : []; });
  const next = list.find(({ days }) => days) ?? list[0];
  const chosen = list.find(({ inShop }) => inShop.key === argument) ?? next;
  return (
    <>
      <PageTitle title="Festival plan" about="The big shopping days of the next 12 months, and what to prepare for each one." />
      <Year list={list} chosen={chosen.inShop.key} />
      <Large key={chosen.inShop.key} one={chosen} isNext={chosen === next} view={data} onChange={reload} />
      <h2 className="fe-more">All festivals of the next 12 months</h2>
      <ul className="fe-cards">{list.map((one) => (
        <li key={one.inShop.key}><a className="panel" href={`#/festivals/${one.inShop.key}`} aria-current={one === chosen || undefined} onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}>
          <span className="fe-day"><b>{date(one.date, { day: 'numeric' })}</b>{date(one.date, { month: 'short' })}</span>
          <span><b>{one.festival.name}</b><small>{one.until && `Until ${short(one.until)}, `}{one.about && !one.until && 'About this date, '}{whenText(one)}</small><small>{one.festival.states.length ? one.festival.states.slice(0, 3).join(', ') : 'All over India'}{one.festival.states.length > 3 && ` and ${one.festival.states.length - 3} more`}</small></span>
          {one.inShop.plan && <Badge kind="delivered">Planned</Badge>}
        </a></li>
      ))}</ul>
      <p className="muted">The dates were checked in December 2026 with several calendars. A date that follows the moon can move by a day, so it says “about”.</p>
    </>
  );
}

/** The year as one line, from today to the same day next year. */
const Year = ({ list, chosen }: { list: (Coming & { inShop: FestivalInShop })[]; chosen: string }) => {
  const now = new Date();
  const place = (daysAhead: number) => (daysAhead / 365) * 100;
  return (
    <nav className="panel fe-year" aria-label="The next 12 months">
      <div>
        {Array.from({ length: 12 }, (_, index) => {
          const first = new Date(now.getFullYear(), now.getMonth() + index + 1, 1);
          return <small key={index} style={{ left: `${place((+first - +now) / 86_400_000)}%` }}>{first.toLocaleDateString('en-IN', { month: 'short' })}</small>;
        })}
        {list.map(({ festival: { name }, date: day, until, days, about, inShop: { key, plan } }) => {
          const width = until ? place((Date.parse(until) - +now) / 86_400_000 - days) : 0;
          return (
            <a key={key} href={`#/festivals/${key}`} className={`${until ? 'fe-long' : ''} ${plan ? 'fe-planned' : ''}`} aria-current={key === chosen || undefined} style={{ left: `${place(days)}%`, width: until ? `${width}%` : undefined }}>
              <span style={{ translate: `${-place(days) - width / 2}%` }}>{name}, {about && 'about '}{short(day)}{until && ` to ${short(until)}`}{plan && ', planned'}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
};

function Large({ one, isNext, view, onChange }: { one: Coming & { inShop: FestivalInShop }; isNext: boolean; view: FestivalsView; onChange: () => Promise<void> }) {
  const { festival, date: day, until, days, about, inShop: { key, orders, products, plan } } = one;
  const mayPlan = useMe().can('POST', '/festivals');
  const [language, setLanguage] = useState<Language>(plan?.language ?? 'en');
  const today = istDate(Date.now());
  const late = stepDates(day).ship < today;
  const steps = stepsOf(day);
  const done = (step: string) => (step === 'offer' ? plan?.offer.state === 'approved' : plan?.tasks.some((task) => task.step === step && task.done));
  const current = steps.find((step) => step.date >= today && !done(step.key));
  const example = fill(festivalMessage(festival, language), { name: 'Asha', product: products[0]?.name ?? 'White Linen Shirt', offer: `${festival.offer}%`, code: 'FESTIVE', until: short(steps[3].date) });
  return (
    <section className="panel fe-large">
      <div className="fe-top">
        <div className="fe-name">
          <small>{isNext ? 'Next festival' : days ? 'You chose' : 'Running now'}</small>
          <h2>{festival.name}</h2>
          <p>{about && 'About '}{long(day)}{until && ` to ${long(until)}`}</p>
          {festival.note && <p className="muted">{festival.note}</p>}
          <p className="fe-buys"><Icon name="gift" />{festival.buys}</p>
          <div className="fe-where"><p><Icon name="pin" /><span>{festival.states.length ? <>It matters most in {names(festival.states)}.</> : 'It matters all over India.'}</span></p>
            {orders !== null && view.orders > 0 && <><Meter value={orders} of={view.orders} label="Your orders from there" /><small>{orders} of your {view.orders} orders in 90 days came from there.{view.sample && ' Sample orders count too.'}</small></>}</div>
        </div>
        {days > 0 && <div className="fe-count"><b><Count value={days} format={(value) => String(Math.round(value))} /></b><span>{days === 1 ? 'day left' : 'days left'}</span></div>}
        <ol className="fe-steps">{steps.map((step, index) => {
          const [ticked, passed] = [done(step.key), step.date < today];
          return (
            <li key={step.key} className={ticked ? 'fe-done' : step === current ? 'fe-now' : passed ? 'fe-passed' : ''}>
              <i>{ticked ? <Icon name="check" /> : index + 1}</i>
              <div><b>{step.title}</b><p>{step.detail}</p></div>
              <span><b>{short(step.date)}</b><small>{ticked ? 'Done' : passed ? 'This day is over' : step === current ? 'This is next' : ''}</small></span>
            </li>
          );
        })}</ol>
      </div>

      <div className="fe-parts">
        <div>
          <h3>What to have in stock{steps[1].date >= today && ` by ${short(steps[1].date)}`}</h3>
          <ul className="rows">{products.map(({ id, name, stock, need }) => (
            <li key={id}><Thumb id={id} /><span>{name}<small>You have {stock}</small></span>{need ? <Badge kind={stock < need ? 'needs_ops' : 'delivered'}>{stock < need ? `Have ${need}` : `${need} is enough`}</Badge> : <Badge kind="none">No sales yet</Badge>}</li>
          ))}</ul>
          {products.length ? <p className="muted">An estimate: what each one sold in the last 30 days, for the two weeks before the festival, and half more.{view.sample && ' Sample orders count too.'}</p> : <p className="muted">None of your products fits. You can add one on the page <a className="link" href="#/products">Products</a>.</p>}
        </div>
        <div>
          <h3>What to write</h3>
          <Tabs label="Language" chosen={language} onChoose={(value) => setLanguage(value as Language)} options={LANGUAGES} />
          <blockquote key={language} lang={language === 'hinglish' ? 'hi-Latn' : language}>{example}</blockquote>
          <p className="muted">An example. Each customer gets their own name, a product that fits, and a real code.</p>
          {plan ? <Made plan={plan} name={festival.name} />
            : !days ? <Note icon="clock" title="It is running now.">You can still <a className="link" href="#/campaigns">start an offer</a> today.</Note>
              : late ? <Note tone="warn" icon="clock" title="It is too late to plan this one.">A parcel would not arrive in time. Look at the next festival.</Note>
                : mayPlan && <div className="fe-plan"><Do className="main" action={async () => { await api(`ops/festivals/${key}/plan`, 'POST', { language }); await onChange(); }} done={`${festival.name} is planned.`}><Icon name="tasks" />Plan {festival.name}</Do><small>Makes a task for each day above, and prepares an offer in this language. Nobody gets it before you say yes.</small></div>}
        </div>
      </div>
    </section>
  );
}

/** What the plan has made, and what happens next. */
function Made({ plan: { at, by, tasks, offer }, name }: { plan: FestivalPlan; name: string }) {
  const open = tasks.filter(({ done }) => !done).length;
  const what = offer.percent !== null && offer.group && `${offer.percent}% off for “${GROUPS[offer.group].name}”`;
  const state = {
    later: `The offer is prepared on ${new Date(offer.on ?? 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}, so it goes to the customers you have then. It waits for your yes.`,
    waiting: `An offer waits for your yes: ${what}.`,
    approved: `You approved the offer: ${what}.`,
    rejected: 'You said no to the offer.',
    replaced: 'A newer offer took the place of this one.',
    none: 'No offer could be prepared, because nobody could get one. A task reminds you to start one.',
  }[offer.state];
  return (
    <Note tone="good" icon="check" title={`${name} is planned.`}>
      <p>{by} did it on {new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}. It made {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}, and {open ? `${open} ${open === 1 ? 'is' : 'are'} open` : 'all are done'}.</p>
      <p>{state}</p>
      <div className="buttons"><a className="small" href="#/tasks">Open the tasks</a>{offer.state === 'waiting' && <a className="small strong" href="#/campaigns/approve">Look at the offer</a>}</div>
    </Note>
  );
}
