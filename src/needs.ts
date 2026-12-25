/** Reads what a shopper wants from their own words, with rules only: English, Hinglish, Hindi and Tamil. */

import type { Kind, Product } from './catalogue.ts';

export type Sort = 'cheap' | 'dear' | 'new' | 'rated' | 'off';

/** Only what the shopper said. A missing part means that they said nothing about it. */
export interface Needs {
  kinds?: Kind[];
  /** Narrower words than the kind, such as "boot". The product's name must have one of them. */
  narrow?: string[];
  group?: Product['group'];
  gender?: 'men' | 'women';
  /** Empty means that any colour will do. */
  colours?: string[];
  materials?: string[];
  occasions?: string[];
  /** Kinds, colours, materials and names that they do not want. */
  without?: string[];
  min?: number;
  /** Infinity means that the price does not matter. */
  max?: number;
  sort?: Sort;
  /** All their words. Products with these words in their name come first. */
  words?: string[];
}

/** Hindi is typed with and without its small dots. Without them, both match. */
const withoutDots = (text: string) => text.normalize('NFC').replaceAll('\u093C', '').replaceAll('\u0901', '\u0902');
export const plain = (text: string) => withoutDots(text.toLowerCase()).replace(/\s+/g, ' ');
/** The start of a Hindi or Tamil word. `\b` only knows English letters, and older iPhones do not know `(?<!`. */
const START = '(?:^|[^\\p{L}\\p{M}])';
/** English words stand alone. Hindi and Tamil words may carry an ending. */
export const said = (latin: string, other: string) => new RegExp(`\\b(?:${latin})\\b|${START}(?:${withoutDots(other)})`, 'giu');
export const has = (pattern: RegExp, text: string) => text.search(pattern) >= 0;

type Words<T extends string> = [T, latin: string, other: string][];
const vocabulary = <T extends string>(words: Words<T>) => new Map(words.map(([key, latin, other]) => [key, said(latin, other)]));

/** The order matters: "t-shirt" has "shirt" in it, and "dress shoes" has "dress". */
const KIND_WORDS: Words<Kind> = [
  ['t-shirt', 't-? ?shirts?|tees?', 'टी-? ?शर्ट|டி-? ?ஷர்ட்|டீ-? ?ஷர்ட்|டி-? ?சர்ட்'],
  ['shirt', 'shirts?|kameez', 'शर्ट|कमीज|சட்டை|ஷர்ட்'],
  ['formal-shoe', '(?:formal|dress|office) shoes?|loafers?|boots?', '(?:फॉर्मल|ऑफिस) (?:जूत|शूज)|लोफर|बूट|ஃபார்மல் ஷூ|லோஃபர்|பூட்ஸ்'],
  ['sneaker', 'sneakers?|trainers?|(?:running|sports?|gym|canvas) shoes?', 'स्नीकर|(?:रनिंग|स्पोर्ट्स) (?:जूत|शूज)|ஸ்னீக்கர்|(?:ரன்னிங்|ஸ்போர்ட்ஸ்) ஷூ'],
  ['jeans', 'jeans?|pants?|trousers?|shorts', 'जींस|जीन्स|पैंट|शॉर्ट्स|ஜீன்ஸ்|பேன்ட்|பேண்ட்|ஷார்ட்ஸ்'],
  ['jacket', 'jackets?|windbreakers?|coats?', 'जैकेट|कोट|ஜாக்கெட்|கோட்'],
  ['dress', 'dress(?:es)?|gowns?|frocks?', 'ड्रेस|गाउन|फ्रॉक|டிரஸ்|ட்ரெஸ்|கவுன்'],
  ['bag', 'bags?|handbags?|backpacks?|totes?|purses?', 'बैग|बैकपैक|पर्स|பேக்|கைப்பை|பை(?![\\p{L}\\p{M}])'],
  ['watch', 'watch(?:es)?|wristwatch(?:es)?|ghadi', 'घड़ी|घड़िय|वॉच|கடிகார|கைக்கடிகார|வாட்ச்'],
];
const COLOUR_WORDS: Words<string> = [
  ['black', 'black|kaa?l[aie]', 'काल[ाीे]|கருப்பு|கறுப்பு'],
  ['white', 'white|safed|safaid', 'सफेद|வெள்ளை'],
  ['blue', 'blue|navy|indigo|neel[aie]', 'नील[ाीे]|நீல'],
  ['green', 'green|olive|emerald|hara|hari', 'हर[ाीे]|பச்சை'],
  ['pink', 'pink|blush|gulabi', 'गुलाबी|पिंक|இளஞ்சிவப்பு|பிங்க்'],
  ['red', 'red|maroon|laal|lal', 'लाल|मरून|சிவப்பு'],
  ['brown', 'brown|tan|bhoor[aie]', 'भूर[ाीे]|பழுப்பு'],
  ['beige', 'beige|sand|cream', 'बेज|क्रीम|பீஜ்|கிரீம்'],
  ['yellow', 'yellow|peel[aie]', 'पील[ाीे]|மஞ்சள்'],
  ['orange', 'orange', 'नारंगी|ஆரஞ்சு'],
  ['purple', 'purple|violet|baingani', 'बैंगनी|ஊதா'],
  ['grey', 'gr[ea]y', 'ग्रे|சாம்பல்'],
];
const MATERIAL_WORDS: Words<string> = [
  ['linen', 'linen', 'लिनन|லினன்'],
  ['cotton', 'cotton|sooti', 'कॉटन|सूती|காட்டன்|பருத்தி'],
  ['denim', 'denim', 'डेनिम|டெனிம்'],
  ['leather', 'leather', 'लेदर|चमड़|லெதர்|தோல்'],
  ['canvas', 'canvas', 'कैनवास|கேன்வாஸ்'],
  ['bamboo', 'bamboo|wooden', 'बांस|மூங்கில்'],
  ['silk', 'silk|resham', 'सिल्क|रेशम|பட்டு|சில்க்'],
  ['wool', 'wool(?:len)?', 'ऊन|கம்பளி'],
];

