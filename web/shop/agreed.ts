/** What the rescue chat reached, in words for the order page. */

import type { Agreed } from '../../src/orders';
import { dayName } from './places';

/** Empty while no day is agreed. */
export const newDay = ({ day, slot }: Agreed) => (day ? `${dayName(day)}${slot ? `, ${slot}` : ''}` : '');

export function agreedText(agreed: Agreed): string {
  const { result, day, online, address } = agreed;
  if (result === 'return') return 'You cancelled this order, the parcel goes back';
  return [
    result === 'again' && (day ? `New delivery: ${newDay(agreed)}` : 'The courier comes again'),
    address && `New address: ${address}`,
    online && 'You pay online now, nothing to pay at the door',
  ].filter(Boolean).join('. ');
}
