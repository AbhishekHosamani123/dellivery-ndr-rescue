/** The festivals and sale days of India, and what a small shop does before each of them. Nothing here stores or sends anything. */

import type { Kind, Product } from './catalogue.ts';
import { istDate } from './dates.ts';
import type { Language } from './understand.ts';

export interface Festival {
  id: string;
  name: string;
  /** Month and day when it is the same every year. A full date when it follows the moon or the stars, so it is "about". */
  on: string;
  /** The last day, when it is longer than one. */
  until?: string;
  note?: string;
  buys: string;
  /** Where it matters most. Empty means all over India. */
  states: string[];
  kinds: Kind[];
  occasions: string[];
  /** The discount to start with, before the profit check. */
  offer: number;
  greeting: Record<Language, string>;
}

/** Dates of 2027, each checked in December 2026 with at least two calendars: Drik Panchang, Hindupad, Prokerala, AstroSage and the holiday list of the government. The full dates need new ones every year. */
export const FESTIVALS: Festival[] = [
  {
    id: 'new-year', name: 'New Year', on: '01-01', buys: 'Party clothes, and small gifts for friends.', states: [], kinds: ['dress', 'shirt', 'jacket', 'watch'], occasions: ['party', 'gift'], offer: 10,
    greeting: { en: 'happy New Year', hinglish: 'naya saal mubarak', hi: 'नया साल मुबारक', ta: 'இனிய புத்தாண்டு வாழ்த்துக்கள்' },
  },
  {
    id: 'sankranti', name: 'Makar Sankranti and Pongal', on: '2027-01-15', note: 'Some calendars say 14 January.', buys: 'New clothes for the harvest festival.',
    states: ['Tamil Nadu', 'Gujarat', 'Maharashtra', 'Karnataka', 'Andhra Pradesh', 'Telangana', 'Rajasthan'], kinds: ['shirt', 'dress'], occasions: ['festive'], offer: 10,
    greeting: { en: 'happy Sankranti and Pongal', hinglish: 'Makar Sankranti ki shubhkamnayein', hi: 'मकर संक्रांति की शुभकामनाएँ', ta: 'இனிய பொங்கல் வாழ்த்துக்கள்' },
  },
  {
    id: 'weddings-winter', name: 'Wedding season, winter', on: '2027-01-15', until: '2027-03-14', buys: 'Clothes and shoes for the guests, and gifts for the couple.', states: [], kinds: ['formal-shoe', 'dress', 'watch', 'shirt'], occasions: ['wedding', 'festive', 'gift'], offer: 10,
    greeting: { en: 'the wedding season is here', hinglish: 'shaadi ka season aa gaya hai', hi: 'शादियों का मौसम आ गया है', ta: 'திருமண காலம் வந்துவிட்டது' },
  },
  {
    id: 'republic-day', name: 'Republic Day', on: '01-26', buys: 'Everyday clothes. Many shoppers wait for the sales of this week.', states: [], kinds: ['t-shirt', 'shirt', 'jeans', 'sneaker'], occasions: ['everyday'], offer: 10,
    greeting: { en: 'happy Republic Day', hinglish: 'Republic Day ki shubhkamnayein', hi: 'गणतंत्र दिवस की शुभकामनाएँ', ta: 'குடியரசு தின வாழ்த்துக்கள்' },
  },
  {
    id: 'valentines', name: 'Valentine’s Day', on: '02-14', buys: 'Gifts for someone special, and something nice to wear.', states: [], kinds: ['watch', 'bag', 'dress'], occasions: ['date', 'gift'], offer: 10,
    greeting: { en: 'happy Valentine’s Day', hinglish: 'happy Valentine’s Day', hi: 'वैलेंटाइन डे की शुभकामनाएँ', ta: 'காதலர் தின வாழ்த்துக்கள்' },
  },
  {
    id: 'eid', name: 'Eid al-Fitr', on: '2027-03-10', note: 'It starts when the new moon is seen, so it can move by a day.', buys: 'New clothes and shoes for the whole family.',
    states: ['Uttar Pradesh', 'West Bengal', 'Kerala', 'Bihar', 'Telangana', 'Assam', 'Maharashtra', 'Jammu and Kashmir'], kinds: ['shirt', 'dress', 'formal-shoe', 'watch'], occasions: ['festive', 'gift'], offer: 10,
    greeting: { en: 'Eid Mubarak', hinglish: 'Eid Mubarak', hi: 'ईद मुबारक', ta: 'ஈத் முபாரக்' },
  },
  {
    id: 'holi', name: 'Holi', on: '2027-03-22', note: 'The government holiday is on 23 March.', buys: 'White shirts and simple T-shirts that may get colour on them.',
    states: ['Uttar Pradesh', 'Delhi', 'Rajasthan', 'Madhya Pradesh', 'Bihar', 'Haryana', 'Punjab', 'Jharkhand', 'Uttarakhand'], kinds: ['t-shirt', 'shirt'], occasions: ['summer', 'college'], offer: 10,
    greeting: { en: 'happy Holi', hinglish: 'Holi ki shubhkamnayein', hi: 'होली की शुभकामनाएँ', ta: 'ஹோலி வாழ்த்துக்கள்' },
  },
  {
    id: 'ugadi', name: 'Ugadi and Gudi Padwa', on: '2027-04-07', buys: 'New clothes for the first day of the new year.', states: ['Karnataka', 'Andhra Pradesh', 'Telangana', 'Maharashtra', 'Goa'], kinds: ['shirt', 'dress'], occasions: ['festive'], offer: 10,
    greeting: { en: 'happy Ugadi and Gudi Padwa', hinglish: 'Ugadi aur Gudi Padwa ki shubhkamnayein', hi: 'उगादी और गुड़ी पड़वा की शुभकामनाएँ', ta: 'உகாதி வாழ்த்துக்கள்' },
  },
  {
    id: 'weddings-summer', name: 'Wedding season, summer', on: '2027-04-14', until: '2027-07-13', buys: 'Light clothes and shoes for the guests, and gifts for the couple.', states: [], kinds: ['dress', 'formal-shoe', 'watch', 'shirt'], occasions: ['wedding', 'festive', 'gift'], offer: 10,
    greeting: { en: 'the wedding season is here', hinglish: 'shaadi ka season aa gaya hai', hi: 'शादियों का मौसम आ गया है', ta: 'திருமண காலம் வந்துவிட்டது' },
  },
  {
    id: 'akshaya-tritiya', name: 'Akshaya Tritiya', on: '2027-05-09', buys: 'Something of value, because it is a lucky day to buy.', states: ['Maharashtra', 'Gujarat', 'Karnataka', 'Tamil Nadu', 'Andhra Pradesh', 'Telangana', 'Odisha'], kinds: ['watch', 'bag'], occasions: ['gift', 'wedding'], offer: 8,
    greeting: { en: 'happy Akshaya Tritiya', hinglish: 'Akshaya Tritiya ki shubhkamnayein', hi: 'अक्षय तृतीया की शुभकामनाएँ', ta: 'அட்சய திருதியை வாழ்த்துக்கள்' },
  },
  {
    id: 'independence-day', name: 'Independence Day', on: '08-15', buys: 'Everyday clothes. Many shoppers wait for the sales of this week.', states: [], kinds: ['t-shirt', 'shirt', 'jeans', 'sneaker'], occasions: ['everyday'], offer: 10,
    greeting: { en: 'happy Independence Day', hinglish: 'Independence Day ki shubhkamnayein', hi: 'स्वतंत्रता दिवस की शुभकामनाएँ', ta: 'சுதந்திர தின வாழ்த்துக்கள்' },
  },
  {
    id: 'raksha-bandhan', name: 'Raksha Bandhan', on: '2027-08-17', buys: 'Gifts between brothers and sisters.', states: ['Uttar Pradesh', 'Delhi', 'Rajasthan', 'Gujarat', 'Maharashtra', 'Madhya Pradesh', 'Haryana', 'Punjab', 'Bihar'], kinds: ['watch', 'bag', 't-shirt', 'dress'], occasions: ['gift', 'festive'], offer: 10,
    greeting: { en: 'happy Raksha Bandhan', hinglish: 'Raksha Bandhan ki shubhkamnayein', hi: 'रक्षाबंधन की शुभकामनाएँ', ta: 'ரக்ஷா பந்தன் வாழ்த்துக்கள்' },
  },
  {
    id: 'ganesh-chaturthi', name: 'Ganesh Chaturthi', on: '2027-09-04', buys: 'Festive clothes for the visits of family and neighbours.', states: ['Maharashtra', 'Karnataka', 'Andhra Pradesh', 'Telangana', 'Goa', 'Gujarat', 'Tamil Nadu'], kinds: ['shirt', 'dress'], occasions: ['festive'], offer: 10,
    greeting: { en: 'happy Ganesh Chaturthi', hinglish: 'Ganesh Chaturthi ki shubhkamnayein', hi: 'गणेश चतुर्थी की शुभकामनाएँ', ta: 'விநாயகர் சதுர்த்தி வாழ்த்துக்கள்' },
  },
  {
    id: 'onam', name: 'Onam', on: '2027-09-12', buys: 'New clothes for the whole family, often in white and gold.', states: ['Kerala'], kinds: ['shirt', 'dress'], occasions: ['festive', 'gift'], offer: 10,
    greeting: { en: 'happy Onam', hinglish: 'Onam ki shubhkamnayein', hi: 'ओणम की शुभकामनाएँ', ta: 'ஓணம் வாழ்த்துக்கள்' },
  },
  {
    id: 'navratri', name: 'Navratri', on: '2027-09-30', until: '2027-10-08', buys: 'Something to wear for nine evenings, and shoes to dance in.', states: ['Gujarat', 'Maharashtra', 'West Bengal', 'Rajasthan', 'Delhi', 'Uttar Pradesh', 'Madhya Pradesh'], kinds: ['dress', 'shirt', 'sneaker'], occasions: ['festive', 'party'], offer: 12,
    greeting: { en: 'happy Navratri', hinglish: 'Navratri ki shubhkamnayein', hi: 'नवरात्रि की शुभकामनाएँ', ta: 'நவராத்திரி வாழ்த்துக்கள்' },
  },
  {
    id: 'dussehra', name: 'Dussehra', on: '2027-10-09', buys: 'New clothes, and things that people like to buy on a lucky day.', states: ['Karnataka', 'West Bengal', 'Uttar Pradesh', 'Delhi', 'Telangana', 'Maharashtra', 'Bihar'], kinds: ['shirt', 'dress', 'formal-shoe'], occasions: ['festive', 'gift'], offer: 12,
    greeting: { en: 'happy Dussehra', hinglish: 'Dussehra ki shubhkamnayein', hi: 'दशहरे की शुभकामनाएँ', ta: 'விஜயதசமி வாழ்த்துக்கள்' },
  },
  {
    id: 'dhanteras', name: 'Dhanteras', on: '2027-10-27', buys: 'Something of value for good luck, such as a watch.', states: ['Maharashtra', 'Gujarat', 'Uttar Pradesh', 'Delhi', 'Rajasthan', 'Madhya Pradesh', 'Haryana', 'Punjab', 'Bihar'], kinds: ['watch', 'bag', 'formal-shoe'], occasions: ['gift', 'festive'], offer: 10,
    greeting: { en: 'happy Dhanteras', hinglish: 'Dhanteras ki shubhkamnayein', hi: 'धनतेरस की शुभकामनाएँ', ta: 'தந்தேரஸ் வாழ்த்துக்கள்' },
  },
  {
    id: 'diwali', name: 'Diwali', on: '2027-10-29', buys: 'New clothes and gifts for the whole family. The biggest shopping time of the year.', states: [], kinds: ['shirt', 'dress', 'watch', 'formal-shoe', 'bag'], occasions: ['festive', 'gift', 'party'], offer: 15,
    greeting: { en: 'happy Diwali', hinglish: 'Diwali ki shubhkamnayein', hi: 'दिवाली की शुभकामनाएँ', ta: 'தீபாவளி வாழ்த்துக்கள்' },
  },
  {
    id: 'weddings-november', name: 'Wedding season, November', on: '2027-11-10', until: '2027-12-15', buys: 'Clothes and shoes for the guests, and gifts for the couple.', states: [], kinds: ['formal-shoe', 'dress', 'watch', 'jacket'], occasions: ['wedding', 'festive', 'gift'], offer: 10,
    greeting: { en: 'the wedding season is here', hinglish: 'shaadi ka season aa gaya hai', hi: 'शादियों का मौसम आ गया है', ta: 'திருமண காலம் வந்துவிட்டது' },
  },
  {
    id: 'christmas', name: 'Christmas', on: '12-25', buys: 'Gifts, and clothes for the party.', states: ['Goa', 'Kerala', 'Tamil Nadu', 'Meghalaya', 'Nagaland', 'Mizoram', 'Karnataka', 'Maharashtra', 'West Bengal', 'Delhi'], kinds: ['watch', 'bag', 'jacket', 'dress'], occasions: ['gift', 'party', 'winter'], offer: 12,
    greeting: { en: 'merry Christmas', hinglish: 'merry Christmas', hi: 'क्रिसमस की शुभकामनाएँ', ta: 'கிறிஸ்துமஸ் வாழ்த்துக்கள்' },
  },
];

