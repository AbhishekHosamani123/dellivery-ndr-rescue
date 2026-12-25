/** From the first visit to the order: how many go on at each step, and where they leave. */

import { useState, type CSSProperties } from 'react';
import { productById } from '../../src/catalogue';
import { duration, percent, type pathReport, type Report, type Source } from '../../src/insights';
import { useLive } from './api';
import { saveCsv } from './DataTable';
import './insights.css';
import { KEEP_DAYS } from '../../src/insights';
import { Bars, Empty, Note, usePeriod } from './kit';
import { pageFor } from './nav';
import { ShortTable } from './ShortTable';
import { askAi, Badge, Change, Count, Icon, Loading, PageTitle, Tabs, Thumb } from './ui';

type Path = Report<typeof pathReport>;

const STEPS = ['Visited the shop', 'Looked at a product', 'Added to the cart', 'Reached the checkout', 'Ordered'];
/** When fewer people take the step with this number: what it means, who left there, and where to do something about it. */
const LEFT: Record<number, { title: string; who: string; path: string; button: string }> = {
  1: { title: 'Fewer visitors look at a product', who: 'visitors left without looking at a product. Check if they searched for something you do not have.', path: 'insights/searches', button: 'See the searches' },
  2: { title: 'Fewer people add something to the cart', who: 'people looked at a product and added nothing. Better photos, texts and prices help here.', path: 'products/health', button: 'See which products need work' },
  3: { title: 'More people leave their cart', who: 'people filled a cart and did not go to the checkout. An offer reaches those of the last 7 days.', path: 'campaigns/cart', button: 'Make them an offer' },
  4: { title: 'More people leave at the checkout', who: 'people were at the checkout and did not order. An offer reaches those of the last 7 days.', path: 'campaigns/checkout', button: 'Make them an offer' },
};
const FROM: Record<Source, string> = { direct: 'Straight to the shop', search: 'From a search engine', offer: 'With the link in an offer' };

/** A share of fewer people says little. */
const FEW = 20;

const whole = (value: number) => Math.round(value).toLocaleString('en-IN');
const nameOf = (id: string) => productById(id)?.name ?? id;

const Why = () => <button className="link" onClick={() => askAi('Why do shoppers leave without buying?', 'why-they-leave')}>Ask the AI why</button>;

function Advice({ days, people, before, weakest }: Path) {
  if (!weakest || !before) {
    return (
      <Note icon="gift" title={`${whole(people[2] - people[4])} people added something and did not order`}>
        <p>{before ? 'No step got clearly weaker.' : 'Choose 45 days or fewer to see if a step got weaker.'} An offer reaches those of the last 7 days. <Why /></p>
        <a className="main" href="#/campaigns/cart">Make them an offer</a>
      </Note>
    );
  }
  const { title, who, path, button } = LEFT[weakest];
  const now = percent(people[weakest], people[weakest - 1]);
  const then = percent(before[weakest], before[weakest - 1]);
  return (
    <Note tone="warn" icon="alert" title={title}>
      <p>{whole(people[weakest - 1] - people[weakest])} {who}</p>
      <p>{Math.round(now)} of 100 went on. In the {days} days before it was {Math.round(then)}. That is about {whole(people[4] * (then / now - 1))} orders fewer (an estimate). <Why /></p>
      <a className="main" href={`#/${path}`}>{button}</a>
    </Note>
  );
}

