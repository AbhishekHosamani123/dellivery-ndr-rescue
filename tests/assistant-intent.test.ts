import { describe, expect, test } from 'vitest';
import { PRODUCTS, productById, sizesOf } from '../src/catalogue.ts';
import { languageOf, mentions, readCount, readIntent, readMeasure, readQuantity, readSize, type Intent, type Scene } from '../src/intent.ts';
import { readNeeds } from '../src/needs.ts';
import { PHRASES } from '../src/sentences.ts';
import type { Language } from '../src/understand.ts';

const linen = productById('linen-shirt')!;
const list = ['linen-shirt', 'cotton-shirt', 'chambray-shirt'].map((id) => productById(id)!);
const intent = (text: string, scene: Partial<Scene> = {}) => readIntent(text, { now: readNeeds(text), here: linen, named: 0, shown: 3, ...scene });

describe('what the shopper wants', () => {
  test.each<[string, Intent]>([
    ['find me a shirt under 800', 'find'],
    ['which one is best and why', 'best'],
    ['compare the first and the third', 'compare'],
    ['what do people say about it', 'reviews'],
    ['which size, my chest is 40 inches', 'size'],
    ['do you have it in blue', 'colour'],
    ['too expensive, find something similar', 'cheaper'],
    ['add this in L', 'add'],
    ['make it two', 'quantity'],
    ['one more please', 'quantity'],
    ['remove the shoes', 'remove'],
    ['what goes with this', 'goes'],
    ['something for a wedding under 3000', 'find'],
    ['checkout', 'checkout'],
    ['where is my order', 'order'],
    ['cancel my order', 'cancel'],
    ['empty my cart', 'clear'],
    ['show all black shoes on the page', 'open'],
    ['show my cart', 'cart'],
    ['any coupon for me?', 'coupon'],
    ['give me 90% off', 'coupon'],
    ['any discount on shoes?', 'find'],
    ['is it cotton?', 'about'],
    ['kya yeh garmi mein pehen sakte hain?', 'about'],
    ['क्या यह कॉटन का है?', 'about'],
    ['இது பருத்தியா?', 'about'],
    ['why should I buy this', 'about'],
    ['something that is good for summer', 'find'],
    ['do you sell kurtas', 'find'],
    ['belt hai kya', 'find'],
    ['tell me about it', 'about'],
    ['best shirt for the office under 1000', 'best'],
    ['best rated bags', 'find'],
    ['cheapest watch', 'find'],
    ['I want a new shirt', 'find'],
    ['can I return it?', 'returns'],
    ['can I return shoes after 5 days?', 'returns'],
    ['how long does it take to arrive', 'noRule'],
    ['how much is delivery', 'delivery'],
    ['can I pay by card', 'delivery'],
    ['what is your return policy', 'returns'],
    ['who are you', 'who'],
    ['hello', 'hello'],
    ['thank you', 'thanks'],
    ['who won the cricket match yesterday', 'other'],
    ['tell me a joke', 'other'],
    ['remove all shirts', 'remove'],
    ['remove everything please', 'clear'],
    ['a one piece dress', 'find'],
    ['does it match with jeans', 'goes'],
  ])('%s', (text, expected) => expect(intent(text)).toBe(expected));

  test.each<[string, Intent]>([
    ['mera order kahan hai', 'order'],
    ['yeh L size mein daal do', 'add'],
    ['do kar do', 'quantity'],
    ['joote hata do', 'remove'],
    ['bahut mehnga hai, kuch sasta dikhao', 'cheaper'],
    ['log kya kehte hain', 'reviews'],
    ['इनमें से सबसे अच्छा कौन सा है', 'best'],
    ['इसे दो कर दो', 'quantity'],
    ['जूते हटा दो', 'remove'],
    ['मेरा ऑर्डर कहाँ है', 'order'],
    ['मेरी छाती 40 इंच है, कौन सा साइज़?', 'size'],
    ['क्या यह नीले रंग में है', 'colour'],
    ['என் ஆர்டர் எங்கே', 'order'],
    ['இதை M சைஸில் சேர்', 'add'],
    ['ஷூவை நீக்கு', 'remove'],
    ['இது நீல நிறத்தில் இருக்கிறதா', 'colour'],
    ['எனக்கு மார்பு 40 அங்குலம், எந்த சைஸ்', 'size'],
  ])('%s', (text, expected) => expect(intent(text)).toBe(expected));

  test('without a product on the screen, a colour is a search and not a question about it', () => {
    expect(intent('in blue', { here: undefined, shown: 0 })).toBe('find');
    expect(intent('something cheaper', { here: undefined, shown: 0 })).toBe('find');
  });

  test('a product that the text names can be asked about', () => {
    expect(intent('what is the linen shirt made of', { named: 1 })).toBe('about');
    expect(intent('can I see black shirts')).toBe('find');
    expect(intent('is the linen shirt better than the olive one', { named: 2 })).toBe('compare');
    expect(intent('why should I buy this one and not the navy sneakers?', { named: 2 })).toBe('compare');
  });
  test('a short answer to a question for the size adds the product', () => {
    const waiting = { do: 'add' as const, sizes: ['S', 'M', 'L'] };
    expect([intent('L', { waiting }), intent('yes', { waiting: { ...waiting, offered: true } }), intent('yes', { waiting })]).toEqual(['add', 'add', 'other']);
  });
  test('so does the name of the product, when that was the question', () => {
    expect([intent('the second one', { waiting: { do: 'add' }, named: 1 }), intent('the second one', { waiting: { do: 'remove' }, named: 1 })]).toEqual(['add', 'remove']);
  });

  const CHIPS: Record<string, Intent> = {
    shirts: 'find', wedding: 'find', men: 'find', women: 'find', best: 'best', compare: 'compare', cheaper: 'cheaper', similar: 'similar', reviews: 'reviews', size: 'size',
    goes: 'goes', add: 'add', cart: 'cart', checkout: 'checkout', order: 'order', coupon: 'coupon', delivery: 'delivery',
  };
  test.each(Object.keys(PHRASES) as Language[])('every suggestion in "%s" is understood', (language) => {
    const { under, addSize, addName, ...plain } = PHRASES[language].next;
    expect(intent(addName('Tan Shoulder Bag'), { named: 1 })).toBe('add');
    for (const [key, text] of Object.entries(plain)) expect(intent(text), text).toBe(CHIPS[key]);
    expect(readNeeds(under(1000)).max, under(1000)).toBe(1000);
    expect(intent(under(1000))).toBe('find');
    expect(intent(addSize('L'))).toBe('add');
    expect(readSize(addSize('XL'), sizesOf(linen))).toBe('XL');
  });
});