/** A campaign message for the festival. The merchant can change it before anyone gets it. */
export const festivalMessage = ({ greeting }: Festival, language: Language): string => ({
  en: `Hi {name}, ${greeting.en}. Your {product} is {offer} off until {until}. Use the code {code}.`,
  hinglish: `Hi {name}, ${greeting.hinglish}. {product} par aapko {offer} ki chhoot, {until} tak. Code hai {code}.`,
  hi: `नमस्ते {name}, ${greeting.hi}। {product} पर आपको {offer} की छूट, {until} तक। कोड है {code}।`,
  ta: `வணக்கம் {name}, ${greeting.ta}. {product} உங்களுக்கு {offer} தள்ளுபடியில், {until} வரை. குறியீடு {code}.`,
}[language]);

const DAY = 86_400_000;
export const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export interface Coming { festival: Festival; date: string; until: string | null; about: boolean; /** 0 when it is running now. */ days: number }
/** The festivals of the next 12 months, and the ones that are running now. The nearest comes first. */
export function coming(now: number): Coming[] {
  const today = istDate(now);
  return FESTIVALS.flatMap((festival): Coming[] => {
    const moon = festival.on.length === 10;
    const year = Number(today.slice(0, 4));
    const date = moon ? festival.on : `${year}-${festival.on}` > today ? `${year}-${festival.on}` : `${year + 1}-${festival.on}`;
    const days = daysBetween(today, date);
    if (days > 365 || (days <= 0 && today > (festival.until ?? ''))) return [];
    return [{ festival, date, until: festival.until ?? null, about: moon, days: Math.max(0, days) }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}
/** The same festival has a new plan each year. */
export const planKey = ({ festival, date }: Coming) => `${festival.id}-${date.slice(0, 4)}`;

export type StepKey = 'order' | 'ready' | 'offer' | 'ship';
export interface Step { key: StepKey; title: string; detail: string; date: string }
const STEPS: { key: StepKey; before: number; title: string; detail: string }[] = [
  { key: 'order', before: 30, title: 'Order the stock', detail: 'New stock often needs two weeks to reach you.' },
  { key: 'ready', before: 16, title: 'Have everything in stock', detail: 'Count it, and put the products on sale.' },
  { key: 'offer', before: 14, title: 'Start the offer', detail: 'People buy early, so that it arrives in time.' },
  { key: 'ship', before: 5, title: 'Last day to ship', detail: 'A parcel can need five days. Later ones may come too late.' },
];
export const stepsOf = (date: string): Step[] => STEPS.map(({ before, ...step }) => ({ ...step, date: plusDays(date, -before) }));
export const stepDates = (date: string) => Object.fromEntries(stepsOf(date).map((step) => [step.key, step.date])) as Record<StepKey, string>;

/** How much more than usual a shop sells before a festival. A guess, until the shop has seen one. */
const MORE = 1.5;
/** What to have in stock two weeks before: what two weeks sell now, and half more. */
export const needFor = (soldIn30Days: number) => Math.ceil((soldIn30Days / 30) * 14 * MORE);

/** The products that suit the festival best. Between equals, the good sellers come first. */
export function productsFor<T extends Product>({ kinds, occasions }: Festival, products: T[], sold: Record<string, number>): T[] {
  const suits = ({ kind, occasions: own = [] }: Product) => own.filter((one) => occasions.includes(one)).length * 2 + Number(kinds.includes(kind));
  return products.filter((product) => !product.hidden && suits(product)).sort((a, b) => suits(b) - suits(a) || (sold[b.id] ?? 0) - (sold[a.id] ?? 0));
}

const CITIES: Record<string, string> = {
  'Andhra Pradesh': 'Visakhapatnam, Vizag, Vijayawada, Guntur, Tirupati, Nellore, Kurnool',
  Assam: 'Guwahati, Silchar, Dibrugarh',
  Bihar: 'Patna, Gaya, Bhagalpur, Muzaffarpur',
  Chandigarh: 'Chandigarh',
  Chhattisgarh: 'Raipur, Bhilai, Bilaspur',
  Delhi: 'Delhi, New Delhi',
  Goa: 'Panaji, Goa, Margao, Vasco da Gama',
  Gujarat: 'Ahmedabad, Surat, Vadodara, Baroda, Rajkot, Bhavnagar, Jamnagar, Gandhinagar',
  Haryana: 'Gurugram, Gurgaon, Faridabad, Panipat, Ambala, Hisar, Karnal, Sonipat, Rohtak',
  'Himachal Pradesh': 'Shimla, Dharamshala, Mandi',
  'Jammu and Kashmir': 'Srinagar, Jammu',
  Jharkhand: 'Ranchi, Jamshedpur, Dhanbad, Bokaro',
  Karnataka: 'Bengaluru, Bangalore, Mysuru, Mysore, Mangaluru, Mangalore, Hubballi, Hubli, Belagavi, Belgaum, Dharwad, Davanagere',
  Kerala: 'Kochi, Cochin, Ernakulam, Thiruvananthapuram, Trivandrum, Kozhikode, Calicut, Thrissur, Kollam, Kannur, Kottayam',
  'Madhya Pradesh': 'Indore, Bhopal, Jabalpur, Gwalior, Ujjain',
  Maharashtra: 'Mumbai, Bombay, Navi Mumbai, Thane, Pune, Nagpur, Nashik, Aurangabad, Solapur, Kolhapur, Kalyan',
  Manipur: 'Imphal',
  Meghalaya: 'Shillong',
  Mizoram: 'Aizawl',
  Nagaland: 'Kohima, Dimapur',
  Odisha: 'Bhubaneswar, Cuttack, Rourkela, Puri',
  Puducherry: 'Puducherry, Pondicherry',
  Punjab: 'Ludhiana, Amritsar, Jalandhar, Patiala, Mohali, Bathinda',
  Rajasthan: 'Jaipur, Jodhpur, Udaipur, Kota, Ajmer, Bikaner',
  'Tamil Nadu': 'Chennai, Madras, Coimbatore, Madurai, Tiruchirappalli, Trichy, Salem, Tiruppur, Vellore, Erode, Tirunelveli',
  Telangana: 'Hyderabad, Secunderabad, Warangal, Nizamabad, Karimnagar',
  Tripura: 'Agartala',
  'Uttar Pradesh': 'Lucknow, Kanpur, Noida, Greater Noida, Ghaziabad, Agra, Varanasi, Prayagraj, Allahabad, Meerut, Bareilly, Aligarh, Gorakhpur, Mathura',
  Uttarakhand: 'Dehradun, Haridwar, Rishikesh, Haldwani, Roorkee',
  'West Bengal': 'Kolkata, Calcutta, Howrah, Siliguri, Durgapur, Asansol',
};
const STATE = new Map(Object.entries(CITIES).flatMap(([state, cities]) => cities.split(', ').map((city) => [city.toLowerCase(), state] as const)));
export const stateOf = (city: string): string | null => STATE.get(city.trim().toLowerCase()) ?? null;
