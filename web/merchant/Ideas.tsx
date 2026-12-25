/** Suggested stock and price changes, what each one could bring, and what earlier ones brought. */

import type { Idea } from '../../src/growth';
import type { Outcome } from '../../src/product-rules';
import { api, useLive } from './api';
import { Empty, Hero } from './kit';
import { useMe } from './me';
import { Pic, SAMPLES } from './product-bits';
import { Badge, Count, Do, Icon, Loading, rupees, when } from './ui';

type Kind = Idea['kind'] | 'hidden';
interface Data {
  samples: boolean;
  ideas: (Idea & { gain: number | null; how: string; tied: number })[];
  done: { id: number; at: number; kind: Kind; name: string; product: string; was: number; became: number; undone: boolean; outcome: Outcome }[];
}
const show = (kind: Kind, value: number) => (kind === 'price' ? rupees(value) : kind === 'stock' ? `${value} in stock` : value ? 'off sale' : 'on sale');
const perDay = (value: number) => (value < 0.095 && value > 0 ? 'less than 0.1' : String(+value.toFixed(1)));
const readyOn = (at: number, days: number) => new Date(at + days * 86_400_000).toLocaleDateString([], { day: 'numeric', month: 'long' });

/** What happened after a change. It is an observation, because many other things change sales too. */
function After({ at, outcome: { days, before, after } }: { at: number; outcome: Outcome }) {
  if (after === null) return <div className="pr-after-days"><span className="pr-bar"><i style={{ width: `${(days / 14) * 100}%` }} /></span><small>Day {days} of 14. You can see what it brought on {readyOn(at, 14)}.</small></div>;
  return <div className="pr-after-days"><b className={after > before ? 'more' : ''}>{perDay(before)} → {perDay(after)} a day</b><small>{after > before ? 'It sold more in the 14 days after.' : after < before ? 'It sold less in the 14 days after.' : 'It sold the same in the 14 days after.'}</small></div>;
}

export function Ideas() {
  const { data, error, reload } = useLive<Data>('ops/ideas');
  const mayChange = useMe().can('POST', '/ideas');
  if (!data) return <Loading error={error} />;
  const { ideas, done } = data;
  const gain = ideas.reduce((sum, idea) => sum + (idea.gain ?? 0), 0);
  const tied = ideas.filter(({ kind }) => kind === 'price').reduce((sum, idea) => sum + idea.tied, 0);
  return (
    <>
      <Hero icon="idea" title="Ideas" about="What to restock and what to make cheaper. Nothing changes until you say so."
        tiles={[
          { label: 'These ideas could bring', value: <Count value={gain} format={rupees} />, note: 'An estimate for the next 30 days', tone: gain ? 'good' : 'calm' },
          { label: 'Money that lies in slow stock', value: <Count value={tied} format={rupees} />, note: 'What you paid for it', tone: tied ? 'warn' : 'calm' },
          { label: 'Ideas you used', value: done.filter(({ undone }) => !undone).length, note: 'We follow each one for 14 days' },
        ]} />
      {ideas.length ? <div className="cards pr-ideas">
        {ideas.map(({ kind, product, name, now, then, why, gain: worth, how, tied: money }) => (
          <section className="panel" key={kind + product}>
            <header><div className="cell"><Pic id={product} /><div><a href={`#/products/${product}`}>{name}</a><small>{kind === 'stock' ? 'Add stock' : 'Lower the price'}</small></div></div></header>
            <p className="pr-move"><span>{show(kind, now)}</span><Icon name="right" /><b>{show(kind, then)}</b></p>
            <p>{why}</p>
            <div className="pr-worth">{worth ? <><b>Could bring {rupees(worth)}</b><small>{how}</small></> : <><b>{rupees(money)} lies in this stock</b><small>{how} A lower price can turn it into money.</small></>}</div>
            {mayChange && <Do className="main" action={async () => { await api('ops/ideas', 'POST', { kind, product }); await reload(); }} done="Done. The shop shows it now.">{kind === 'price' ? `Lower it to ${rupees(then)}` : `Add ${then - now} to the stock`}</Do>}
          </section>
        ))}
      </div> : <section className="panel pr-below"><Empty icon="check" title="No ideas now">Your stock and prices look fine. <a href="#/products/health">Product health</a> shows what else you can do.</Empty></section>}
      <p className="muted">Adding stock changes the number in the shop. It does not order from your supplier.</p>
      <section className="panel pr-below">
        <header><h2>What earlier ideas brought</h2></header>
        {done.length ? <><ul className="pr-done">{done.map(({ id, at, kind, name, product, was, became, undone, outcome }) => (
          <li key={id} className={undone ? 'off' : ''}><Pic id={product} /><div><a href={`#/products/${product}`}><b>{name}</b></a><small>{show(kind, was)} → {show(kind, became)} · {when(at)}</small></div>
            {undone ? <Badge kind="none">Undone</Badge> : <After at={at} outcome={outcome} />}
            {!undone && mayChange && <Do className="small" action={async () => { await api(`ops/ideas/${id}/undo`, 'POST'); await reload(); }} done="Taken back.">Undo</Do>}</li>
        ))}</ul><p className="muted">We compare the pieces sold per day in the 14 days before and after. Festivals, offers and the weather also change sales, so this shows what happened, and not why.</p></>
          : <Empty icon="idea" title="Nothing used yet">Use an idea above. After 14 days you see here how the sales changed.</Empty>}
      </section>
      {data.samples && <p className="muted pr-below">{SAMPLES}</p>}
    </>
  );
}
