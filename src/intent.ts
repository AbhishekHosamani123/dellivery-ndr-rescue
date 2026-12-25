/** Hears what a shopper wants to do and which products they mean, with rules only: English, Hinglish, Hindi and Tamil. */

import { COMMON, type Product, type SizeGuide } from './catalogue.ts';
import { fits, has, hasColour, isWish, notSold, plain, readNeeds, said, wordsOf, type Needs } from './needs.ts';
import { detectLanguage, type Language } from './understand.ts';

export type Intent =
  | 'add' | 'remove' | 'quantity' | 'clear' | 'cart' | 'checkout' | 'order' | 'cancel' | 'coupon'
  | 'find' | 'open' | 'best' | 'compare' | 'about' | 'reviews' | 'size' | 'goes' | 'cheaper' | 'similar' | 'colour'
  | 'delivery' | 'returns' | 'noRule' | 'hello' | 'thanks' | 'who' | 'other';

const HINGLISH = /\b(?:dikhao|dikha|batao|bataiye|sasta|saste|sasti|mehnga|mehngi|shaadi|shadi|liye|wala|wali|tak|kuch|koi|aur|ise|isko|iske|iska|daalo|dalo|daal|accha|acchi|achha|kaunsa|kaunsi|kaisa|kaisi|kitna|kitne|sabse|mera|meri|mere|dedo|pehla|pehle|doosra|dusra|hatao|hata|kahan|kaala|kala|neela|laal|safed|joote|joota|kapde|yeh|namaste|shukriya|dhanyavaad)\b/i;
/** Null when the text does not say, as with "L" or "checkout". */
export function languageOf(text: string): Language | null {
  const found = detectLanguage(text);
  return found === 'hi' || found === 'ta' || !HINGLISH.test(text) ? found : 'hinglish';
}

