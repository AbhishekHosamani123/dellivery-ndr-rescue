/** The words of an offer in four languages: the standard texts, and the lines that we add on each channel. */

import { fill, GROUPS, type Group } from './growth.ts';
import { detectLanguage, type Language } from './understand.ts';

export const LANGUAGES: Record<Language, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };

const TEXTS: Record<Group, Record<Exclude<Language, 'en'>, string>> = {
  checkout: {
    hinglish: 'Namaste {name}, aapka {product} abhi bhi aapka wait kar raha hai. Code {code} lagakar {offer} off ke saath order poora karein, {until} tak.',
    hi: 'नमस्ते {name}, आपका {product} अब भी आपका इंतज़ार कर रहा है। कोड {code} लगाकर {offer} की छूट के साथ ऑर्डर पूरा करें, {until} तक।',
    ta: 'வணக்கம் {name}, உங்கள் {product} இன்னும் உங்களுக்காகக் காத்திருக்கிறது. {code} குறியீட்டுடன் {offer} தள்ளுபடியில் ஆர்டரை முடியுங்கள், {until} வரை.',
  },
  cart: {
    hinglish: 'Namaste {name}, humne aapka cart save rakha hai. {product} par {offer} off lein, code {code}, {until} tak.',
    hi: 'नमस्ते {name}, हमने आपका कार्ट सँभालकर रखा है। {product} पर {offer} की छूट लें, कोड {code}, {until} तक।',
    ta: 'வணக்கம் {name}, உங்கள் கார்ட்டைச் சேமித்து வைத்திருக்கிறோம். {product} மீது {offer} தள்ளுபடி, குறியீடு {code}, {until} வரை.',
  },
  interested: {
    hinglish: 'Namaste {name}, kya aap {product} ke baare mein soch rahe hain? Code {code} se {offer} off milega, {until} tak.',
    hi: 'नमस्ते {name}, क्या आप {product} के बारे में सोच रहे हैं? कोड {code} से {offer} की छूट मिलेगी, {until} तक।',
    ta: 'வணக்கம் {name}, {product} பற்றி இன்னும் யோசிக்கிறீர்களா? {code} குறியீட்டுடன் {offer} தள்ளுபடி, {until} வரை.',
  },
  best: {
    hinglish: 'Namaste {name}, baar baar humse shopping karne ke liye shukriya. {product} par {offer} off lein, code {code}, {until} tak.',
    hi: 'नमस्ते {name}, बार-बार हमसे ख़रीदारी करने के लिए धन्यवाद। {product} पर {offer} की छूट लें, कोड {code}, {until} तक।',
    ta: 'வணக்கம் {name}, எங்களிடம் அடிக்கடி வாங்குவதற்கு நன்றி. {product} மீது {offer} தள்ளுபடி, குறியீடு {code}, {until} வரை.',
  },
  sleeping: {
    hinglish: 'Namaste {name}, kaafi din ho gaye hain. {product} par {offer} off ke saath wapas aaiye, code {code}, {until} tak.',
    hi: 'नमस्ते {name}, काफ़ी दिन हो गए हैं। {product} पर {offer} की छूट के साथ वापस आइए, कोड {code}, {until} तक।',
    ta: 'வணக்கம் {name}, உங்களைப் பார்த்து நீண்ட நாட்கள் ஆகின்றன. {product} மீது {offer} தள்ளுபடியுடன் மீண்டும் வாருங்கள், குறியீடு {code}, {until} வரை.',
  },
  repeat: {
    hinglish: 'Namaste {name}, humein lagta hai aapko {product} pasand aayega. Code {code} se {offer} off lein, {until} tak.',
    hi: 'नमस्ते {name}, हमें लगता है कि आपको {product} पसंद आएगा। कोड {code} से {offer} की छूट लें, {until} तक।',
    ta: 'வணக்கம் {name}, {product} உங்களுக்குப் பிடிக்கும் என்று நினைக்கிறோம். {offer} தள்ளுபடி, குறியீடு {code}, {until} வரை.',
  },
  once: {
    hinglish: 'Namaste {name}, aapke pehle order ke liye shukriya. {product} par {offer} off lein, code {code}, {until} tak.',
    hi: 'नमस्ते {name}, आपके पहले ऑर्डर के लिए धन्यवाद। {product} पर {offer} की छूट लें, कोड {code}, {until} तक।',
    ta: 'வணக்கம் {name}, உங்கள் முதல் ஆர்டருக்கு நன்றி. {product} மீது {offer} தள்ளுபடி, குறியீடு {code}, {until} வரை.',
  },
};
export const standardText = (group: Group, language: Language) => (language === 'en' ? GROUPS[group].message : TEXTS[group][language]);

/** What we add to a message: how to stop, the subject and the button of an email, and how a date is written. */
const EXTRAS: Record<Language, { stop: string; subject: string; button: string; dates: string }> = {
  en: { stop: 'Reply STOP to get no more offers.', subject: '{offer} off the {product}', button: 'See my offer', dates: 'en-IN' },
  hinglish: { stop: 'Offers band karne ke liye STOP likhein.', subject: '{product} par {offer} off', button: 'Offer dekhein', dates: 'en-IN' },
  hi: { stop: 'ऑफ़र बंद करने के लिए STOP लिखें।', subject: '{product} पर {offer} की छूट', button: 'ऑफ़र देखें', dates: 'hi-IN' },
  ta: { stop: 'சலுகைகளை நிறுத்த STOP என்று அனுப்புங்கள்.', subject: '{product} மீது {offer} தள்ளுபடி', button: 'சலுகையைப் பார்க்க', dates: 'ta-IN' },
};
const HINGLISH = /\b(?:namaste|aapka|aapke|aapki|aapko|humne|liye|lein|tak|shukriya)\b/i;
/** The language of a message, read from its own words. */
export function languageOf(message: string): Language {
  const words = message.replace(/\{\w+\}/g, '');
  return HINGLISH.test(words) ? 'hinglish' : detectLanguage(words) ?? 'en';
}
/** What goes out on WhatsApp: the message, the link to the offer, and how to stop. */
export const whatsappText = (text: string, link: string) => `${text}\n\n${link}\n\n${EXTRAS[languageOf(text)].stop}`;
/** The subject and the button of the email that carries a message. */
export function emailWords(text: string, product: string, percent: number): { subject: string; button: string } {
  const { subject, button } = EXTRAS[languageOf(text)];
  return { subject: fill(subject, { name: '', product, offer: `${percent}%`, code: '', until: '' }), button };
}
/** The last day of a code, as it stands in a message. */
export const lastDay = (at: number, language: Language) => new Date(at).toLocaleDateString(EXTRAS[language].dates, { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
