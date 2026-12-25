/** Which voice reads a text, and what it reads. No browser needed, so it can be tested. */

export type Tongue = 'en' | 'hinglish' | 'hi' | 'ta';
export const CODES: Record<Tongue, string> = { en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' };

/** Leaves out links and pictures, and gives a pincode digit by digit. */
export const readable = (text: string) => text.replace(/https?:\S+/g, '').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').replace(/\b\d{6}\b/g, (code) => [...code].join(' ')).trim();

/** The most natural voice for a language: the exact country first, then online voices. */
export function chooseVoice<Voice extends { lang: string; name: string }>(list: Voice[], tongue: Tongue): Voice | undefined {
  const code = CODES[tongue];
  const points = ({ lang, name }: Voice) => (lang.replace('_', '-') === code ? 2 : 0) + (/natural|google/i.test(name) ? 1 : 0);
  return list.filter(({ lang }) => lang.startsWith(code.slice(0, 2))).sort((a, b) => points(b) - points(a))[0];
}
