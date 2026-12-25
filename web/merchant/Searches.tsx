/** What shoppers type into the search, and what they do not find. */

import { useState } from 'react';
import { percent, type searchReport, type Wish } from '../../src/insights';
import { useLive } from './api';
import { saveCsv } from './DataTable';
import './insights.css';
import { Empty } from './kit';
import { pageFor } from './nav';
import { ShortTable } from './ShortTable';
import { Badge, Count, DAYS, Icon, Kpi, Loading, PageTitle, Tabs } from './ui';

type Report = ReturnType<typeof searchReport> & { samples: boolean };

const whole = (value: number) => Math.round(value).toLocaleString('en-IN');
const Words = ({ text, also }: Wish) => <div><b>{text}</b>{also.length > 0 && <small>also {also.join(', ')}</small>}</div>;

export function Searches() {
  const [days, setDays] = useState('30');
  const { data, error } = useLive<Report>(`ops/insights/searches?days=${days}`);
  const { label, about } = pageFor('insights/searches');
  if (!data) return <Loading error={error} />;
  const { hits, misses, wishes, samples } = data;
  const missing = wishes.filter(({ found }) => !found);
  const rate = percent(hits.bought, hits.people);
  const lost = (misses.people * rate) / 100;
  return (
    <>
      <PageTitle title={label} about={about}><Tabs label="Time" options={DAYS} chosen={days} onChoose={setDays} /></PageTitle>
      {!wishes.length ? <section className="panel"><Empty icon="search" title="Nobody searched in this time"><p>What people type into the search of your shop shows up here.</p><a className="main" href="/" target="_blank" rel="noopener">Open the shop</a></Empty></section> : <>
        <section className="kpis" aria-label="Figures">
          <Kpi label="Searches" change={<span className="change">{wishes.length} different wishes</span>}><Count value={hits.times + misses.times} format={whole} /></Kpi>
          <Kpi label="Found nothing" change={<span className="change">{Math.round(percent(misses.times, hits.times + misses.times))} of 100 searches</span>}><Count value={misses.times} format={whole} /></Kpi>
          <Kpi label="Ordered within a day" change={<span className="change">When the search found something</span>}><Count value={rate} format={(value) => `${value.toFixed(1)}%`} /></Kpi>
          <Kpi label="Orders you may miss" change={<span className="change">An estimate, explained below</span>}><Count value={lost} format={(value) => `About ${whole(value)}`} /></Kpi>
        </section>
        <section className="panel"><header><h2>People looked for this and found nothing</h2><div className="buttons"><a className="small strong" href="#/products">Add a product</a><a className="small" href="#/products/writer">Change a text</a></div></header>
          {!missing.length ? <p className="empty">Every search found something.</p> : <>
            <p className="in-answer">Sell it, or add the word to the text of a product that fits.{lost >= 1 && <> When a search finds something, {rate.toFixed(1)} of 100 people order. {whole(misses.people)} people found nothing, so this may cost you about {whole(lost)} orders.</>}</p>
            <ul className="in-missing">{missing.slice(0, 12).map((wish) => <li key={wish.text}><Words {...wish} /><span><b>{whole(wish.times)}</b><small>{wish.times === 1 ? 'search' : 'searches'}</small></span><i><i style={{ width: `${(wish.times / missing[0].times) * 100}%` }} /></i></li>)}</ul>
          </>}
        </section>
        <ShortTable name="searches" rows={wishes} id={({ text }) => text} empty="No searches."
          tools={<><h2>All searches</h2><button className="small" onClick={() => saveCsv(`searches-${days}-days`, [['Words', 'Also typed', 'Searches', 'People', 'Products found', 'Ordered within a day'], ...wishes.map((one) => [one.text, one.also.join(', '), one.times, one.people, one.found, one.bought])])}><Icon name="download" />Download</button></>}
          columns={[
            { key: 'text', label: 'What people typed', value: ({ text }) => text, cell: Words },
            { key: 'times', label: 'Searches', right: true, value: ({ times }) => times, cell: ({ times }) => whole(times) },
            { key: 'people', label: 'People', right: true, value: ({ people }) => people, cell: ({ people }) => whole(people) },
            { key: 'found', label: 'Products found', right: true, value: ({ found }) => found, cell: ({ found }) => found || <Badge kind="needs_ops">Nothing</Badge> },
            { key: 'bought', label: 'Ordered within a day', right: true, value: ({ bought }) => bought, cell: ({ bought, people }) => <>{bought}{bought > 0 && <small>{percent(bought, people).toFixed(1)} of 100</small>}</> },
          ]} />
      </>}
      {samples && <p className="samples">Searches of made-up sample shoppers are included.</p>}
    </>
  );
}
