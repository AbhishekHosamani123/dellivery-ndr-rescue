/** Small pieces that the product pages share. */

import { AT_RISK, HEALTHY, leftOf, type Part, type State, type Step, type Topic } from '../../src/product-rules';
import type { Tone } from './kit';
import { api } from './api';
import { useMe } from './me';
import { photoOf } from './photos';
import { Badge, Do, rupees } from './ui';
import './products.css';

export interface Review { id: number; product: string; name: string; stars: number; text: string; at: number; hidden: boolean; sample: boolean; answer: string | null }
export interface HealthRow { id: string; name: string; stock: number; score: number; state: State; parts: Part[]; step: Step | null }

export const Pic = ({ id, view, large }: { id: string; view?: number; large?: boolean }) => <img className={large ? 'pr-pic' : 'thumb'} src={photoOf(id, view, large ? 800 : 400)} alt="" width="44" height="44" loading="lazy" />;

export const Stars = ({ value }: { value: number }) => (
  <span className="pr-stars" role="img" aria-label={`${value.toFixed(value % 1 ? 1 : 0)} of 5 stars`}><i style={{ width: `${value * 20}%` }}>★★★★★</i>★★★★★</span>
);

/** What the merchant keeps of one sale. */
export function Left({ price, cost }: { price: number; cost: number }) {
  const { rupees: left, percent, thin } = leftOf({ price, cost });
  return <span className={`pr-left ${left <= 0 ? 'low' : thin ? 'pr-thin' : ''}`}>{left < 0 ? `−${rupees(-left)}` : rupees(left)}<small>{left <= 0 ? 'You lose money' : thin ? `Only ${percent}%` : `${percent}% of the price`}</small></span>;
}

export const STATE: Record<State, [label: string, tone: Tone, badge: string]> = { good: ['Healthy', 'good', 'delivered'], work: ['Needs work', 'warn', 'needs_ops'], risk: ['At risk', 'bad', 'failed'] };
export const StateBadge = ({ state }: { state: State }) => <Badge kind={STATE[state][2]}>{STATE[state][0]}</Badge>;

/** Does the next step, or opens the page where it is done. */
export function StepButton({ id, step, className = 'small strong', onDone }: { id: string; step: Step; className?: string; onDone: () => Promise<unknown> }) {
  const mayChange = useMe().can('PUT', '/products');
  if (!mayChange) return null;
  if (step.kind === 'text') return <a className={className} href={`#/products/writer/${id}`}>{step.label}</a>;
  if (step.kind === 'photo') return <a className={className} href={`#/products/${id}/edit`}>{step.label}</a>;
  const change = step.kind === 'off' ? { hidden: true } : { [step.kind]: step.then };
  return <Do className={className} action={async () => { await api(`ops/products/${id}`, 'PUT', { ...change, idea: true }); await onDone(); }} done="Done. You can undo it on the Ideas page.">{step.label}</Do>;
}

/** The same steps as the dial, so a colour means the same everywhere. */
export const toneOf = (score: number | null) => (score === null ? 'none' : score >= HEALTHY ? 'good' : score >= AT_RISK ? 'warn' : 'bad');

/** Every part of a score, with its reason. */
export const Parts = ({ parts }: { parts: Part[] }) => (
  <ul className="pr-parts">
    {parts.map(({ name, score, note }) => (
      <li key={name} className={toneOf(score)}>
        <b>{name}</b><span className="pr-bar"><i style={{ width: `${score ?? 0}%` }} /></span><em>{score ?? '–'}</em><small>{note}</small>
      </li>
    ))}
  </ul>
);

export const TOPIC: Record<Topic, string> = { size: 'the size', colour: 'the colour', fabric: 'the fabric', comfort: 'the comfort' };
export const SAMPLES = 'These figures include sample orders. You can hide them on the Overview.';
