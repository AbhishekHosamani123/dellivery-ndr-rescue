import { expect, test } from 'vitest';
import { withoutContacts } from '../src/privacy.ts';
import { may } from '../src/roles.ts';

const REAL = { id: 'SH-1', name: 'Kavya Rao', city: 'Pune', total: 799, sample: false, to: { phone: '9876512345', email: 'kavya@example.com', address: 'Flat 12, Rose Apartments' }, lines: [{ id: 'mug', name: 'Clay mug', qty: 1 }], notes: [{ name: 'Asha', text: 'Call 9876512345 first' }] };

test('a person who only looks sees the order, but not who made it', () => {
  const [order] = withoutContacts([REAL]) as (typeof REAL)[];
  expect(order).toMatchObject({ id: 'SH-1', name: 'Customer', city: 'Pune', total: 799, lines: [{ name: 'Clay mug' }], notes: [{ name: 'Asha', text: 'Call [PHONE] first' }] });
  expect(order).not.toHaveProperty('to');
});

test('a failed delivery keeps its shape, so that the page still works', () => {
  const seen = JSON.stringify(withoutContacts({
    event: { awb: 'DL1', customer: { name: 'Kavya Rao', phone: '9876512345', preferred_language: 'en' }, address: { line1: 'Flat 12, Rose Apartments', city: 'Pune', pincode: '411001' } },
    messages: [
      { sender: 'agent', text: 'Hello Kavya Rao, this is Dellivery about your Shopi order.' },
      { sender: 'customer', text: 'Flat 12, Rose Apartments, near City Hospital, 411001' },
      { sender: 'agent', text: 'I have Flat 12, Rose Apartments, near City Hospital. Is it right?' },
    ],
    notes: [{ name: 'Asha', text: 'kavya wants it tomorrow' }],
    decisions: [{ action: 'address', body: '{"line1":"Flat 12, Rose Apartments"}' }],
  }));
  expect(seen).toContain('"address":{"line1":"Hidden","city":"Pune"');
  expect(seen).toContain('this is Dellivery about your Shopi order');
  expect(seen).toContain('wants it tomorrow');
  for (const secret of ['Kavya', 'kavya', 'Rose', '9876512345', 'Flat 12', 'City Hospital']) expect(seen).not.toContain(secret);
});

test('invented orders stay as they are', () => {
  const sample = { ...REAL, sample: true };
  expect(withoutContacts(sample)).toEqual(sample);
});

test('a person who only looks cannot open what customers wrote', () => {
  for (const area of ['inbox', 'contacts', 'contacts.csv', 'orders.csv', 'activity', 'whatsapp', 'email', 'team']) expect(may('viewer', 'GET', `/${area}`), area).toBe(false);
  for (const area of ['orders', 'overview', 'shipments', 'customers', 'live']) expect(may('viewer', 'GET', `/${area}`), area).toBe(true);
  expect(may('viewer', 'PUT', '/team/guests')).toBe(false);
  expect(may('manager', 'PUT', '/team/guests')).toBe(false);
});

test('a person who only looks never gets a key to a chat or to saved details', () => {
  const who = '11111111-aaaa-4aaa-8aaa-111111111111';
  const seen = JSON.stringify(withoutContacts({ customer: who, chat: `0123456789abcdef-${who}`, people: [who, who], by: { [who]: 2 }, link: `customers/${who}` }));
  expect(seen).not.toContain(who);
  expect(new Set(seen.match(/hidden-\w+/g)).size).toBe(1);
});

test('names in lists of people are hidden, and the dates of a report stay', () => {
  const seen = withoutContacts({ days: { from: '2026-12-01', to: '2026-12-25' }, people: [{ id: '0123456789ab', name: 'Ravi Kumar', held: false, text: 'Hi Ravi, 10% off' }, { key: 'ab0123456789', name: 'Shopper AB01' }], product: { id: 'linen-shirt', name: 'White Linen Shirt' } });
  expect(seen).toEqual({ days: { from: '2026-12-01', to: '2026-12-25' }, people: [{ id: '0123456789ab', name: 'Customer', held: false, text: 'Hi •••, 10% off' }, { key: 'ab0123456789', name: 'Shopper AB01' }], product: { id: 'linen-shirt', name: 'White Linen Shirt' } });
});
