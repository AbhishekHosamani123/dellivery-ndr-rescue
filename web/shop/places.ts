/** How long a parcel usually takes, and the addresses that this browser keeps. The days are an estimate. */

import { istDate, weekday } from '../../src/dates';
import { cityOf } from '../../src/places';

export interface Place { address: string; city: string; pincode: string }

/** Parcels start here. */
export const STORE_CITY = 'Mumbai';

export const isPincode = (text: string) => /^[1-9]\d{5}$/.test(text);

/** The far north, the north-east, the islands and army post. */
const FAR = /^(18|19|744|78|79|9)/;

/** The fewest and the most days from the order to the door. */
export function daysTo(pincode: string): [number, number] {
  if (/^400/.test(pincode)) return [1, 3];
  if (FAR.test(pincode)) return [6, 10];
  return cityOf(pincode) ? [2, 5] : [4, 7];
}

/** The first and the last day it can arrive, in India's time. The courier does not come on Sundays. */
export function arrival(pincode: string, orderedAt: number): { from: string; to: string } {
  const [from, to] = daysTo(pincode).map((days) => istDate(orderedAt, weekday(istDate(orderedAt, days)) ? days : days + 1));
  return { from, to };
}
/** For example "Sat 26 Dec". */
export const dayName = (date: string) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).replace(',', '');
export function arrivalText(pincode: string, orderedAt: number): string {
  const { from, to } = arrival(pincode, orderedAt);
  return `${dayName(from)} to ${dayName(to)}`;
}

/** The newest address comes first, and one older one is kept. */
export const keepPlace = (places: Place[], place: Place) => [place, ...places.filter((one) => one.address !== place.address || one.pincode !== place.pincode)].slice(0, 2);
