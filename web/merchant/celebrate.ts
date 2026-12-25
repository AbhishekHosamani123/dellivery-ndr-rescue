/** Confetti for a rare big moment, like an approved campaign. */

import { calm } from './motion';

const COLOURS = ['#4b3f9e', '#6f5ce6', '#8f7dff', '#b9acff', '#e4deff'];
const PIECES = 50;
const FRAMES = 200;

/** Discs fly up from an element, or from the middle of the screen, and fall down. */
export function celebrate(from?: Element | null) {
  if (calm.matches) return;
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d')!;
  const size = devicePixelRatio;
  canvas.width = innerWidth * size;
  canvas.height = innerHeight * size;
  canvas.style.cssText = 'position: fixed; inset: 0; z-index: 60; width: 100%; height: 100%; pointer-events: none;';
  document.body.append(canvas);
  const place = from?.getBoundingClientRect() ?? { left: innerWidth / 2, top: innerHeight * 0.6, width: 0, height: 0 };
  const discs = Array.from({ length: PIECES }, (_, index) => {
    const angle = (Math.random() - 0.5) * (Math.PI / 3); // Up, and up to 30 degrees to each side.
    const speed = 12 + Math.random() * 16;
    return { x: place.left + place.width / 2, y: place.top + place.height / 2, right: Math.sin(angle) * speed, down: -Math.cos(angle) * speed, radius: 2.5 + Math.random() * 4, colour: COLOURS[index % COLOURS.length] };
  });
  let frame = 0;
  const draw = () => {
    pen.setTransform(size, 0, 0, size, 0, 0);
    pen.clearRect(0, 0, innerWidth, innerHeight);
    pen.globalAlpha = Math.min(1, (FRAMES - frame) / 50);
    for (const disc of discs) {
      disc.x += disc.right;
      disc.y += disc.down;
      disc.right *= 0.94;
      disc.down = disc.down * 0.94 + 0.32;
      pen.fillStyle = disc.colour;
      pen.beginPath();
      pen.arc(disc.x, disc.y, disc.radius, 0, Math.PI * 2);
      pen.fill();
    }
    if (++frame < FRAMES) requestAnimationFrame(draw);
    else canvas.remove();
  };
  draw();
}
