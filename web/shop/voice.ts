/** Speech to text with the browser's own recognition. The browser itself asks for the microphone, at the first use. */

import type { Language } from '../../src/understand';

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}
type Voice = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const Recognizer = (window as Voice).SpeechRecognition ?? (window as Voice).webkitSpeechRecognition;
const TONGUES: Record<Language, string> = { en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' };

export const canListen = !!Recognizer;

/**
 * Calls `onWords` with the words so far, and `onEnd` once, when the person stops speaking. `onEnd` gets a problem when there is one.
 * Returns a function that stops listening.
 */
export function listen(tongue: Language, onWords: (text: string) => void, onEnd: (problem?: string) => void): () => void {
  const recognition = new Recognizer!();
  let problem: string | undefined;
  recognition.lang = TONGUES[tongue];
  recognition.interimResults = true;
  recognition.onresult = ({ results }) => onWords(Array.from(results, (heard) => heard[0].transcript).join('').trim());
  recognition.onerror = ({ error }) => { problem = error; };
  recognition.onend = () => onEnd(problem);
  recognition.start();
  return () => recognition.stop();
}