const HEARD = {
  cancel: said('cancel (?:my |the |this )?(?:order|it)|order cancel', 'ऑर्डर (?:को )?(?:कैंसल|रद्द)|ஆர்டரை? (?:ரத்து|கேன்சல்)'),
  clear: said('(?:clear|empty) (?:my |the |whole |entire )*(?:cart|basket)|(?:remove|delete) (?:everything|all(?: (?:items|products|of (?:them|it)))?)(?= ?(?:$|[.,]|please|from))|cart khaa?li|sab (?:kuch )?hata(?:o| do)?', 'कार्ट खाली|सब (?:कुछ )?हटा|கார்ட்டைக்? காலி|எல்லாவற்றையும் நீக்கு'),
  remove: said('remove|delete|take (?:it |this |that |the [\\w -]+ )out|hata(?:o| do| dijiye| dena)|nikaa?l(?:o| do| dijiye)', 'हटा|निकाल|நீக்க|நீக்கு|எடுத்துவிடு'),
  checkout: said('check ?out|place (?:my |the |an )?order|pay now|proceed|buy (?:them|all|everything)|ready to (?:buy|order|pay)|(?:complete|finish|confirm) (?:my |the )?order|order (?:now|karo|kar do|kar dijiye|karna hai)', 'चेक ?आउट|ऑर्डर कर|செக் ?அவுட்|ஆர்டர் (?:செய்|பண்ண)'),
  order: said("(?:my|mera|meri|mere) (?:last |latest |recent )?(?:orders?|parcel|package|shipment|delivery)(?! (?:charges?|cost|fee))|orders? (?:status|kahan|kaha|kab)|track(?:ing)?|where(?:'?s| is| are) (?:my|the) (?:stuff|things|items)|when will (?:it|they|my [\\w ]+) (?:arrive|come|reach|be delivered)", 'ऑर्डर|पार्सल|ट्रैक|டிராக்|ஆர்டர்|பார்சல்'),
  compare: said('compar(?:e|ison)|versus|vs|difference|side by side|tulna|fark', 'तुलना|फर्क|अंतर|ஒப்பிட|வித்தியாச'),
  add: said("add|(?:put|drop) (?:it|this|that|these|them|the [\\w -]+|one|two) in|i'?ll (?:take|have|buy)|i will (?:take|buy)|(?:buy|order|get me|give me|take|i want) (?:it|this|that|these|them)|buy now|(?:cart|basket) (?:me|mein) (?:daal|dal|rakh)\\w*|daa?l (?:do|dijiye|dena)|daalo|dalo|le (?:lo|lunga|lungi|leta hoon|leti hoon)|khareed (?:lo|lunga|lungi)|(?:yeh?|yahi) (?:de do|chahiye)", 'कार्ट में (?:डाल|रख)|डाल (?:दो|दीजिए)|डालो|जोड़|ले (?:लूंगा|लूंगी|लो)|(?:यह|यही) चाहिए|சேர்|கார்ட்டில் போட|இதை வாங்|இது வேண்டும்'),
  coupon: said("coupons?|promo|voucher|discounts?|(?:any|my|special|today'?s|koi) offers?|offers? (?:hai|for me)|\\d+ ?% off|(?:daam |price )?kam kar(?:o| do)|negotiate|bargain", 'कूपन|छूट|ऑफर|डिस्काउंट|दाम कम|கூப்பன்|தள்ளுபடி|ஆஃபர்|சலுகை'),
  open: said('open|go to|take me to|filter|(?:show|see|list) all', 'खोल|सभी दिखा|सारे दिखा|திற|எல்லாம் காட்டு'),
  cart: said("(?:my|the|show|view|open|see|mera) (?:my |the )?(?:cart|basket)|cart(?: mein| me)? (?:dikhao|kya)|what(?:'?s| is) in (?:my|the) (?:cart|basket)|(?:my|the) (?:total|bill)|total kitna", 'कार्ट|கார்ட்'),
  size: said("(?:which|what|right|correct|my|kaun ?sa|mera) size|size (?:guide|chart|help|kya|kaun ?sa|for me|do i|should i|hoga)|(?:will|does|would) (?:it|this|these|they) fit|fits? me|true to size|naap", 'साइज|नाप|फिट|சைஸ்|அளவு|ஃபிட்'),
  reviews: said('reviews?|ratings?|feedback|what (?:do|are|did) (?:people|customers|others|buyers|shoppers|they) (?:say|saying|think)|people (?:say|think|like)|(?:kehte|bolte) hain', 'रिव्यू|रेटिंग|(?:कहते|बोलते) हैं|கருத்து|ரிவியூ|ரேட்டிங்|சொல்கிறார்கள்'),
  goes: said('goes? (?:well |good )?with|to go with|match(?:es)? (?:with|this|it|that|these|my)|matching|pairs?(?: well)? with|(?:wear|style|combine)(?: it| this| these)? with|style (?:it|this)|complete (?:the|my) (?:look|outfit)|(?:iske|is ke|uske) saath', '(?:इसके|इस के|उसके) साथ|मैच|இதோடு|இதனுடன்|உடன் (?:எது|என்ன)|மேட்ச்'),
  cheaper: said('expensive|costly|pricey|cheaper|lower price|mehng[ai]|sast[aei]|over (?:my )?budget|costs? too much', 'महंग|सस्त|விலை (?:அதிக|ஜாஸ்தி)|மலிவ|குறைந்த விலை'),
  similar: said('similar|like (?:this|it|that)|same (?:type|kind|style)|something else|(?:others?|more|different) (?:options?|ones?|products?|designs?)|others|(?:show|see) (?:me )?more|more|ais[ae] hi|(?:aur|doosra|dusra) (?:dikhao|kuch|batao)|kuch aur', '(?:और|दूसरा|दूसरे) (?:दिखा|कुछ)|कुछ और|ऐसा ही|ऐसे ही|வேறு|வேற|இது (?:போல|மாதிரி)|இன்னும் காட்டு'),
  best: said("best|better|recommend(?:ation)?|suggest(?:ion)?|which (?:one )?(?:should|would|do you|is)|which one|your (?:choice|pick|favou?rite)|help me (?:choose|decide|pick)|sabse (?:accha|acchi|achha|badhiya)|kaun ?s[ai] (?:lu|loon|lun|lena|accha|best|better|sahi)", 'सबसे (?:अच्छ|बढ़िया|बेहतर)|कौन ?स[ाी] (?:लूं|लें|अच्छ|बेहतर|सही)|எது (?:சிறந்த|நல்ல|பெஸ்ட்|வாங்க)|சிறந்த'),
  about: said("about (?:it|this|that|the)|details?|describe|(?:is|are|does|do|can|will) (?:it|this|that|these|they)|can i|why (?:should|buy)|(?:good|ok|okay) for|what (?:colou?r|material|fabric|is (?:it|this|that|the))|material|fabric|made of|drawbacks?|in stock|available|quality|worth it|iske baare|kapda|kais[ai] hai", 'के बारे में|कपड़ा|मटीरियल|कैस[ाी] है|பற்றி|துணி|எப்படி இருக்க|தரம்'),
  returns: said('returns?|(?:send|give) (?:it |this |them |something )?back|exchange|refund|replace(?:ment)?|wapas|vapas', 'रिटर्न|वापस|बदल|रिफंड|ரிட்டர்ன்|திருப்பி|ரீஃபண்ட்'),
  noRule: said('warranty|guarantee|how (?:long|many days) (?:does|do|will|to|until|for)|how soon|delivery time|kitne din|kab tak', 'वारंटी|कितने दिन|कब तक|வாரண்டி|எத்தனை நாள்'),
  delivery: said('deliver(?:y|ed)?|shipping|cod|cash|upi|gpay|phonepe|paytm|cards?|pay(?:ment)?', 'डिलीवरी|पेमेंट|भुगतान|नकद|டெலிவரி|பணம்|கட்டண'),
  who: said('who are you|what are you|are you (?:a |an )?(?:real|human|person|bot|robot|ai|machine)|your name|what can you do|how (?:can|do) you help|help|kaun ho|(?:aap|tum) kaun', '(?:आप|तुम) कौन|मदद|நீ(?:ங்கள்)? யார்|உதவி'),
  hello: said('hi+|hello|hey+|namaste|namaskar|vanakkam|good (?:morning|afternoon|evening)', 'नमस्ते|नमस्कार|हैलो|வணக்கம்|ஹலோ'),
  thanks: said("thanks?|thank you|shukriya|dhanyavaa?d|bye|goodbye|that'?s all|nothing else|great|perfect|nice|ok(?:ay)?|cool", 'धन्यवाद|शुक्रिया|நன்றி'),
};
const WHY = said('why|should i|worth|kyu?n|kya mujhe', 'क्यों|क्या मुझे|ஏன்');
const SOMETHING = said('something|anything|kuch', 'कुछ|ஏதாவது|ஏதேனும்');
const YES = said('yes|yeah|yep|sure|ok(?:ay)?|haa?n|ji|theek', 'हां|जी|ठीक|ஆம்|ஆமா|சரி');
const THIS = said('it|this|that|these|those|them|iska|isko|iske|ise|yeh?|yahi|uska|usko|is(?= (?:size|shirt|dress|bag|watch|jacket|rang|colou?r))', 'इस|यह|यही|ये|उस|वह|இது|இதை|இதோ|இதன|இதற்கு|இந்த|அது|அதை|அந்த');

