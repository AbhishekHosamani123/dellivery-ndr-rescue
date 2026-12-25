/** Which products need work: a score for each one, and the step that brings most. */

import { useState } from 'react';
import { AT_RISK, HEALTHY, type State } from '../../src/product-rules';
import { api, useLive } from './api';
import { DataTable } from './DataTable';
import { Dial, Empty, Hero } from './kit';
import { useMe } from './me';
import { Parts, Pic, SAMPLES, STATE, StateBadge, StepButton, toneOf, type HealthRow } from './product-bits';
import { Count, Do, Drawer, go, Icon, Loading, rupees, Tabs } from './ui';

interface Missed { id: string; name: string; hidden: boolean; viewers: number; offers: number; add: number }
const LISTS: State[] = ['risk', 'work', 'good'];

/** Sold out or off sale, but shoppers still want it. */
function Wanted({ missed, onDone }: { missed: Missed[]; onDone: () => Promise<unknown> }) {
  const mayChange = useMe().can('PUT', '/products');
  return (
    <section className="panel pr-wanted">
      <header><h2>Not on sale, but still wanted</h2></header>
      <ul className="rows">{missed.map(({ id, name, hidden, viewers, offers, add }) => (
        <li key={id}><Pic id={id} /><span><a href={`#/products/${id}`}><b>{name}</b></a><small>{hidden ? 'Off sale' : 'Sold out'}. {[viewers > 0 && `${viewers} people looked at it in 30 days`, offers > 0 && `${offers} got it in an offer that still runs`].filter(Boolean).join(', and ')}.</small></span>
          {mayChange && <Do className="small strong" action={async () => { await api(`ops/products/${id}`, 'PUT', hidden ? { hidden: false } : { stock: add, idea: true }); await onDone(); }} done="Done. Shoppers can buy it again.">{hidden ? 'Put on sale' : `Add ${add}`}</Do>}</li>
      ))}</ul>
    </section>
  );
}

/** `argument` is the product whose score is open. */
export function ProductHealth({ argument }: { argument: string }) {
  const { data, error, reload } = useLive<{ samples: boolean; rows: HealthRow[]; missed: Missed[] }>('ops/product-health');
  const [state, setState] = useState('');
  if (!data) return <Loading error={error} />;
  const { rows, missed } = data;
  const count = (wanted: State) => rows.filter((row) => row.state === wanted).length;
  const gain = rows.reduce((sum, { step }) => sum + (step?.gain ?? 0), 0);
  const [first] = rows;
  const open = rows.find(({ id }) => id === argument);
  return (
    <>
      <Hero icon="chart" title="Product health" about={first?.step?.gain ? <>Start with <a href={`#/products/health/${first.id}`}>{first.name}</a>. That could bring about {rupees(first.step.gain)} in the next 30 days.</> : 'A score for every product, and what to do next.'}
        tiles={[
          { label: 'Healthy', value: <Count value={count('good')} format={(value) => String(Math.round(value))} />, note: `Score ${HEALTHY} or more`, tone: 'good' },
          { label: 'Need work', value: count('work'), note: `Score ${AT_RISK} to ${HEALTHY - 1}`, tone: 'warn' },
          { label: 'At risk', value: count('risk'), note: `Below ${AT_RISK}, sold out or losing money`, tone: 'bad' },
          { label: 'Could bring in 30 days', value: <Count value={gain} format={rupees} />, note: 'An estimate for all steps below' },
        ]} />
      <div className="pr-space" />
      {missed.length > 0 && <Wanted missed={missed} onDone={reload} />}
      <DataTable name="product-health" rows={rows.filter((row) => !state || row.state === state)} id={({ id }) => id} onOpen={({ id }) => go(`products/health/${id}`)} empty="No product in this list."
        tools={<Tabs label="Products to show" options={[['', 'All', rows.length], ...LISTS.map((one): [string, string, number] => [one, STATE[one][0], count(one)])]} chosen={state} onChoose={setState} />}
        footer={<span>The products at the top could bring most. Press one to see why it has its score.</span>}
        columns={[
          { key: 'name', label: 'Product', value: ({ name }) => name, cell: ({ id, name, state: now }) => <div className="cell"><Pic id={id} /><div><a href={`#/products/health/${id}`}>{name}</a><small><StateBadge state={now} /></small></div></div> },
          { key: 'score', label: 'Score', value: ({ score }) => score, cell: ({ score }) => <span className={`pr-score ${toneOf(score)}`}><b>{score}</b><span className="pr-bar"><i style={{ width: `${score}%` }} /></span></span> },
          { key: 'parts', label: 'Parts of the score', cell: ({ parts }) => <span className="pr-strip" role="img" aria-label={parts.map(({ name, score }) => `${name} ${score ?? 'unknown'}`).join(', ')}>{parts.map(({ name, score, note }) => <span key={name} className={toneOf(score)} title={`${name}${score === null ? '' : ` ${score}`}. ${note}`}><i style={{ height: `${Math.max(8, score ?? 0)}%` }} /></span>)}</span> },
          { key: 'why', label: 'What to do', cell: ({ step }) => <span className="pr-why">{step?.why ?? 'Nothing. This product is fine.'}</span> },
          { key: 'gain', label: 'Could bring', right: true, value: ({ step }) => step?.gain ?? -1, cell: ({ step }) => (step?.gain ? <span title={step.how}>{rupees(step.gain)}<small>in 30 days</small></span> : <span className="muted pr-line">{step ? 'Hard to say' : '–'}</span>) },
          { key: 'step', label: 'Next step', cell: ({ id, step }) => (step ? <span onClick={(event) => event.stopPropagation()}><StepButton id={id} step={step} onDone={reload} /></span> : <Icon name="check" />) },
        ]} />
      <div className={missed.length ? 'pr-below' : 'two pr-below'}>
        {!missed.length && <section className="panel"><Empty icon="check" title="Nothing is missing">Every product that shoppers look at, or get in an offer, can be bought.</Empty></section>}
        <section className="panel">
          <header><h2>How the score is made</h2></header>
          <ul className="pr-explain">
            <li><b>Sales</b>Pieces sold in 30 days, against the 30 days before.</li><li><b>Stock</b>How many days it lasts. 14 to 90 days is best.</li><li><b>Returns</b>How many finished orders came back.</li><li><b>Reviews</b>The average of the stars.</li>
            <li><b>Profit</b>How much of the price you keep.</li><li><b>Visitors</b>How many of them order it, against the rest of your shop.</li><li><b>Page</b>A text that says enough, two photos, colour and material.</li>
          </ul>
          <p className="muted">Each part gives 0 to 100 points, and the score is their average. A part with too little data is left out. {data.samples && SAMPLES}</p>
        </section>
      </div>
      {open && (
        <Drawer title={open.name} onClose={() => go('products/health')}>
          <div className="pr-open">
            <div className="pr-head"><Pic id={open.id} large /><Dial value={open.score} size={104} /><StateBadge state={open.state} /></div>
            <Parts parts={open.parts} />
            {open.step ? (
              <div className="pr-step"><div><b>Next step</b><p>{open.step.why}</p><p>{open.step.gain ? <><b>Could bring about {rupees(open.step.gain)}.</b> This is an estimate. {open.step.how}</> : open.step.how}</p></div>
                <StepButton id={open.id} step={open.step} className="main" onDone={reload} /></div>
            ) : <p className="muted">Nothing to do. This product is fine.</p>}
            <a className="plain" href={`#/products/${open.id}`}>Open the product</a>
          </div>
        </Drawer>
      )}
    </>
  );
}
