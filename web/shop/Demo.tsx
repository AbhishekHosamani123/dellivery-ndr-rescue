/** The film of the project, with its parts to jump to. */

import { useRef, useState } from 'react';
import { REPO } from './names';
import './buying.css';

/** Seconds from the start. */
const PARTS: [number, string][] = [
  [0, 'The problem'], [34, 'What I built'], [57, 'The customer'], [135, 'Sales recovery on WhatsApp'],
  [246, 'Failed deliveries'], [320, 'The merchant dashboard'], [456, 'Run it from ChatGPT'], [521, 'How it is built'],
];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function Demo() {
  const film = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const play = (from?: number) => {
    if (!film.current) return;
    setStarted(true);
    if (from !== undefined) film.current.currentTime = from;
    film.current.focus({ preventScroll: true });
    film.current.play().catch(() => {}); // Then the controls of the film are there to press.
  };
  return (
    <div className="demo-film">
      <h1>The demo in 10 minutes</h1>
      <p className="lead">The problem, what I built, and every important part at work. The words are also on the screen.</p>
      <div className="demo-screen">
        <video ref={film} src="/demo.mp4" poster="/demo.jpg" controls={started} playsInline preload="metadata" width={1920} height={1080}>Your browser cannot play this film.</video>
        {!started && <button type="button" aria-label="Play the demo" onClick={() => play()} />}
      </div>
      <div className="demo-parts" role="group" aria-label="Parts of the film">
        {PARTS.map(([at, name]) => <button key={at} type="button" onClick={() => play(at)}><b>{clock(at)}</b> {name}</button>)}
      </div>
      <p className="note">Filmed on a test copy with made-up people. The WhatsApp chats use a test phone. ChatGPT is the real app, connected to this shop.</p>
      <div className="buttons"><a className="solid" href="#/">Try the shop</a><a className="outline" href="/console">Open the dashboard</a><a className="outline" href={REPO}>Source code</a></div>
    </div>
  );
}
