/** Codes that every shopper can use once. The codes of a campaign belong to one person each, so they are not listed here. */

import { useState } from 'react';
import { api, useLive } from './api';
import { Empty, Field } from './kit';
import { useMe } from './me';
import { count, day } from './offers';
import { Badge, Copy, Do, Loading, PageTitle } from './ui';

interface Coupon { code: string; percent: number; ends: number; active: boolean; uses: number }

export function Coupons() {
  const { data, error, reload } = useLive<Coupon[]>('ops/coupons');
  const mayChange = useMe().can('POST', '/coupons');
  const [code, setCode] = useState('');
  const [percent, setPercent] = useState('10');
  const [days, setDays] = useState('7');
  const add = async () => { await api('ops/coupons', 'POST', { code, percent: Number(percent), days: Number(days) }); setCode(''); await reload(); };
  return (
    <>
      <PageTitle title="Coupons" about="Codes for everyone, for example for a flyer or your Instagram page. Each shopper can use a code once." />
      {mayChange && (
        <section className="panel cam-new">
          <Field label="Code" hint="4 to 20 letters and numbers."><input value={code} maxLength={20} placeholder="DIWALI10" onChange={(event) => setCode(event.target.value.toUpperCase())} /></Field>
          <Field label="Discount in %"><input type="number" min={1} max={50} value={percent} onChange={(event) => setPercent(event.target.value)} /></Field>
          <Field label="Works for days"><input type="number" min={1} max={365} value={days} onChange={(event) => setDays(event.target.value)} /></Field>
          <Do className="main" action={add} done="The code works now.">Add the coupon</Do>
          <p className="muted">A code skips products on which you would earn too little. It counts once for each phone number and email, and can be used again after a cancelled order.</p>
        </section>
      )}
      {!data ? <Loading error={error} /> : data.length ? (
        <ul className="cam-coupons">{data.map((one) => (
          <li key={one.code} className={one.active ? '' : 'is-over'}>
            <div><b>{one.percent}%</b><span>off</span></div>
            <div><Copy text={one.code} /><p><Badge kind={one.active ? 'delivered' : 'none'}>{one.active ? 'Works' : 'Over'}</Badge><small>{one.active && `Until ${day(one.ends)}, `}{one.uses ? `used ${one.uses === 1 ? 'once' : count(one.uses, 'time')}` : 'not used yet'}</small>
              {one.active && mayChange && <Do className="link quiet" action={async () => { await api(`ops/coupons/${one.code}/end`, 'POST'); await reload(); }} done="The code does not work any more.">End it</Do>}</p></div>
          </li>
        ))}</ul>
      ) : <section className="panel"><Empty icon="gift" title="No coupon yet"><p>Add a code above, and share it where your customers are.</p></Empty></section>}
    </>
  );
}