export function Funnel() {
  const period = usePeriod(KEEP_DAYS);
  const { days } = period;
  const [only, setOnly] = useState('all');
  const { data, error } = useLive<Path>(`ops/insights/funnel?${period.query}`);
  const { label, about } = pageFor('insights');
  if (!data) return <Loading error={error} />;
  const { people, before, weakest, products, time, sources, samples } = data;
  const stuck = products.filter((one) => one.stuck);
  const offer = sources.find(({ source }) => source === 'offer');
  const lift = offer ? percent(offer.ordered, offer.people) / percent(people[4] - offer.ordered, people[0] - offer.people) : 0;
  return (
    <>
      <PageTitle title={label} about={about}>{period.picker}</PageTitle>
      {!people[0] ? <section className="panel"><Empty icon="chart" title="Nobody visited the shop in this time"><p>Share the link to your shop. Every visit shows up here at once.</p><a className="main" href="/" target="_blank" rel="noopener">Open the shop</a></Empty></section> : <>
        <div className="in-advice"><Advice {...data} /></div>
        <section className="panel"><header><h2>Of 100 visitors, {percent(people[4], people[0]).toFixed(1)} order</h2>
          {before && <p className="muted"><Change points now={percent(people[4], people[0])} before={percent(before[4], before[0])} /> against the {data.days} days before</p>}
        </header>
          <ol className="in-path">
            {people.map((count, step) => (
              <li key={step} className={step + 1 === weakest ? 'is-weak' : ''} style={{ '--part': count / people[0], '--next': (people[step + 1] ?? 0) / people[0] } as CSSProperties}>
                <span>{STEPS[step]}</span>
                <b><Count value={count} format={whole} /></b>
                <i aria-hidden="true" />
                {step < 4 && <p>
                  <span><b>{Math.round(percent(people[step + 1], count))}%</b> go on</span>
                  {before && <Change points now={percent(people[step + 1], count)} before={percent(before[step + 1], before[step])} />}
                  {step + 1 === weakest && <Badge kind="needs_ops">Weakest step</Badge>}
                </p>}
              </li>
            ))}
          </ol>
          <p className="muted">Each person counts once. Someone who orders without opening the product page counts for that step too.</p>
        </section>
        <div className="two">
          <section className="panel"><header><h2>From the first look to the order</h2></header>
            {time.half === null || time.slow === null ? <p className="empty">Nobody ordered in this time.</p> : <>
              <p className="in-answer">Half of the products are ordered within <b>{duration(time.half)}</b> of the first look. A quarter take longer than <b>{duration(time.slow)}</b>, so do not give up on a cart too early.</p>
              <Bars rows={time.groups.map(({ label: name, count }) => ({ id: name, label: name, value: count }))} format={whole} />
            </>}
          </section>
          <section className="panel"><header><h2>How people came</h2><a href="#/campaigns">Plan an offer</a></header>
            <p className="in-answer">{lift > 1 ? <>People with the link of an offer order <b>{lift.toFixed(1)} times</b> as often as the others.</> : 'Links in your offers are counted here on their own.'}</p>
            <Bars rows={sources.map(({ source, people: count, ordered }) => ({ id: source ?? 'none', label: source ? FROM[source] : 'Not known', value: count, note: `${whole(ordered)} ordered${count < FEW ? '' : `, ${percent(ordered, count).toFixed(1)} of 100`}` }))} format={whole} />
          </section>
        </div>
        <ShortTable name="path" rows={only === 'all' ? products : stuck} id={(one) => one.id} empty="No product here."
          tools={<>
            <Tabs label="Products" options={[['all', 'All products', products.length], ['stuck', 'Many look, few buy', stuck.length]]} chosen={only} onChoose={setOnly} />
            <button className="small" onClick={() => saveCsv(`path-${data.days}-days`, [['Product', 'Looked', 'Added', 'Ordered'], ...products.map((one) => [nameOf(one.id), one.looked, one.added, one.ordered])])}><Icon name="download" />Download</button>
          </>}
          columns={[
            { key: 'name', label: 'Product', value: (one) => nameOf(one.id), cell: (one) => <div className="cell"><Thumb id={one.id} /><div><b>{nameOf(one.id)}</b>{one.stuck && <small>{one.usual} orders would be usual. <a href="#/products/health">See what to improve</a></small>}</div></div> },
            { key: 'looked', label: 'Looked', right: true, value: (one) => one.looked, cell: (one) => whole(one.looked) },
            { key: 'added', label: 'Added to cart', right: true, value: (one) => one.added, cell: (one) => whole(one.added) },
            { key: 'ordered', label: 'Ordered', right: true, value: (one) => one.ordered, cell: (one) => whole(one.ordered) },
            { key: 'share', label: 'Of 100 who looked', right: true, value: (one) => percent(one.ordered, one.looked), cell: (one) => <>{one.stuck && <Badge kind="needs_ops">Few buy</Badge>} {percent(one.ordered, one.looked).toFixed(1)} ordered</> },
          ]} />
      </>}
      {samples && <p className="samples">Made-up sample shoppers are included.</p>}
    </>
  );
}