const KINDS = vocabulary(KIND_WORDS);
const COLOURS = vocabulary(COLOUR_WORDS);
const MATERIALS = vocabulary(MATERIAL_WORDS);
const NARROW = vocabulary([
  ['boot', 'boots?', 'बूट|பூட்ஸ்'],
  ['loafer', 'loafers?', 'लोफर|லோஃபர்'],
  ['short', 'shorts', 'शॉर्ट्स|ஷார்ட்ஸ்'],
  ['backpack', 'backpacks?|laptop bags?|school bags?', 'बैकपैक|लैपटॉप बैग|பேக்பேக்|லேப்டாப் பேக்'],
  ['windbreaker', 'windbreakers?', 'विंडब्रेकर|விண்ட்பிரேக்கர்'],
]);
const LONG_TROUSERS = said('jeans?|pants?|trousers?', 'जींस|जीन्स|पैंट|ஜீன்ஸ்|பேன்ட்|பேண்ட்');
const GROUPS = vocabulary<Product['group']>([
  ['footwear', 'shoes?|footwear|joot[ae]', 'जूत|शूज|फुटवियर|காலணி|ஷூ'],
  ['clothing', 'clothes|clothing|outfits?|to wear|should i wear|kapd[ae]', 'कपड़|पहन|உடை|ஆடை|துணி'],
  ['accessories', 'accessor(?:y|ies)', 'एक्सेसरी|ஆக்சஸரி'],
]);
const GENDERS = vocabulary<'women' | 'men'>([
  ['women', "women'?s?|woman|lady|ladies|girls?|female|wife|girlfriend|mother|mom|mum|mummy|sister|daughter|aunty?|grandmother|for her|ladki|ladkiyon|biwi|patni|behen|beti", 'महिला|औरत|लड़क[िी]|पत्नी|बीवी|मां|मम्मी|बहन|बेटी|பெண்|மனைவி|அம்மா|தங்கை|அக்கா|மகள்'],
  ['men', "men'?s?|man|gents|boys?|male|husband|boyfriend|father|dad|papa|brother|son|uncle|grandfather|for him|ladka|ladke|pati|bhai k[eo]", 'पुरुष|आदमी|मर्द|लड़क|पति|पापा|पिता|भाई (?:के|को)|बेटे|ஆண(?!்ட)|கணவ|அப்பா|அண்ணன்|தம்பி|மகன்'],
]);
/** The keys are the words that products use in `occasions`. */
const OCCASIONS = vocabulary([
  ['wedding', 'weddings?|marriage|reception|sangeet|shaadi|shadi', 'शादी|विवाह|संगीत|திருமண|கல்யாண|ரிசப்ஷன்'],
  ['festive', 'festivals?|festive|diwali|eid|navratri|pongal|puja|christmas', 'त्योहार|त्यौहार|दिवाली|दीवाली|ईद|पूजा|பண்டிகை|தீபாவளி|பொங்கல்'],
  ['party', 'part(?:y|ies)|birthday|club|new year', 'पार्टी|जन्मदिन|பார்ட்டி|பிறந்த ?நாள்|விருந்து'],
  ['office', 'office|(?:for|at|to) work|formals?|interview|meetings?', 'ऑफिस|दफ्तर|फॉर्मल|इंटरव्यू|அலுவலக|ஆபீஸ்|ஃபார்மல்|நேர்காணல்'],
  ['date', '(?:for|a|first|dinner|our) date|date night|dinner|anniversary|romantic', 'डेट|डिनर|டேட்|டின்னர்'],
  ['beach', 'beach|vacation|holidays?|goa', 'समुद्र|छुट्टि|கடற்கரை|பீச்|விடுமுறை'],
  ['sport', 'gym|run|running|jogging|sports?|workout|exercise|walking', 'जिम|दौड़|व्यायाम|ஜிம்|ஓட்ட|உடற்பயிற்சி'],
  ['travel', 'travel(?:ling)?|trips?|trek(?:king)?|journey|safar', 'यात्रा|सफर|பயண'],
  ['winter', 'winters?|cold|sardi|sardiyon|thand', 'सर्दी|सर्दियों|ठंड|குளிர்'],
  ['summer', 'summers?|hot weather|garmi|garmiyon', 'गर्मी|गर्मियों|கோடை|வெயில்'],
  ['college', 'college|school|classes', 'कॉलेज|स्कूल|கல்லூரி|காலேஜ்'],
  ['everyday', 'everyday|every day|daily|casual|roz', 'रोज|कैजुअल|தினமும்|தினசரி|கேஷுவல்'],
  ['gift', 'gifts?|presents?|tohfa', 'गिफ्ट|तोहफ|கிஃப்ட்|பரிசு'],
]);
const SORTS = vocabulary<Sort>([
  ['dear', 'most expensive|costliest|premium|sabse mehng[ai]', 'सबसे महंग|விலை உயர்ந்த'],
  ['off', 'biggest discounts?|highest discounts?|most off|best deals?', 'सबसे ज्यादा छूट|அதிக தள்ளுபடி'],
  ['rated', '(?:best|top|highest)[ -]?(?:rated|ratings?|reviewed|reviews?)', 'सबसे अच्छी रेटिंग|சிறந்த ரேட்டிங்'],
  ['new', "newest|latest|new arrivals?|what'?s new|sabse nay[aei]|kya naya", 'सबसे (?:नय|नई)|नया क्या|புதிதாக'],
  ['cheap', 'cheap(?:er|est)?|lowest prices?|least expensive|low budget|sast[aei]', 'सस्त|மலிவ|குறைந்த விலை|விலை குறைந்த'],
]);

