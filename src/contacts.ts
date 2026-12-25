/** What a shopper tells us about themself: at checkout, or under "Your details" in the shop. */

export interface Details {
  name: string;
  email: string | null;
  /** With the country code and without +, for example 919812345678. */
  phone: string | null;
  address: string | null;
  city: string;
  pincode: string | null;
  /** They ticked that they want offers. Without this they only hear about their own orders. */
  offers: boolean;
}
export interface Contact extends Details {
  /** The random number of their browser. It also joins their carts, views and orders. */
  who: string;
  /** When they opened the link in our first email, so we know that the address is theirs. Offers go only to confirmed addresses. */
  confirmed: number | null;
  at: number;
}

const text = (value: unknown, most: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** Checks what a shopper typed. Returns the problem as text. Everything but the name and the city may be empty. */
export function readDetails(input: Record<string, unknown>): Details | string {
  const name = text(input.name, 60);
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(name)) return 'Please type your name, with letters only.';
  const city = text(input.city, 40);
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(city)) return 'Please type your city.';
  const email = text(input.email, 100).toLowerCase();
  if (email && !/^[^\s@<>",;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return 'This email address does not look right.';
  const digits = text(input.phone, 20).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?=\d{10}$)/, '91');
  if (digits && !/^91[6-9]\d{9}$/.test(digits)) return 'Please type a mobile number with 10 digits.';
  const pincode = text(input.pincode, 6);
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) return 'A pincode has 6 digits.';
  return { name, city, email: email || null, phone: digits || null, address: text(input.address, 200) || null, pincode: pincode || null, offers: input.offers === true };
}

/** Made-up customers get contact details that cannot reach anyone, so the lists have something to show. */
export const sampleDetails = (name: string, city: string, id: string): Details => ({
  name, city, email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`, phone: `910000${id.replace(/\D/g, '').padStart(6, '0').slice(-6)}`, address: null, pincode: null, offers: true,
});