const BODY_PARTS: [SizeGuide['measure'], string, string][] = [
  ['chest', 'chest|bust|seena', 'छाती|सीना|மார்பு'], ['waist', 'waist|kamar', 'कमर|இடுப்பு'], ['foot', 'foot(?: length)?|feet|pair ki lambai', 'पैर|पंजा|பாத|கால்'],
];
const INCHES = /^(?:inch|in|"|इंच|அங்குல|இன்ச்)/;
/** "My chest is 40 inches" or "26 cm foot". Without a word for the body, `part` is missing. The value is in the guide's unit. */
export function readMeasure(sentence: string): { part?: SizeGuide['measure']; value: number } | null {
  const text = plain(sentence);
  const unit = '(cm|centimet(?:er|re)s?|सेमी|செமீ|inch(?:es)?|"|इंच|அங்குல[\\p{L}\\p{M}]*|இன்ச்)';
  const number = '(\\d{2,3}(?:\\.\\d+)?)';
  const found = BODY_PARTS.map(([part, latin, other]) => ({ part, at: text.match(new RegExp(`(?:${latin}|${other})[^\\d]{0,25}${number}\\s*${unit}?|${number}\\s*${unit}?[^\\d]{0,12}(?:${latin}|${other})`, 'iu')) })).find(({ at }) => at);
  const at = found?.at ?? text.match(new RegExp(`()()${number}\\s*${unit}`, 'iu'));
  if (!at) return null;
  const value = Number(at[1] || at[3]);
  const said = at[2] || at[4] || '';
  const inches = said ? INCHES.test(said) : found?.part !== 'foot' && value <= 60;
  if (found?.part === 'foot') return { part: 'foot', value: inches ? Math.round(value * 25.4) / 10 : value };
  return { part: found?.part, value: inches ? value : Math.round((value / 2.54) * 10) / 10 };
}

/** The size that the text names, when the product has it. Reads the shopper's own capitals: "add it in L", "M", "size 9". */
export function readSize(sentence: string, sizes: string[]): string | undefined {
  const text = sentence.normalize('NFC').replace(/\bextra[ -]large\b/gi, 'XL').replace(/\b2xl\b/gi, 'XXL').replace(/\bsmall\b|स्मॉल|ஸ்மால்/gi, 'S').replace(/\bmedium\b|मीडियम|மீடியம்/gi, 'M').replace(/\blarge\b|लार्ज|லார்ஜ்/gi, 'L');
  const one = '(xxl|xl|[sml]|\\d{1,2})';
  const found = text.match(new RegExp(`(?:\\b(?:size|in)|साइज़?|சைஸ்)\\s*${one}(?![\\w])`, 'iu'))?.[1]
    ?? text.match(new RegExp(`(?:^|[^\\w])${one}\\s*(?:size|mein|me|साइज|में|சைஸ்)`, 'iu'))?.[1]
    ?? text.match(new RegExp(`^\\W*${one}\\W*$`, 'i'))?.[1]
    ?? text.match(/(?:^|[^\w'’])(XXL|XL|[SML])(?![\w'’])/)?.[1];
  return found && sizes.includes(found.toUpperCase()) ? found.toUpperCase() : undefined;
}

const NUMBERS: [number, string][] = [[1, 'one|ek|एक|ஒன்று|ஒரு'], [2, 'two|do|दो|இரண்டு|ரெண்டு'], [3, 'three|teen|तीन|மூன்று|மூணு'], [4, 'four|chaa?r|चार|நான்கு|நாலு'], [5, 'five|paanch|पांच|ஐந்து|அஞ்சு']];
const toNumber = (word: string) => NUMBERS.find(([, words]) => new RegExp(`^(?:${words})$`).test(word))?.[0] ?? Number(word);
const COUNT = `(\\d{1,2}|${NUMBERS.map(([, words]) => words).join('|')})`;
const SET = [
  new RegExp(`\\b(?:make|change|set|update|keep) (?:it|that|this|them|the [\\w -]+?|quantity|qty)(?: quantity| qty)?(?: to| as)? ${COUNT}(?=$|[^\\w])`, 'iu'),
  new RegExp(`\\b(?:quantity|qty)(?: to| is|:)? ${COUNT}(?=$|[^\\w])`, 'iu'),
  new RegExp(`(?:^|[^\\p{L}\\p{M}\\d])${COUNT} (?:kar do|karo|kar dijiye|pieces?|pcs|of (?:them|these|those|it|this)|chahiye|कर दो|कर दीजिए|करो|पीस|चाहिए|ஆக்கு|ஆக மாற்று|பீஸ்|வேண்டும்)`, 'iu'),
];
const ONE_MORE = said('one more|another (?:one|piece)|ek aur', 'एक और|இன்னொன்று|இன்னும் ஒன்று');
/** "Make it two" sets the number, "one more" adds to it. */
export function readQuantity(sentence: string): { to?: number; more?: number } | null {
  const text = plain(sentence).replace(/(?:size|साइज|சைஸ்) ?\d+|\d+ ?(?:size|साइज|சைஸ்)/g, ' ');
  if (has(ONE_MORE, text) && !/show|dikha|दिखा|காட்டு/.test(text)) return { more: 1 };
  const found = SET.map((pattern) => text.match(pattern)?.[1]).find(Boolean);
  return found ? { to: toNumber(found) } : null;
}
/** How many pieces to add: "add two of these". */
export const readCount = (sentence: string): number => {
  const text = plain(sentence);
  const found = SET[2].exec(text)?.[1] ?? text.match(new RegExp(`\\b(?:add|take|buy|get|put)(?: me)? ${COUNT}(?=$|[^\\w])`, 'iu'))?.[1];
  return found && found !== 'do' ? toNumber(found) : 1;
};

const ORDINALS = [
  said('first|1st|pehl[aei]|(?:number|no\\.?|option) ?(?:1|one)', 'पहल[ाीे]|முதலாவது|முதல்'),
  said('second|2nd|doosr[aei]|dusr[aei]|(?:number|no\\.?|option) ?(?:2|two)', 'दूसर[ाीे]|இரண்டாவது'),
  said('third|3rd|teesr[aei]|tisr[aei]|(?:number|no\\.?|option) ?(?:3|three)', 'तीसर[ाीे]|மூன்றாவது'),
  said('fourth|4th|chauth[aei]|(?:number|no\\.?|option) ?(?:4|four)', 'चौथ[ाीे]|நான்காவது|நாலாவது'),
];
const FIRST_TWO = said('(?:first|top) (?:two|2)|both|pehle (?:do|2)|dono', 'पहले (?:दो|2)|दोनों|முதல் (?:இரண்ட|2)|இரண்டையும்');
const FIRST_THREE = said('(?:first|top|all) (?:three|3)|all of them|them all|pehle (?:teen|3)|teeno', 'पहले (?:तीन|3)|तीनों|முதல் (?:மூன்ற|3)|மூன்றையும்');
const LAST = said('last(?: one)?|aa?khri', 'आखिरी|கடைசி');
const CHEAPEST = said('(?:the )?cheap(?:er|est)(?: one)?|sast[ai] wal[ai]|sabse sast[ai]', 'सबसे सस्त[ाी]|सस्त[ाी] वाल[ाी]|மலிவானது');
const PARTS = /(?:^|\s)(?:and|or|vs\.?|versus|with|aur|ya|और|या|மற்றும்|அல்லது)(?=\s|$)|[,&+/]/iu;

/**
 * For each thing that the text names, the products it can mean: one when it is clear, several when it is not.
 * `shown` is the last list on the screen, for "the second one". `here` is what "this" means now.
 */
export function mentions<P extends Product>(sentence: string, { shown, all, here }: { shown: P[]; all: P[]; here?: P }): P[][] {
  let text = plain(sentence);
  const found: P[][] = [];
  const take = (pattern: RegExp, products: (P | undefined)[]) => {
    const known = products.filter((one) => one !== undefined);
    if (!known.length || !has(pattern, text)) return;
    text = text.replace(pattern, ' ');
    found.push(...known.map((one) => [one]));
  };
  for (const product of [...new Set([...shown, ...all])].sort((a, b) => b.name.length - a.name.length)) {
    take(new RegExp(`\\b${product.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('[^a-z0-9]+')}\\b`, 'gi'), [product]);
  }
  if (shown.length > 2) take(FIRST_THREE, shown.slice(0, 3));
  if (shown.length > 1) take(FIRST_TWO, shown.slice(0, 2));
  ORDINALS.forEach((pattern, i) => take(pattern, [shown[i]]));
  if (shown.length > 1) {
    take(LAST, [shown.at(-1)]);
    take(CHEAPEST, [shown.reduce((a, b) => (b.price < a.price ? b : a))]);
  }

  for (const part of text.replace(/\bblack (?:and|&) white\b/g, 'black white').split(PARTS)) {
    const { kinds, group, narrow, gender, colours, materials, words = [] } = readNeeds(part);
    const look: Needs = { kinds, group, narrow, gender, colours, materials };
    const matches = ({ name }: Product) => wordsOf(name).filter((word) => !COMMON.includes(word) && words.includes(word)).length;
    if (here && has(THIS, part) && (fits(here, look) || !(kinds || group))) { // "It in blue" is still about it, also when it is white.
      found.push([here]);
      continue;
    }
    for (const pool of [shown, all]) {
      const fitting = pool.filter((product) => fits(product, look));
      const most = Math.max(0, ...fitting.map(matches));
      if (!fitting.length || (!most && !isWish(look))) continue;
      found.push(fitting.filter((product) => matches(product) === most));
      break;
    }
  }
  return found;
}

/** What the conversation is about, so that short answers such as "L" or "in blue" are understood. */
export interface Scene {
  now: Needs;
  /** The product that the text names, or else the one that "this" means. */
  here?: Product;
  /** How many products the text itself names. */
  named: number;
  /** How many products the last answer showed. */
  shown: number;
  /** The last answer asked something: which size, or which product. */
  waiting?: { do: 'add' | 'remove'; sizes?: string[]; offered?: boolean };
}

export function readIntent(sentence: string, { now, here, named, shown, waiting }: Scene): Intent {
  const text = plain(sentence);
  const hears = (...intents: (keyof typeof HEARD)[]) => intents.find((intent) => has(HEARD[intent], text));
  const wishes = isWish(now);
  const thing = now.kinds ?? now.group;

  const short = text.length < 25;
  if (waiting && (waiting.sizes ? readSize(sentence, waiting.sizes) || (waiting.offered && short && has(YES, text)) : short && named === 1)) return waiting.do;
  const order = hears('cancel', 'clear', 'remove', 'checkout', 'order');
  if (order) return order;
  if (readQuantity(sentence) && (!thing || /\b(?:make|change|set|update|quantity|qty)\b/.test(text))) return 'quantity';
  const asksWhy = has(WHY, text);
  if (hears('compare') || (named > 1 && (asksWhy || hears('best')))) return 'compare';
  const newColour = here && now.colours?.length && !thing && !now.colours.some((colour) => hasColour(here, colour));
  if (newColour && (has(THIS, text) || !hears('add'))) return 'colour';
  if (hears('add') && !asksWhy) return 'add';
  if (hears('coupon')) return thing ? 'find' : 'coupon';
  if (hears('size') || readMeasure(sentence)) return 'size';
  if (hears('cart')) return 'cart';
  if (hears('returns')) return 'returns';
  if (hears('open') && (wishes || named)) return 'open';
  if (hears('goes')) return 'goes';
  if (hears('reviews') && !now.sort) return 'reviews';
  if ((here || shown) && !thing) {
    const more = hears('cheaper', 'similar');
    if (more) return more;
  }
  if (hears('best') && now.sort !== 'rated' && now.sort !== 'off') return 'best';
  const rule = (!wishes || named > 0) && hears('noRule', 'delivery');
  if (rule) return rule;
  const looksFor = wishes && has(SOMETHING, text); // "Something that is good for summer" is not about the open product.
  const aboutThis = hears('about') ? !thing || named > 0 || has(THIS, text) : wishes && has(THIS, text) && !thing && now.max === undefined;
  if (here && aboutThis && !looksFor) return 'about';
  if (wishes || notSold(sentence)) return 'find';
  return hears('who') ?? (text.length < 40 ? hears('hello', 'thanks') : undefined) ?? 'other';
}
