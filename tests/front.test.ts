import { describe, expect, it } from 'vitest';
import { priceCart, PRODUCTS, productById, setProducts, type CartLine } from '../src/catalogue.ts';
import { readDetails } from '../src/contacts.ts';
import { weekday } from '../src/dates.ts';
import type { ShopOrder } from '../src/orders.ts';
import { cityOf } from '../src/places.ts';
import { mayReturn, RETURN_DAYS } from '../src/returns.ts';
import { agreedText } from '../web/shop/agreed.ts';
import { needsSize, pieces, withQty, withSize } from '../web/shop/cart.ts';
import { canSend, DEMO, phoneText, problemWith } from '../web/shop/details.ts';
import { chipsOf, coloursOf, countWith, filtered, find, fromQuery, lookWith, NO_FILTER, picksFor, SORTS, suggest, suggestKinds, toQuery, type Filter, type Sort } from '../web/shop/find.ts';
import { fitOf, sizeFor } from '../web/shop/fit.ts';
import { FREE_FROM } from '../web/shop/names.ts';
import { arrival, daysTo, isPincode, keepPlace } from '../web/shop/places.ts';

const DAY = 86_400_000;
const products = PRODUCTS.map((product, index) => ({ ...product, stock: index === 0 ? 0 : 9, rating: index % 5, rank: index + 1 }));
const ids = (list: { id: string }[]) => list.map(({ id }) => id);
const filter = (part: Partial<Filter>) => ({ ...NO_FILTER, ...part });

describe('cart with sizes', () => {
  const cart: CartLine[] = [{ id: 'linen-shirt', qty: 1, size: 'M' }, { id: 'linen-shirt', qty: 2, size: 'L' }, { id: 'backpack', qty: 1 }];
  it('keeps two sizes of one product as two lines', () => {
    expect(withQty(withQty([], 'linen-shirt', 1, 'M'), 'linen-shirt', 1, 'L')).toEqual([{ id: 'linen-shirt', qty: 1, size: 'M' }, { id: 'linen-shirt', qty: 1, size: 'L' }]);
    expect([pieces(cart, 'linen-shirt'), pieces(cart, 'linen-shirt', 'L'), pieces(cart, 'red-tee')]).toEqual([3, 2, 0]);
  });
  it('still works for callers that do not know sizes', () => {
    expect(withQty(cart, 'linen-shirt', 3)[0]).toEqual({ id: 'linen-shirt', qty: 3, size: 'M' });
    expect(withQty(cart, 'linen-shirt', 0)).toEqual([{ id: 'backpack', qty: 1 }]);
    expect(withQty([], 'backpack', 1)).toEqual([{ id: 'backpack', qty: 1 }]);
  });
  it('joins lines when a size changes to one that is there already, with 5 pieces at most', () => {
    expect(withSize(cart, cart[0], 'L')).toEqual([{ id: 'linen-shirt', qty: 3, size: 'L' }, { id: 'backpack', qty: 1 }]);
    expect(withSize(cart, cart[0], 'S')[0]).toEqual({ id: 'linen-shirt', qty: 1, size: 'S' });
    const full = [{ id: 'red-tee', qty: 4, size: 'M' }, { id: 'red-tee', qty: 4, size: 'L' }];
    expect(withSize(full, full[0], 'L')).toEqual([{ id: 'red-tee', qty: 5, size: 'L' }]);
  });
  it('asks for a size only where there are sizes', () => expect([{ id: 'red-tee', qty: 1 }, { id: 'red-tee', qty: 1, size: 'M' }, { id: 'backpack', qty: 1 }].map(needsSize)).toEqual([true, false, false]));
  it('says the same limit for free delivery as the price rule', () => {
    const shipping = (price: number) => priceCart([{ id: 'x', qty: 1 }], [{ ...PRODUCTS[0], id: 'x', price }]).shipping;
    expect([shipping(FREE_FROM - 1) > 0, shipping(FREE_FROM)]).toEqual([true, 0]);
  });
});

