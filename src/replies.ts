/**
 * Every sentence the agent can say. The LLM never writes to customers, so it
 * cannot promise a refund, a discount or free delivery.
 */

import { weekday } from './dates.ts';
import type { Slot, Write } from './tms.ts';
import type { Language } from './understand.ts';

export interface AddressDraft {
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
}

/** What the customer has asked for so far. */
export interface Draft {
  date?: string;
  slot?: Slot;
  address?: Partial<AddressDraft>;
  prepaid?: boolean;
  cancel?: boolean;
}

export interface OrderInfo {
  name: string;
  brand: string;
  item: string;
  amount: number;
}

const DAYS: Record<Language, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hinglish: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SLOT_NAMES: Record<Language, Record<Slot, string>> = {
  en: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  hinglish: { morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  hi: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  ta: { morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
};

const day = (language: Language, date: string) =>
  `${DAYS[language][weekday(date)]} ${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const days = (language: Language, dates: string[]) => dates.map((date) => day(language, date)).join(', ');
const slots = (language: Language, list: Slot[]) => list.map((slot) => SLOT_NAMES[language][slot]).join(' / ');
const place = (a: Partial<AddressDraft>) => [a.line1, a.landmark && `(${a.landmark})`, a.city, a.pincode].filter(Boolean).join(', ');

type Reason = 'unreachable' | 'address' | 'payment' | 'refused' | 'later';

interface Phrases {
  hello: (o: OrderInfo) => string;
  opener: Record<Reason, string>;
  stopHint: string;
  askWant: string;
  askAddress: string;
  askLine1: string;
  askLandmark: string;
  askPincode: string;
  badPincode: string;
  notServed: (pincode: string) => string;
  askPayment: string;
  askRefused: string;
  askDate: (dates: string) => string;
  askSlot: (slots: string) => string;
  dateNotOpen: (dates: string) => string;
  slotNotOpen: (slots: string) => string;
  askOptionalSlot: (dates: string) => string;
  askChange: string;
  confirmDelivery: (day: string, slot: string) => string;
  confirmAddress: (address: string) => string;
  confirmPrepaid: string;
  confirmCancel: string;
  isThisRight: string;
  savedDelivery: (day: string, slot: string) => string;
  savedAddress: string;
  savedPrepaid: (link: string) => string;
  savedCancel: string;
  saving: string;
  noPromises: string;
  offTopic: string;
  order: (o: OrderInfo) => string;
  angry: string;
  toHuman: string;
  stopped: string;
  unclear: string;
  allSet: string;
  reminder: string;
}

export const PHRASES: Record<Language, Phrases> = {
  en: {
    hello: (o) => `Hello ${o.name}, this is Dellivery about your ${o.brand} order (${o.item}).`,
    opener: {
      unreachable: 'We tried to deliver it but could not reach you.',
      address: 'We could not find your address.',
      payment: 'We came to deliver it, but the cash was not ready.',
      refused: 'Our courier was told that you do not want it.',
      later: 'You asked us to deliver it later.',
    },
    stopHint: 'Reply STOP to end these messages.',
    askWant: 'Do you still want it? If yes, which day and time suits you?',
    askAddress: 'Please send your house number and street, a nearby landmark and the 6-digit pincode.',
    askLine1: 'What is your house or flat number and street?',
    askLandmark: 'What is a landmark near you?',
    askPincode: 'What is the 6-digit pincode?',
    badPincode: 'That pincode does not look complete. A pincode has 6 digits. Could you check it?',
    notServed: (p) => `Sorry, we do not deliver to pincode ${p}. Could you check it, or give another one?`,
    askPayment: 'Would you like to pay online, or choose another day and keep the cash ready?',
    askRefused: 'Should we deliver it again, or cancel it and send it back?',
    askDate: (d) => `Which day suits you? We can come on ${d}.`,
    askSlot: (s) => `Which time suits you: ${s}?`,
    dateNotOpen: (d) => `Sorry, we cannot deliver on that day. We can come on ${d}. Which one suits you?`,
    slotNotOpen: (s) => `Sorry, that time is not available on that day. You can choose: ${s}.`,
    askOptionalSlot: (d) => `Would you like to choose a delivery day too? We can come on ${d}.`,
    askChange: 'No problem. What should I change: the day, the address, the payment, or cancel the order?',
    confirmDelivery: (d, s) => `Deliver on ${d}, ${s}.`,
    confirmAddress: (a) => `Change the address to: ${a}.`,
    confirmPrepaid: 'Pay online instead of cash.',
    confirmCancel: 'Cancel the order and send it back.',
    isThisRight: 'Is this correct? Please reply yes or no.',
    savedDelivery: (d, s) => `Done. Your delivery is booked for ${d}, ${s}.`,
    savedAddress: 'Done. Your address is updated.',
    savedPrepaid: (l) => `Done. You can pay online here: ${l}`,
    savedCancel: 'Done. The order is cancelled and will be sent back. Sorry for the trouble.',
    saving: 'Thank you, I have noted this. Our system is slow right now. I will message you when it is saved.',
    noPromises: 'I cannot offer discounts or refunds. I can arrange another delivery, or send the order back.',
    offTopic: 'I can only help with your delivery.',
    order: (o) => `It is ${o.item} from ${o.brand}. The amount to pay is ₹${o.amount}.`,
    angry: 'I am sorry for the trouble. I will not message you further about this. If you need help, reply here and our team will assist you.',
    toHuman: 'I am passing this to our team. Someone will reply to you here.',
    stopped: 'You will not receive any more messages from us. Thank you.',
    unclear: 'Sorry, I did not understand that.',
    allSet: 'Everything is saved. Message here if you want to change something.',
    reminder: 'A quick reminder about your delivery.',
  },
  hinglish: {
    hello: (o) => `Namaste ${o.name}, main Dellivery se, aapke ${o.brand} order (${o.item}) ke baare mein.`,
    opener: {
      unreachable: 'Humne delivery ki koshish ki, lekin aapse baat nahi ho paayi.',
      address: 'Humein aapka address nahi mila.',
      payment: 'Hum delivery ke liye aaye the, lekin cash ready nahi tha.',
      refused: 'Courier ko bataya gaya ki aapko yeh order nahi chahiye.',
      later: 'Aapne delivery baad mein karne ko kaha tha.',
    },
    stopHint: 'Messages band karne ke liye STOP likhein.',
    askWant: 'Kya aapko order chahiye? Agar haan, toh kaunsa din aur time theek rahega?',
    askAddress: 'Please apna ghar number aur street, paas ka landmark aur 6 digit ka pincode bhejein.',
    askLine1: 'Aapka ghar ya flat number aur street kya hai?',
    askLandmark: 'Aapke paas ka koi landmark batayein.',
    askPincode: '6 digit ka pincode kya hai?',
    badPincode: 'Yeh pincode poora nahi lag raha. Pincode mein 6 digit hote hain. Ek baar check karein?',
    notServed: (p) => `Sorry, pincode ${p} par hum delivery nahi karte. Ek baar check karein, ya doosra pincode dein?`,
    askPayment: 'Aap online pay karna chahenge, ya kisi aur din cash ready rakhenge?',
    askRefused: 'Kya hum dobara delivery karein, ya order cancel karke wapas bhej dein?',
    askDate: (d) => `Kaunsa din theek rahega? Hum in dino aa sakte hain: ${d}.`,
    askSlot: (s) => `Kaunsa time theek rahega: ${s}?`,
    dateNotOpen: (d) => `Sorry, us din delivery nahi ho sakti. Hum in dino aa sakte hain: ${d}. Kaunsa din theek hai?`,
    slotNotOpen: (s) => `Sorry, us din yeh time available nahi hai. Aap chun sakte hain: ${s}.`,
    askOptionalSlot: (d) => `Kya aap delivery ka din bhi chunna chahenge? Hum in dino aa sakte hain: ${d}.`,
    askChange: 'Koi baat nahi. Kya badalna hai: din, address, payment, ya order cancel karna hai?',
    confirmDelivery: (d, s) => `Delivery ${d}, ${s} ko.`,
    confirmAddress: (a) => `Naya address: ${a}.`,
    confirmPrepaid: 'Cash ki jagah online payment.',
    confirmCancel: 'Order cancel karke wapas bhejna.',
    isThisRight: 'Kya yeh sahi hai? Haan ya nahi bataiye.',
    savedDelivery: (d, s) => `Ho gaya. Aapki delivery ${d}, ${s} ke liye book hai.`,
    savedAddress: 'Ho gaya. Aapka address update ho gaya hai.',
    savedPrepaid: (l) => `Ho gaya. Aap yahan online pay kar sakte hain: ${l}`,
    savedCancel: 'Ho gaya. Order cancel ho gaya hai aur wapas bhej diya jayega. Takleef ke liye maafi.',
    saving: 'Dhanyavaad, maine note kar liya hai. Abhi hamara system slow hai. Save hote hi main message karunga.',
    noPromises: 'Main discount ya refund nahi de sakta. Main dobara delivery karwa sakta hoon, ya order wapas bhej sakta hoon.',
    offTopic: 'Main sirf aapki delivery mein madad kar sakta hoon.',
    order: (o) => `Yeh ${o.brand} se ${o.item} hai. ₹${o.amount} dene hain.`,
    angry: 'Takleef ke liye maafi. Main is baare mein aur message nahi karunga. Madad chahiye ho toh yahan reply karein, hamari team madad karegi.',
    toHuman: 'Main yeh hamari team ko de raha hoon. Koi aapko yahin reply karega.',
    stopped: 'Ab aapko hamari taraf se koi message nahi aayega. Dhanyavaad.',
    unclear: 'Sorry, main samajh nahi paaya.',
    allSet: 'Sab save ho gaya hai. Kuch badalna ho toh yahan message karein.',
    reminder: 'Aapki delivery ke baare mein ek chhota sa reminder.',
  },
  hi: {
    hello: (o) => `नमस्ते ${o.name}, मैं Dellivery से, आपके ${o.brand} ऑर्डर (${o.item}) के बारे में।`,
    opener: {
      unreachable: 'हमने डिलीवरी की कोशिश की, लेकिन आपसे बात नहीं हो पाई।',
      address: 'हमें आपका पता नहीं मिला।',
      payment: 'हम डिलीवरी के लिए आए थे, लेकिन नकद तैयार नहीं था।',
      refused: 'कूरियर को बताया गया कि आपको यह ऑर्डर नहीं चाहिए।',
      later: 'आपने डिलीवरी बाद में करने को कहा था।',
    },
    stopHint: 'संदेश बंद करने के लिए STOP लिखें।',
    askWant: 'क्या आपको ऑर्डर चाहिए? अगर हाँ, तो कौन सा दिन और समय ठीक रहेगा?',
    askAddress: 'कृपया अपना मकान नंबर और गली, पास का लैंडमार्क और 6 अंकों का पिनकोड भेजें।',
    askLine1: 'आपका मकान या फ्लैट नंबर और गली क्या है?',
    askLandmark: 'अपने पास का कोई लैंडमार्क बताइए।',
    askPincode: '6 अंकों का पिनकोड क्या है?',
    badPincode: 'यह पिनकोड पूरा नहीं लग रहा। पिनकोड में 6 अंक होते हैं। कृपया एक बार जाँच लें।',
    notServed: (p) => `माफ़ कीजिए, पिनकोड ${p} पर हम डिलीवरी नहीं करते। कृपया जाँच लें या दूसरा पिनकोड दें।`,
    askPayment: 'क्या आप ऑनलाइन भुगतान करना चाहेंगे, या किसी और दिन नकद तैयार रखेंगे?',
    askRefused: 'क्या हम दोबारा डिलीवरी करें, या ऑर्डर रद्द करके वापस भेज दें?',
    askDate: (d) => `कौन सा दिन ठीक रहेगा? हम इन दिनों आ सकते हैं: ${d}।`,
    askSlot: (s) => `कौन सा समय ठीक रहेगा: ${s}?`,
    dateNotOpen: (d) => `माफ़ कीजिए, उस दिन डिलीवरी नहीं हो सकती। हम इन दिनों आ सकते हैं: ${d}। कौन सा दिन ठीक है?`,
    slotNotOpen: (s) => `माफ़ कीजिए, उस दिन यह समय उपलब्ध नहीं है। आप चुन सकते हैं: ${s}।`,
    askOptionalSlot: (d) => `क्या आप डिलीवरी का दिन भी चुनना चाहेंगे? हम इन दिनों आ सकते हैं: ${d}।`,
    askChange: 'कोई बात नहीं। क्या बदलना है: दिन, पता, भुगतान, या ऑर्डर रद्द करना है?',
    confirmDelivery: (d, s) => `डिलीवरी ${d}, ${s} को।`,
    confirmAddress: (a) => `नया पता: ${a}।`,
    confirmPrepaid: 'नकद की जगह ऑनलाइन भुगतान।',
    confirmCancel: 'ऑर्डर रद्द करके वापस भेजना।',
    isThisRight: 'क्या यह सही है? हाँ या नहीं बताइए।',
    savedDelivery: (d, s) => `हो गया। आपकी डिलीवरी ${d}, ${s} के लिए बुक है।`,
    savedAddress: 'हो गया। आपका पता बदल दिया गया है।',
    savedPrepaid: (l) => `हो गया। आप यहाँ ऑनलाइन भुगतान कर सकते हैं: ${l}`,
    savedCancel: 'हो गया। ऑर्डर रद्द हो गया है और वापस भेज दिया जाएगा। असुविधा के लिए खेद है।',
    saving: 'धन्यवाद, मैंने नोट कर लिया है। अभी हमारा सिस्टम धीमा है। सेव होते ही मैं आपको संदेश भेजूँगा।',
    noPromises: 'मैं छूट या रिफंड नहीं दे सकता। मैं दोबारा डिलीवरी करवा सकता हूँ, या ऑर्डर वापस भेज सकता हूँ।',
    offTopic: 'मैं केवल आपकी डिलीवरी में मदद कर सकता हूँ।',
    order: (o) => `यह ${o.brand} से ${o.item} है। ₹${o.amount} देने हैं।`,
    angry: 'असुविधा के लिए खेद है। मैं इस बारे में और संदेश नहीं भेजूँगा। मदद चाहिए तो यहाँ जवाब दें, हमारी टीम मदद करेगी।',
    toHuman: 'मैं यह हमारी टीम को दे रहा हूँ। कोई आपको यहीं जवाब देगा।',
    stopped: 'अब आपको हमारी ओर से कोई संदेश नहीं आएगा। धन्यवाद।',
    unclear: 'माफ़ कीजिए, मैं समझ नहीं पाया।',
    allSet: 'सब सेव हो गया है। कुछ बदलना हो तो यहाँ संदेश भेजें।',
    reminder: 'आपकी डिलीवरी के बारे में एक छोटा सा रिमाइंडर।',
  },
  ta: {
    hello: (o) => `வணக்கம் ${o.name}, உங்கள் ${o.brand} ஆர்டர் (${o.item}) பற்றி Dellivery-யிலிருந்து பேசுகிறோம்.`,
    opener: {
      unreachable: 'டெலிவரி செய்ய முயன்றோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை.',
      address: 'உங்கள் முகவரியைக் கண்டுபிடிக்க முடியவில்லை.',
      payment: 'டெலிவரிக்கு வந்தோம், ஆனால் பணம் தயாராக இல்லை.',
      refused: 'இந்த ஆர்டர் உங்களுக்கு வேண்டாம் என்று கூரியரிடம் சொல்லப்பட்டது.',
      later: 'டெலிவரியைப் பிறகு செய்யச் சொன்னீர்கள்.',
    },
    stopHint: 'செய்திகளை நிறுத்த STOP என்று அனுப்புங்கள்.',
    askWant: 'உங்களுக்கு ஆர்டர் வேண்டுமா? ஆம் என்றால், எந்த நாள், எந்த நேரம் சரியாக இருக்கும்?',
    askAddress: 'உங்கள் வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம், 6 இலக்க பின்கோடு ஆகியவற்றை அனுப்புங்கள்.',
    askLine1: 'உங்கள் வீட்டு எண் மற்றும் தெரு என்ன?',
    askLandmark: 'அருகிலுள்ள ஒரு அடையாளத்தைச் சொல்லுங்கள்.',
    askPincode: '6 இலக்க பின்கோடு என்ன?',
    badPincode: 'இந்த பின்கோடு முழுமையாக இல்லை. பின்கோடில் 6 இலக்கங்கள் இருக்கும். சரிபார்க்க முடியுமா?',
    notServed: (p) => `மன்னிக்கவும், ${p} பின்கோடுக்கு நாங்கள் டெலிவரி செய்வதில்லை. சரிபார்த்து வேறு பின்கோடு தர முடியுமா?`,
    askPayment: 'ஆன்லைனில் பணம் செலுத்த விரும்புகிறீர்களா, அல்லது வேறு நாளில் பணம் தயாராக வைத்திருப்பீர்களா?',
    askRefused: 'மீண்டும் டெலிவரி செய்யலாமா, அல்லது ஆர்டரை ரத்து செய்து திருப்பி அனுப்பலாமா?',
    askDate: (d) => `எந்த நாள் சரியாக இருக்கும்? நாங்கள் வரக்கூடிய நாட்கள்: ${d}.`,
    askSlot: (s) => `எந்த நேரம் சரியாக இருக்கும்: ${s}?`,
    dateNotOpen: (d) => `மன்னிக்கவும், அந்த நாளில் டெலிவரி செய்ய முடியாது. நாங்கள் வரக்கூடிய நாட்கள்: ${d}. எது சரியாக இருக்கும்?`,
    slotNotOpen: (s) => `மன்னிக்கவும், அந்த நாளில் இந்த நேரம் இல்லை. நீங்கள் தேர்வு செய்யலாம்: ${s}.`,
    askOptionalSlot: (d) => `டெலிவரி நாளையும் தேர்வு செய்ய விரும்புகிறீர்களா? நாங்கள் வரக்கூடிய நாட்கள்: ${d}.`,
    askChange: 'பரவாயில்லை. எதை மாற்ற வேண்டும்: நாள், முகவரி, பணம் செலுத்தும் முறை, அல்லது ஆர்டரை ரத்து செய்யவா?',
    confirmDelivery: (d, s) => `டெலிவரி: ${d}, ${s}.`,
    confirmAddress: (a) => `புதிய முகவரி: ${a}.`,
    confirmPrepaid: 'பணத்திற்குப் பதிலாக ஆன்லைன் கட்டணம்.',
    confirmCancel: 'ஆர்டரை ரத்து செய்து திருப்பி அனுப்புவது.',
    isThisRight: 'இது சரியா? ஆம் அல்லது இல்லை என்று பதிலளியுங்கள்.',
    savedDelivery: (d, s) => `முடிந்தது. உங்கள் டெலிவரி ${d}, ${s} நேரத்திற்குப் பதிவு செய்யப்பட்டது.`,
    savedAddress: 'முடிந்தது. உங்கள் முகவரி மாற்றப்பட்டது.',
    savedPrepaid: (l) => `முடிந்தது. இங்கே ஆன்லைனில் பணம் செலுத்தலாம்: ${l}`,
    savedCancel: 'முடிந்தது. ஆர்டர் ரத்து செய்யப்பட்டது, திருப்பி அனுப்பப்படும். சிரமத்திற்கு மன்னிக்கவும்.',
    saving: 'நன்றி, குறித்துக்கொண்டேன். இப்போது எங்கள் சிஸ்டம் மெதுவாக உள்ளது. சேமித்ததும் உங்களுக்குச் செய்தி அனுப்புகிறேன்.',
    noPromises: 'என்னால் தள்ளுபடி அல்லது பணத்தைத் திரும்பத் தர முடியாது. மீண்டும் டெலிவரி செய்யலாம், அல்லது ஆர்டரைத் திருப்பி அனுப்பலாம்.',
    offTopic: 'உங்கள் டெலிவரி பற்றி மட்டுமே என்னால் உதவ முடியும்.',
    order: (o) => `இது ${o.brand}-இலிருந்து ${o.item}. செலுத்த வேண்டிய தொகை ₹${o.amount}.`,
    angry: 'சிரமத்திற்கு மன்னிக்கவும். இது பற்றி இனி செய்தி அனுப்ப மாட்டேன். உதவி வேண்டுமென்றால் இங்கே பதிலளியுங்கள், எங்கள் குழு உதவும்.',
    toHuman: 'இதை எங்கள் குழுவிடம் ஒப்படைக்கிறேன். ஒருவர் இங்கேயே பதிலளிப்பார்.',
    stopped: 'இனி எங்களிடமிருந்து உங்களுக்கு எந்தச் செய்தியும் வராது. நன்றி.',
    unclear: 'மன்னிக்கவும், எனக்குப் புரியவில்லை.',
    allSet: 'அனைத்தும் சேமிக்கப்பட்டது. ஏதாவது மாற்ற வேண்டுமென்றால் இங்கே செய்தி அனுப்புங்கள்.',
    reminder: 'உங்கள் டெலிவரி பற்றிய ஒரு சிறிய நினைவூட்டல்.',
  },
};

export function reasonOf(code: string): Reason {
  if (/ADDRESS|PINCODE/.test(code)) return 'address';
  if (/COD|CASH|PAYMENT/.test(code)) return 'payment';
  if (/REFUSED|NOT_ORDERED|REJECT/.test(code)) return 'refused';
  if (/FUTURE|LATER|RESCHEDULE/.test(code)) return 'later';
  return 'unreachable';
}

/** Lists the draft and asks the customer to confirm it. */
export function confirmText(language: Language, draft: Draft): string {
  const p = PHRASES[language];
  const lines = [];
  if (draft.cancel) lines.push(p.confirmCancel);
  if (draft.address) lines.push(p.confirmAddress(place(draft.address)));
  if (draft.prepaid) lines.push(p.confirmPrepaid);
  if (draft.date && draft.slot) lines.push(p.confirmDelivery(day(language, draft.date), SLOT_NAMES[language][draft.slot]));
  return [...lines, p.isThisRight].join('\n');
}

export const text = {
  askDate: (l: Language, dates: string[]) => PHRASES[l].askDate(days(l, dates)),
  dateNotOpen: (l: Language, dates: string[]) => PHRASES[l].dateNotOpen(days(l, dates)),
  askOptionalSlot: (l: Language, dates: string[]) => PHRASES[l].askOptionalSlot(days(l, dates)),
  askSlot: (l: Language, list: Slot[]) => PHRASES[l].askSlot(slots(l, list)),
  slotNotOpen: (l: Language, list: Slot[]) => PHRASES[l].slotNotOpen(slots(l, list)),
};

/** Tells the customer that a change reached the TMS. */
export function savedText(language: Language, action: Write['action'], body: Write['body'], paymentLink = ''): string {
  const p = PHRASES[language];
  switch (action) {
    case 'reattempt': return p.savedDelivery(day(language, body.date), SLOT_NAMES[language][body.slot as Slot]);
    case 'address': return p.savedAddress;
    case 'payment-mode': return p.savedPrepaid(paymentLink);
    case 'rto': return p.savedCancel;
    case 'opt-out': return p.stopped;
  }
}
