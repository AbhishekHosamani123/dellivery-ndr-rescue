import { expect, it } from 'vitest';
import type { Details } from '../src/contacts.ts';
import type { ShopOrder } from '../src/orders.ts';
import { openShop } from './shop-in-memory.ts';

const asha: Details = { name: 'Asha Rao', email: null, phone: '919812345678', address: '12 MG Road', city: 'jaipur', pincode: '302001', offers: false };
const LINES = [{ id: 'linen-shirt', qty: 1, size: 'M' }];

it('takes no cash order from a city that pays first, but takes a paid one', () => {
  const { shop } = openShop();
  const order = (change = {}) => shop.checkout(LINES, 'asha', undefined, { ...asha, ...change });
  shop.changeProduct('linen-shirt', { stock: 9 });
  const early = order({ key: 'one' }) as ShopOrder;

  shop.setNoCash('Jaipur', true);
  expect(order()).toBe('Cash on delivery is not possible in Jaipur. Please choose “Pay now”.');
  expect(shop.products().find(({ id }) => id === 'linen-shirt')!.stock).toBe(8);
  expect(order({ paid: 'test' })).toMatchObject({ city: 'jaipur', paid: 'test' });
  expect(order({ city: 'Pune' })).toMatchObject({ city: 'Pune' });
  expect(order({ key: 'one' })).toMatchObject({ id: early.id }); // The same request again is still the same order.

  shop.setNoCash('Jaipur', false);
  expect(order()).toMatchObject({ status: 'new' });
});

it('does not tell people who only look about pages that they may not open', () => {
  const { shop } = openShop();
  shop.setShopPhone('919800000000');
  shop.setShopPhone('');
  const titles = (role: 'owner' | 'viewer') => shop.alerts({ id: role, role }).items.map(({ title }) => title);
  expect(titles('owner')).toContain('WhatsApp is not connected any more');
  expect(titles('viewer')).toEqual([]);
});
