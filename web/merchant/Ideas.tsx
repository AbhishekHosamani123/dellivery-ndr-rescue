/** Suggested stock and price changes. One click makes the change, one more takes it back. */

import type { Idea } from '../../src/growth';
import { api, useLive } from './api';
import { useMe } from './me';
import { Badge, Do, Loading, PageTitle, rupees, Thumb, when } from './ui';

interface Done { id: number; at: number; kind: Idea['kind']; name: string; product: string; was: number; became: number; undone: boolean }
const show = (kind: Idea['kind'], value: number) => (kind === 'price' ? rupees(value) : `${value} in stock`);

export function Ideas() {
  const { data, error, reload } = useLive<{ ideas: Idea[]; done: Done[] }>('ops/ideas');
  const mayChange = useMe().can('POST', '/ideas');
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageTitle title="Ideas" about="What to restock and what to make cheaper. Nothing changes until you say so." />
      <div className="cards">
        {data.ideas.map((idea) => (
          <section className="panel suggestion" key={idea.kind + idea.product}>
            <header><div className="cell"><Thumb id={idea.product} /><h2>{idea.name}</h2></div></header>
            <p>{idea.why}</p>
            <p><b>{show(idea.kind, idea.now)}</b> → <b>{show(idea.kind, idea.then)}</b></p>
            {mayChange && <Do className="main" action={async () => { await api('ops/ideas', 'POST', { kind: idea.kind, product: idea.product }); await reload(); }} done="Done. The shop shows it now.">{idea.kind === 'price' ? 'Lower the price' : `Add ${idea.then - idea.now} to the stock`}</Do>}
          </section>
        ))}
        {!data.ideas.length && <p className="empty">No ideas now. Your stock and prices look fine.</p>}
      </div>
      <p className="muted">Adding stock changes the number in the shop. It does not order from your supplier.</p>
      {data.done.length > 0 && (
        <section className="panel"><header><h2>Changes you made here</h2></header>
          <ul className="rows">{data.done.map((one) => (
            <li key={one.id}><Thumb id={one.product} /><span>{one.name}<small>{show(one.kind, one.was)} → {show(one.kind, one.became)} · {when(one.at)}</small></span>
              {one.undone ? <Badge kind="none">Undone</Badge> : mayChange && <Do className="small" action={async () => { await api(`ops/ideas/${one.id}/undo`, 'POST'); await reload(); }} done="Taken back.">Undo</Do>}</li>
          ))}</ul>
        </section>
      )}
    </>
  );
}
