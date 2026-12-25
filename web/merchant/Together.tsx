/** Products that end up in the same order, and which of these pairs the shop shows. */

import { useState } from 'react';
import { CLEAR_TIMES, type Pair } from '../../src/product-rules';
import { api, useLive } from './api';
import { Empty, Hero, Switch } from './kit';
import { useMe } from './me';
import { Pic, SAMPLES } from './product-bits';
import { Badge, Count, Do, Icon, Loading, rupees, toast } from './ui';

interface Data { baskets: number; samples: boolean; products: { id: string; name: string; price: number; ready: boolean }[]; pairs: (Pair & { shown: boolean; own: boolean })[] }
const whole = (value: number) => Math.round(value).toLocaleString('en-IN');

export function Together(_: { argument: string }) {
  const { data, error, reload } = useLive<Data>('ops/together');
  const [one, setOne] = useState('');
  const [other, setOther] = useState('');
  const mayChange = useMe().can('PUT', '/together');
  if (!data) return <Loading error={error} />;
  const { baskets, products, pairs } = data;
  const find = (id: string) => products.find((product) => product.id === id)!;
  const save = async (a: string, b: string, shown: boolean) => { await api('ops/together', 'PUT', { a, b, shown }); await reload(); };
  const found = pairs.filter(({ own }) => !own);
  const pick = (label: string, value: string, set: (id: string) => void, not: string) => (
    <select aria-label={label} value={value} onChange={(event) => set(event.target.value)}><option value="">{label}</option>{products.filter(({ id }) => id !== not).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>
  );
  return (
    <>
      <Hero icon="gift" title="Bought together" about={found.length ? 'These products end up in one order more often than by chance. Show them together, and shoppers find both.' : 'We look for products that end up in one order more often than by chance.'}
        tiles={[
          { label: 'Orders with two products or more', value: <Count value={baskets} format={whole} />, note: 'We compare only these' },
          { label: 'Pairs that mean something', value: found.length, note: '3 orders or more, and 1.5 times chance' },
          { label: 'Shown in your shop', value: pairs.filter(({ shown }) => shown).length, tone: 'good', note: 'On the page of each product' },
        ]} />
      <section className="panel pr-below">
        <header><h2>Pairs</h2></header>
        {pairs.length ? <ul className="pr-pairs">{pairs.map(({ a, b, times, lift, shown, own }) => {
          const [left, right] = [find(a), find(b)];
          const away = [left, right].find(({ ready }) => !ready);
          return (
            <li key={a + b} className={shown ? '' : 'off'}>
              <div className="pr-two"><a href={`#/products/${a}`} aria-label={left.name}><Pic id={a} /></a><Icon name="plus" /><a href={`#/products/${b}`} aria-label={right.name}><Pic id={b} /></a></div>
              <div><b>{left.name} and {right.name}</b><small>{rupees(left.price + right.price)} for both{away && `. ${away.name} is not on sale or sold out, so the shop leaves it out`}</small></div>
              {own ? <div><Badge kind="new">Your own pair</Badge><small>{times ? `In ${times} ${times === 1 ? 'order' : 'orders'} so far` : 'Not ordered together yet'}</small></div>
                : <div><b>{lift.toFixed(1)} times as often as by chance</b><small>In {times} orders. {times >= CLEAR_TIMES ? 'A clear pair' : 'A first sign, not a proof yet'}</small></div>}
              {mayChange && <span><small>Show in the shop</small><Switch on={shown} label={`Show ${left.name} and ${right.name} together in the shop`} onChange={(on) => save(a, b, on).then(() => toast(on ? 'The shop shows them together.' : 'The shop no longer shows them together.'), (problem) => toast(problem.message, true))} /></span>}
            </li>
          );
        })}</ul> : <Empty icon="gift" title={baskets < 30 ? 'Too few orders to say' : 'No clear pairs yet'}>{baskets < 30 ? `Only ${baskets} orders have two products or more. We need about 30 before a pair means something.` : 'People combine your products by chance so far. You can make your own pairs below.'}</Empty>}
      </section>
      {mayChange && <section className="panel pr-below">
        <header><h2>Make your own pair</h2></header>
        <div className="pr-make">{pick('First product', one, setOne, other)}<Icon name="plus" />{pick('Second product', other, setOther, one)}
          {one && other && <Do className="main" action={async () => { await save(one, other, true); setOne(''); setOther(''); }} done="The shop shows them together now.">Show together</Do>}</div>
        <p className="muted">Your own pairs come first on the product page. The shop never shows a product that is sold out or off sale.</p>
      </section>}
      {data.samples && <p className="muted pr-below">{SAMPLES}</p>}
    </>
  );
}