describe('filters', () => {
  it('joins choices of one kind with "or", and different kinds with "and"', () => {
    const shown = filtered(products, filter({ kinds: ['shirt', 'jeans'], gender: 'men', max: 899 }));
    expect(ids(shown)).toEqual(['cotton-shirt', 'chambray-shirt', 'linen-shirt']);
    expect(ids(filtered(products, filter({ kinds: ['shirt', 'jeans'], gender: 'men', max: 899, stock: true })))).toEqual(['cotton-shirt', 'chambray-shirt']);
  });
  it('shows products for everyone to men and to women', () => {
    for (const gender of ['men', 'women']) expect(ids(filtered(products, filter({ gender })))).toContain('backpack');
  });
  it('finds colours by family, also when a product has two', () => {
    expect(coloursOf({ name: 'Black and White Striped Tee' })).toEqual(['Black', 'White']);
    expect(coloursOf({ name: 'Red Chain Bag', colour: 'Olive green' })).toEqual(['Green']);
    expect(coloursOf({ name: 'Textured Shirt' })).toEqual([]);
    expect(ids(filtered(products, filter({ colours: ['Pink'] })))).toEqual(['floral-dress', 'pink-bag']);
  });
  it('sorts by price, sales and stars', () => {
    const prices = filtered(products, filter({ sort: 'low', stock: true })).map(({ price }) => price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(filtered(products, filter({ sort: 'best', stock: true }))[0].rank).toBe(2);
    expect(filtered(products, filter({ sort: 'stars' }))[0].rating).toBe(4);
  });
  it('counts what a choice would leave', () => {
    const chosen = filter({ kinds: ['shirt'] });
    expect(countWith(products, chosen, { kinds: ['dress'] })).toBe(5);
    expect(countWith(products, chosen, { gender: 'women' })).toBe(0);
  });
  it('comes back the same from the address', () => {
    const chosen = filter({ kinds: ['shirt', 't-shirt'], gender: 'women', sizes: ['M'], colours: ['Many colours'], min: 500, max: 999, stars: 4, off: 40, stock: true, sort: 'low' });
    expect(fromQuery(toQuery(chosen))).toEqual(chosen);
    expect(toQuery(NO_FILTER)).toBe('');
  });
  it('ignores nonsense in the address', () => expect(fromQuery('kinds=x&gender=dog&min=-4&max=abc&sort=toString&colours=<b>')).toEqual(NO_FILTER));
  it('gives every filter in use a chip that removes only itself', () => {
    const chosen = filter({ kinds: ['shirt', 'jeans'], max: 999, stock: true });
    const chips = chipsOf(chosen);
    expect(chips.map(({ label }) => label)).toEqual(['Shirts', 'Denim', 'Under ₹1,000', 'In stock']);
    expect({ ...chosen, ...chips[0].without }).toEqual(filter({ kinds: ['jeans'], max: 999, stock: true }));
    expect(chipsOf(NO_FILTER)).toEqual([]);
  });
});

describe('search', () => {
  it('suggests while a word is still being typed', () => {
    expect(ids(suggest('cham', products))).toEqual(['chambray-shirt']);
    expect(ids(suggest('bla back', products))[0]).toBe('backpack');
    expect(suggestKinds('sho').map(({ label }) => label)).toEqual(['Denim', 'Sneakers', 'Loafers & Boots']);
    expect(suggest('zzz', products)).toEqual([]);
  });
  it('understands a whole wish, and falls back to the start of a word', () => {
    expect(ids(find("men's shirts under ₹600", products))).toEqual(['linen-shirt']);
    expect(ids(find('chamb', products))).toEqual(['chambray-shirt']);
    expect(find('  ', products)).toEqual([]);
  });
});

describe('picks', () => {
  it('shows products like the ones that were opened, without those', () => {
    const picks = picksFor(['floral-dress', 'red-bag'], products, 4);
    expect(picks[0].kind).toBe('dress');
    expect(ids(picks)).not.toContain('floral-dress');
    expect(picksFor([], products, 4)).toEqual([]);
  });
  it('builds a look from different places, and never puts jeans under a dress', () => {
    const look = lookWith(products.find(({ id }) => id === 'floral-dress')!, products, 6);
    expect(new Set(look.map(({ kind }) => kind)).size).toBe(look.length);
    expect(look.some(({ kind }) => ['jeans', 'shirt', 't-shirt', 'dress'].includes(kind))).toBe(false);
    expect(look.every(({ gender }) => gender !== 'men')).toBe(true);
    expect(lookWith(products.find(({ id }) => id === 'cotton-shirt')!, products, 6).some(({ kind }) => kind === 'jeans')).toBe(true);
  });
});

describe('places', () => {
  it('knows the big cities, and tells neighbours apart', () => {
    expect(['400013', '400601', '400703', '110001', '201301', '560001', '411001'].map(cityOf)).toEqual(['Mumbai', 'Thane', 'Navi Mumbai', 'Delhi', 'Noida', 'Bengaluru', 'Pune']);
    expect(cityOf('263601')).toBe('');
  });
  it('accepts real pincodes only', () => expect(['400013', '000013', '40001', '4000133', 'abcdef'].map(isPincode)).toEqual([true, false, false, false, false]));
  it('gives far places more time', () => {
    const last = ['400013', '560001', '263601', '793001'].map((pincode) => daysTo(pincode)[1]);
    expect(last).toEqual([...last].sort((a, b) => a - b));
    expect(new Set(last).size).toBe(4);
  });
  it('never promises a Sunday, and the first day is never after the last', () => {
    for (let day = 0; day < 14; day++) {
      for (const pincode of ['400013', '560001', '263601', '793001']) {
        const { from, to } = arrival(pincode, Date.parse('2026-12-25T12:00:00+05:30') + day * DAY);
        expect(weekday(from) * weekday(to)).toBeGreaterThan(0);
        expect(from < to).toBe(true);
      }
    }
  });
  it('keeps two addresses at most, the newest first', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((address) => ({ address, city: 'Pune', pincode: '411001' }));
    expect(keepPlace(keepPlace(keepPlace([], a), b), c)).toEqual([c, b]);
    expect(keepPlace([a, b], b)).toEqual([b, a]);
  });
});