/** "Not black or red", "black bag nahi", "काला बैग नहीं". */
const REFUSED = (() => {
  const words = [...KIND_WORDS, ...COLOUR_WORDS, ...MATERIAL_WORDS];
  const latin = `(?:${words.map(([, one]) => one).join('|')})`;
  const other = `(?:${withoutDots(words.map(([, , one]) => one).join('|'))})[\\p{L}\\p{M}]*`;
  const not = "(?:(?:do not|don'?t|does not|doesn'?t) (?:want|like|need|wear|show)|hates?|avoid|not|no|nothing|except|without|other than|anything but)(?: in| a| an| any| the)?";
  return new RegExp(`\\b${not} ${latin}(?:(?:,| or| and| nor)+ ${latin})*\\b|\\b${latin}(?: ${latin}| colou?r| rang)? (?:nahi|nahin|mat|ke alawa|ke siva)\\b|${START}${other}(?: ${other}| रंग| कलर| நிறம்| கலர்)? (?:नहीं|के अलावा|வேண்டாம்|தவிர)`, 'giu');
})();

const AMOUNT = String.raw`(?:₹|\brs\.?|\binr|रु\.?|ரூ\.?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand\b|hazaa?r\b|हजार|ஆயிரம்)?(?:\s*(?:rs|rupees?|rupaye?)\b|\s*(?:रुपये|रुपए|रुपयों|ரூபாய்))?`;
const price = (before: string, after = '') => new RegExp(`${before}\\s*${AMOUNT}${after}`, 'giu');
const BETWEEN = price('', String.raw`\s*(?:-|–|to|and|se|से|முதல்)\s*${AMOUNT}`);
const AT_MOST = [
  price(String.raw`(?:\b(?:under|below|less than|within|up ?to|max(?:imum)?|at most|not more than|no more than|not above|not over|cheaper than|budget(?: is| of| hai)?|spend)\b|बजट|பட்ஜெட்)`),
  price('', String.raw`[\s-]*(?:(?:(?:se|ke) (?:kam|andar|neeche|niche)|tak|or less|max|(?:k[ae] |is my )?budget|to spend)\b|से कम|से नीचे|के अंदर|के नीचे|तक|क[ाे] बजट|க்குள்|க்கு கீழ்|க்கு குறை|வரை|பட்ஜெட்)`),
];
const AT_LEAST = [
  price(String.raw`\b(?:above|over|more than|at least|min(?:imum)?|starting(?: from| at)?|from)\b`),
  price('', String.raw`[\s-]*(?:(?:se zyada|se jyada|se upar|and above|and more|or more)\b|\+|से ज्यादा|से अधिक|से ऊपर|க்கு மேல்)`),
];
const AROUND = price(String.raw`(?:\b(?:around|about|roughly|nearly|lagbhag|kareeb)\b|लगभग|करीब|சுமார்)`);
/** An amount with a rupee sign or word. */
const MONEY = new RegExp(String.raw`(?=₹|\brs\.? ?\d|रु|ரூ|\d[\d,.]* ?(?:rs|rupee|rupay|रुप|ரூபா))${AMOUNT}`, 'giu');
/** Nobody here shops for less. Smaller numbers are sizes, days or pieces. */
const LEAST_PRICE = 50;
const ANY_PRICE = said('any (?:price|budget)|(?:price|budget|money) (?:is )?(?:not a|no|not an) (?:problem|issue|matter)', 'किसी भी (?:दाम|कीमत)|எந்த விலை');
const ANY_COLOUR = said('any colou?rs?|koi bhi (?:rang|colou?r)', 'कोई भी (?:रंग|कलर)|எந்த (?:நிற|கலர்)');

