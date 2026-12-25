/** Steps from one amount to another. Each bar starts where the last one ended, so you see what adds and what takes away. */

import type { CSSProperties, ReactNode } from 'react';
import { rupees } from './ui';
import './money.css';

export const exact = (amount: number) => `${amount < 0 ? '−' : ''}${rupees(Math.abs(amount))}`;
export const signed = (amount: number) => `${amount > 0 ? '+' : ''}${exact(amount)}`;

export interface Fall { id: string; label: string; amount: number; /** An amount of its own, measured from zero. */ total?: boolean; note?: ReactNode }

/** With `costs`, amounts that go down are normal and not shown as bad news. */
export function Waterfall({ rows, label, costs }: { rows: Fall[]; label: string; costs?: boolean }) {
  let sum = 0;
  const bars = rows.map((row) => {
    const from = row.total ? 0 : sum;
    sum = from + row.amount;
    return { ...row, from, to: sum };
  });
  const low = Math.min(0, ...bars.map(({ to }) => to));
  const high = Math.max(1, ...bars.map(({ to }) => to));
  const at = (value: number) => `${((value - low) / (high - low)) * 100}%`;
  return (
    <ol className="mo-fall" aria-label={label} style={{ '--zero': at(0) } as CSSProperties}>
      {bars.map(({ id, label: name, amount, total, note, from, to }) => (
        <li key={id} className={total ? (amount < 0 ? 'total minus' : 'total') : amount < 0 ? (costs ? 'cost' : 'minus') : amount ? 'plus' : 'none'}>
          <span>{name}{note && <small>{note}</small>}</span>
          <i style={{ '--to': at(to) } as CSSProperties}><i style={{ left: at(Math.min(from, to)), width: `${(Math.abs(to - from) / (high - low)) * 100}%` }} /></i>
          <b>{total ? exact(amount) : signed(amount)}</b>
        </li>
      ))}
    </ol>
  );
}