describe('address form', () => {
  it('has a demo address that the shop accepts and that nobody can be written to', () => {
    const details = readDetails({ ...DEMO, offers: false });
    expect(details).toMatchObject({ email: null, city: cityOf(DEMO.pincode), offers: false });
    expect(typeof details !== 'string' && canSend(details) && phoneText(details.phone)).toBe(DEMO.phone);
    expect(Object.entries(DEMO).map(([field, typed]) => problemWith(field as keyof typeof DEMO, typed, false))).toEqual(['', '', '', '', '', '']);
  });
  it('says what is wrong with one field at a time', () => {
    expect(problemWith('phone', '12345', false)).toMatch(/10 digits/);
    expect(problemWith('pincode', '01100', false)).toMatch(/6 digits/);
    expect(problemWith('address', 'Pune', false)).toMatch(/house number/);
    expect(problemWith('name', ' ', false)).toMatch(/name/);
  });
  it('asks for an email address only when offers go there', () => expect([problemWith('email', '', false), problemWith('email', '', true)]).toEqual(['', expect.stringMatching(/email/)]));
});

describe('size help', () => {
  const shirt = fitOf({ kind: 'shirt', gender: 'men', group: 'clothing' });
  it('has a measure for every size of every product', () => {
    for (const product of PRODUCTS.filter(({ group }) => group !== 'accessories')) for (const { upTo } of fitOf(product).rows) expect(upTo).toBeGreaterThan(20);
  });
  it('finds the smallest size that is wide enough', () => expect([37, 38, 38.5, 60, 5].map((chest) => sizeFor(shirt, chest))).toEqual(['M', 'M', 'L', undefined, undefined]));
});

describe('sold out and paid', () => {
  it('lists what is sold out last, in every order and in every search', () => {
    for (const sort of Object.keys(SORTS) as Sort[]) expect(filtered(products, filter({ sort })).at(-1)!.id).toBe('linen-shirt');
    expect(find('shirts', products).at(-1)!.id).toBe('linen-shirt');
    expect(suggest('shir', products).at(-1)!.id).toBe('linen-shirt');
  });
  it('has no fee for cash when the order is paid online', () => {
    const [cash, online] = [false, true].map((paid) => priceCart([{ id: 'backpack', qty: 1 }], products, () => 0, paid));
    expect([online.codFee, cash.total - online.total]).toEqual([0, cash.codFee]);
  });
});

describe('returns', () => {
  const now = Date.parse('2026-12-25T12:00:00+05:30');
  const order = (status: ShopOrder['status'], days: number) => ({ status, history: [{ status: 'new' as const, at: 0 }, { status, at: now - days * DAY }] });
  it('are open for a week after the delivery', () => {
    expect([order('delivered', 1), order('delivered', RETURN_DAYS + 1), order('shipped', 1)].map((one) => mayReturn(one, now))).toEqual([true, false, false]);
  });
});

it('shows products that the merchant added', () => {
  setProducts([{ ...PRODUCTS[0], id: 'kurta', name: 'Yellow Kurta' }]);
  expect(productById('kurta')!.name).toBe('Yellow Kurta');
  setProducts([]);
});

describe('what the rescue chat agreed', () => {
  const nothing = { result: null, day: null, slot: null, online: false, address: null };
  it('names the new day and time', () => expect(agreedText({ ...nothing, result: 'again', day: '2026-12-26', slot: 'evening' })).toBe('New delivery: Sat 26 Dec, evening'));
  it('says that the parcel goes back, whatever was said before', () => expect(agreedText({ ...nothing, result: 'return', day: '2026-12-26' })).toBe('You cancelled this order, the parcel goes back'));
  it('adds the new address and the online payment', () => expect(agreedText({ ...nothing, result: 'again', online: true, address: '4, Lake Road' })).toBe('The courier comes again. New address: 4, Lake Road. You pay online now, nothing to pay at the door'));
  it('says nothing before there is an answer', () => expect(agreedText(nothing)).toBe(''));
});