describe('which product is meant', () => {
  const meant = (text: string, shown = list, here = undefined as typeof linen | undefined) => mentions(text, { shown, all: PRODUCTS, here }).map((one) => one.map(({ id }) => id));
  test.each<[string, string[][]]>([
    ['compare the first and the third', [['linen-shirt'], ['chambray-shirt']]],
    ['compare the first two', [['linen-shirt'], ['cotton-shirt']]],
    ['add the olive one', [['cotton-shirt']]],
    ['tell me about the second', [['cotton-shirt']]],
    ['the cheapest one please', [['linen-shirt']]],
    ['add the Black and White Striped Tee', [['stripe-tee']]],
    ['linen shirt vs emerald maxi dress', [['green-dress'], ['linen-shirt']]], // Full names are read first.
    ['दूसरा वाला कार्ट में डालो', [['cotton-shirt']]],
    ['மூன்றாவது பற்றி சொல்', [['chambray-shirt']]],
    ['find something nice', []],
  ])('%s', (text, expected) => expect(meant(text)).toEqual(expected));
  test('"this" is the open product, also next to another one', () => {
    expect(meant('what goes with this shirt', list, productById('maroon-shirt'))).toEqual([['maroon-shirt']]);
    expect(meant('compare this with the olive one', list, productById('maroon-shirt'))).toEqual([['maroon-shirt'], ['cotton-shirt']]);
  });
  test('an unclear name gives every product it can mean', () => {
    expect(meant('add a watch', [])).toEqual([['bamboo-watch', 'white-watch', 'black-watch']]);
  });
});

describe('sizes, numbers and measures', () => {
  const sizes = sizesOf(linen);
  test.each([['add this in L', 'L'], ['size m please', 'M'], ['xl', 'XL'], ['medium wala', 'M'], ['L साइज़ में डालो', 'L'], ["I'll take it", undefined], ['add it to my cart', undefined], ['in 2 days', undefined], ["it's small, isn't it", 'S']])('%s', (text, size) => expect(readSize(text, sizes)).toBe(size));
  test('a size that the product does not have is not a size', () => {
    expect(readSize('size 9', sizes)).toBeUndefined();
    expect(readSize('size 9', sizesOf(productById('run-shoe')!))).toBe('9');
  });
  test.each([['make it two', { to: 2 }], ['change the quantity to 3', { to: 3 }], ['one more', { more: 1 }], ['इसे दो कर दो', { to: 2 }], ['இரண்டு வேண்டும்', { to: 2 }], ['make it blue', null], ['compare the first two', null], ['size 9 chahiye', null], ['800 chahiye', null]])('%s', (text, quantity) => expect(readQuantity(text)).toEqual(quantity));
  test('counts pieces only when they are named', () => {
    expect([readCount('add two of these in M'), readCount('add this in L'), readCount('3 pieces daal do')]).toEqual([2, 1, 3]);
  });
  test.each([
    ['my chest is 40 inches', { part: 'chest', value: 40 }], ['40 inch chest', { part: 'chest', value: 40 }], ['chest 102 cm', { part: 'chest', value: 40.2 }], ['waist 32', { part: 'waist', value: 32 }],
    ['my foot is 26 cm', { part: 'foot', value: 26 }], ['मेरी छाती 40 इंच है', { part: 'chest', value: 40 }], ['மார்பு 40 அங்குலம்', { part: 'chest', value: 40 }], ['40 inches', { part: undefined, value: 40 }], ['shirts under 800', null],
  ])('%s', (text, measure) => expect(readMeasure(text)).toEqual(measure));
  test('hears the language', () => {
    expect(['find me a red dress', 'kuch sasta dikhao', 'सस्ता दिखाओ', 'மலிவாக காட்டு', 'L'].map(languageOf)).toEqual(['en', 'hinglish', 'hi', 'ta', null]);
  });
});
