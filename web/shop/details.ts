/** The rules of the address form. The server checks everything again with the same function. */

import { readDetails, type Details } from '../../src/contacts';

/** What the form holds while someone types. */
export type Typed = Record<'name' | 'phone' | 'email' | 'pincode' | 'city' | 'address', string>;
export type Field = keyof Typed;
export const NOTHING: Typed = { name: '', phone: '', email: '', pincode: '', city: '', address: '' };

/** Made up, so that nobody has to type their own details to try the shop. It has no email address, so no mail goes out. */
export const DEMO: Typed = { name: 'Asha Demo', phone: '90000 00000', email: '', pincode: '411001', city: 'Pune', address: '12, Test Lane, near the Demo Garden' };

const EMPTY: Typed = {
  name: 'Please type your name.', phone: 'The courier needs your mobile number.', email: 'Offers need your email address.',
  pincode: 'Please type your pincode.', city: 'Please type your city.', address: 'Please type your house number, street and area.',
};
/** The problem with one field, or an empty text. Only the email may be left out, unless offers go there. */
export function problemWith(field: Field, typed: string, offers: boolean): string {
  if (!typed.trim()) return field === 'email' && !offers ? '' : EMPTY[field];
  if (field === 'address') return typed.trim().length < 10 ? 'Please add the house number, street and area, so that the courier finds you.' : '';
  const checked = readDetails({ name: 'A', city: 'A', [field]: typed });
  return typeof checked === 'string' ? checked : '';
}

/** 919000000000 is shown as 90000 00000. */
export const phoneText = (phone: string | null) => (phone ? `${phone.slice(2, 7)} ${phone.slice(7)}` : '');
export const typedFrom = ({ name, phone, email, pincode, city, address }: Details): Typed =>
  ({ name, phone: phoneText(phone), email: email ?? '', pincode: pincode ?? '', city, address: address ?? '' });

/** A parcel needs all of these. */
export const canSend = (details: Details | null): details is Details => !!(details?.phone && details.address && details.pincode);
