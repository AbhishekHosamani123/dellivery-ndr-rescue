/** Speaking and listening with what the browser has. Chrome, Edge and Safari can do both. Firefox can only speak. */

import { chooseVoice, CODES, readable, type Tongue } from './voice';

interface Ear {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
}
const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Record<string, (new () => Ear) | undefined>;
const Listener = SpeechRecognition ?? webkitSpeechRecognition;

export const canListen = Listener !== undefined;

/** Voices load a moment after the page. */
const voices = () => new Promise<SpeechSynthesisVoice[]>((resolve) => {
  const ready = () => resolve(speechSynthesis.getVoices());
  if (speechSynthesis.getVoices().length) return ready();
  speechSynthesis.addEventListener('voiceschanged', ready, { once: true });
  setTimeout(ready, 1200);
});

let turn = 0;

/** Resolves when everything is said, or false when this browser has no voice for the language. */
export async function speak(text: string, tongue: Tongue): Promise<boolean> {
  const mine = ++turn;
  const voice = 'speechSynthesis' in window ? chooseVoice(await voices(), tongue) : undefined;
  if (!voice) return false;
  // One sentence at a time, because Chrome stops a long text after 15 seconds.
  for (const sentence of readable(text).match(/[^.?!।\n]+[.?!।]*/g) ?? []) {
    if (mine !== turn) break;
    await new Promise<void>((done) => {
      const words = Object.assign(new SpeechSynthesisUtterance(sentence), { voice, lang: voice.lang, onend: () => done(), onerror: () => done() });
      speechSynthesis.speak(words);
    });
  }
  return true;
}

export function hush(): void {
  turn++;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** `heard` gives the words, or nothing after a silence. It fails when the microphone may not be used. */
export function listen(tongue: Tongue, onWords: (text: string) => void = () => {}): { heard: Promise<string>; stop: () => void } {
  const ear = new Listener!();
  let words = '';
  const heard = new Promise<string>((resolve, reject) => {
    Object.assign(ear, {
      lang: CODES[tongue], interimResults: true,
      onresult: ({ results }) => onWords(words = Array.from(results, (parts) => parts[0].transcript).join(' ').trim()),
      onerror: ({ error }) => { if (error !== 'no-speech' && error !== 'aborted') reject(new Error(error)); },
      onend: () => resolve(words),
    } satisfies Partial<Ear>);
  });
  ear.start();
  return { heard, stop: () => ear.stop() };
}