/** Also used on product names. "dresses" becomes "dress", "shirts" becomes "shirt". */
export const wordsOf = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((one) => one.replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1')).filter((one) => !['and', 'all', 'up', 't'].includes(one));

const rupees = (digits: string, thousand?: string) => Math.round(Number(digits.replaceAll(',', '')) * (thousand ? 1000 : 1));

/** Reads words out of a text. What was read is gone, so that "t-shirt" is not read as "shirt" too. */
function reader(text: string) {
  const take = (pattern: RegExp) => {
    const found = text.match(pattern) ?? [];
    text = text.replace(pattern, ' ');
    return found;
  };
  return {
    take,
    sees: (pattern: RegExp) => has(pattern, text),
    keys: <T extends string>(words: Map<T, RegExp>) => [...words].filter(([, pattern]) => take(pattern).length).map(([key]) => key),
    amounts(pattern: RegExp): number[] {
      const found = [...text.matchAll(pattern)].map(([, first, k, second, secondK]) =>
        second ? [rupees(first, k ?? (Number(first) < 100 ? secondK : undefined)), rupees(second, secondK)] : [rupees(first, k)]).find((list) => list.every((one) => one >= LEAST_PRICE));
      if (found) take(pattern);
      return found ?? [];
    },
  };
}

function readPrice(text: ReturnType<typeof reader>): Pick<Needs, 'min' | 'max'> {
  const [low, high] = text.amounts(BETWEEN);
  if (high) return { min: Math.min(low, high), max: Math.max(low, high) };
  const [max] = AT_MOST.flatMap((pattern) => text.amounts(pattern));
  const [min] = AT_LEAST.flatMap((pattern) => text.amounts(pattern));
  if (min || max) return { ...(min && { min }), ...(max && { max }) };
  const [near] = text.amounts(AROUND);
  if (near) return { min: Math.round(near * 0.7), max: Math.round(near * 1.25) };
  const [money] = text.amounts(MONEY);
  if (money) return { max: money };
  return text.take(ANY_PRICE).length ? { max: Infinity } : {};
}

export function readNeeds(sentence: string): Needs {
  const text = reader(plain(sentence));
  const needs: Needs = readPrice(text);
  const refused = reader(text.take(REFUSED).join(' '));
  const refusedKinds = refused.keys(KINDS);
  const refusedLook = [...refused.keys(COLOURS), ...refused.keys(MATERIALS)];
  const without: string[] = refusedLook.length ? refusedLook : [...refusedKinds];
  const narrow = [...NARROW].filter(([, pattern]) => text.sees(pattern)).map(([key]) => key);
  if (text.sees(LONG_TROUSERS) && !narrow.includes('short')) without.push('short');
  const kinds = text.keys(KINDS);
  if (refusedLook.length) kinds.push(...refusedKinds.filter((kind) => !kinds.includes(kind))); // "Not a black bag" still asks for a bag.
  const [group] = text.keys(GROUPS);
  const genders = text.keys(GENDERS);
  const [sort] = text.keys(SORTS);
  const anyColour = text.take(ANY_COLOUR).length > 0;
  const colours = text.keys(COLOURS);
  const materials = text.keys(MATERIALS);
  const occasions = text.keys(OCCASIONS);

  if (genders.length === 1) needs.gender = genders[0];
  if (group === 'footwear' && kinds.length && !kinds.includes('sneaker') && !kinds.includes('formal-shoe')) kinds.push('sneaker', 'formal-shoe'); // "Shirts and shoes".
  if (kinds.join() === 'dress' && needs.gender === 'men') needs.group = 'clothing'; // Many call any clothes a dress.
  else if (kinds.length) needs.kinds = kinds;
  else if (group) needs.group = group;
  if (narrow.length) needs.narrow = narrow;
  if (without.length) needs.without = without;
  if (colours.length || anyColour) needs.colours = colours;
  if (materials.length) needs.materials = materials;
  if (occasions.length) needs.occasions = occasions;
  if (sort) needs.sort = sort;
  needs.words = wordsOf(sentence);
  return needs;
}

/** False when the text has no wish in it, only words. */
export const isWish = ({ words, ...needs }: Needs) => Object.values(needs).some((value) => value !== undefined);

export const hasColour = ({ colour, name }: Product, key: string) => has(COLOURS.get(key)!, plain(colour ?? name));
export const coloursOf = (product: Product) => [...COLOURS.keys()].filter((key) => hasColour(product, key));
const hasMaterial = ({ material, name }: Product, key: string) => has(MATERIALS.get(key)!, plain(`${material ?? ''} ${name}`));

/** Checks everything except the occasion, the order and the words. */
export function fits(product: Product, { kinds, narrow, group, gender, colours, materials, without, min = 0, max = Infinity }: Needs): boolean {
  const name = wordsOf(product.name);
  const is = (key: string) => product.kind === key || name.includes(key) || (COLOURS.has(key) && hasColour(product, key)) || (MATERIALS.has(key) && hasMaterial(product, key));
  return product.price >= min && product.price <= max
    && (!kinds || kinds.includes(product.kind)) && (!narrow || narrow.some((one) => name.includes(one))) && (!group || product.group === group)
    && (!gender || product.gender === 'all' || product.gender === gender)
    && (!colours?.length || colours.some((one) => hasColour(product, one))) && (!materials || materials.some((one) => hasMaterial(product, one)))
    && !without?.some(is);
}

/** Earlier wishes stay until the shopper asks for another kind of product. Who it is for and the occasion stay even then. */
export function remember(old: Needs, now: Needs): Needs {
  const kind = ({ kinds, group }: Needs) => kinds?.join() ?? group;
  const kept: Needs = kind(now) && kind(old) && kind(now) !== kind(old) ? { gender: old.gender, occasions: old.occasions } : { ...old };
  if (kind(now)) kept.kinds = kept.group = kept.narrow = undefined;
  if (now.min !== undefined || now.max !== undefined) kept.min = kept.max = undefined;
  const wanted: string[] = [...(now.kinds ?? []), ...(now.colours ?? []), ...(now.materials ?? [])];
  const without = [...new Set([...(kept.without ?? []), ...(now.without ?? [])])].filter((one) => !wanted.includes(one));
  return { ...kept, ...now, without: without.length ? without : undefined, words: [...(kept.words ?? []), ...(now.words ?? [])] };
}

const NAMES: Record<Kind, string> = { shirt: 'shirts', 't-shirt': 'T-shirts', jeans: 'jeans', jacket: 'jackets', dress: 'dresses', sneaker: 'sneakers', 'formal-shoe': 'loafers and boots', bag: 'bags', watch: 'watches' };
const GROUP_NAMES = { clothing: 'clothes', footwear: 'shoes', accessories: 'accessories' };
const SORT_NAMES: Record<Sort, string> = { cheap: 'cheapest first', dear: 'most expensive first', new: 'newest first', rated: 'best rated first', off: 'biggest discount first' };

/** Says the needs in plain words, for the shopper and for the shop's search page. `readNeeds` reads the same needs from it. */
export function describeNeeds({ kinds, narrow, group, gender, colours, materials, occasions, without, min, max = Infinity, sort }: Needs): string {
  const money = (value: number) => `₹${value.toLocaleString('en-IN')}`;
  const refused = without?.filter((one) => one !== 'short').map((one) => NAMES[one as Kind] ?? one);
  return [
    colours?.join(' or '), materials?.join(' or '),
    narrow?.map((one) => `${one}s`).join(' and ') ?? kinds?.map((kind) => NAMES[kind]).join(' and ') ?? (group ? GROUP_NAMES[group] : 'products'),
    gender && `for ${gender}`, occasions && `for ${occasions.join(' or ')}`,
    max < Infinity ? (min ? `from ${money(min)} to ${money(max)}` : `under ${money(max)}`) : min && `above ${money(min)}`,
    refused?.length && `not ${refused.join(' or ')}`, sort && SORT_NAMES[sort],
  ].filter(Boolean).join(' ');
}

/** What people also ask a clothes shop for, and what comes closest to it here. */
const NOT_SOLD: [Needs, RegExp][] = [
  [{ kinds: ['dress'] }, said('sar(?:ee|i)s?|lehengas?|kurtis?|salwars?|skirts?', 'साड़ी|लहंगा|कुर्ती|सलवार|स्कर्ट|புடவை|சேலை|லெஹங்கா|பாவாடை|ஸ்கர்ட்')],
  [{ kinds: ['shirt'] }, said('kurtas?|sherwanis?|waistcoats?', 'कुर्ता|शेरवानी|குர்தா|வேட்டி')],
  [{ kinds: ['jacket'] }, said('hood(?:ie|y|ie)s?|sweaters?|sweatshirts?|blazers?|cardigans?|pullovers?', 'हुडी|स्वेटर|ब्लेज़र|ஹூடி|ஸ்வெட்டர்|பிளேசர்')],
  [{ group: 'footwear' }, said('sandals?|heels?|slippers?|flip-?flops?|chappals?|crocs', 'सैंडल|चप्पल|हील|செருப்பு|ஹீல்ஸ்')],
  [{ group: 'accessories' }, said('belts?|caps?|hats?|sunglasses|goggles|scar(?:f|ves)|socks?|jewell?ery|earrings?|necklaces?|bracelets?|wallets?|perfumes?', 'बेल्ट|टोपी|चश्म|मोज|परफ्यूम|गहन|பெல்ட்|தொப்பி|கண்ணாடி|சாக்ஸ்|நகை')],
  [{}, said('phones?|mobiles?|laptops?|headphones?|earbuds|toys?|books?|groceries|furniture|make-?up|lipsticks?', 'फोन|मोबाइल|लैपटॉप|खिलौन|किताब|போன்|மொபைல்|லேப்டாப்|பொம்மை|புத்தக')],
];
/** The word for a thing that this shop does not have, as the shopper wrote it. */
export function notSold(sentence: string): { word: string; closest: Needs } | undefined {
  const text = plain(sentence);
  const { kinds, group } = readNeeds(sentence);
  const [closest, pattern] = (!kinds && !group && NOT_SOLD.find(([, one]) => has(one, text))) || [];
  return closest && { word: text.slice(text.search(pattern!)).match(/[\p{L}\p{M}-]+/u)![0], closest };
}
