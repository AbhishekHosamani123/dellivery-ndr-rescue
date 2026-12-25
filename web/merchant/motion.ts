/** Movement for the dashboard. Nothing here moves for people who asked their computer for less movement. */

import { useLayoutEffect, useRef } from 'react';
import { landing, MOVE, pillAt, resist, type Edges } from './pill';

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

const SMOOTH = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Elements with a `data-slide` name inside this box glide to their new place when their order changes, also from one column to another.
 * `view` says what the list shows. One that arrives while it stays the same lights up for a moment, because it is news.
 */
export function useSlides<Box extends HTMLElement>(order: string, view?: string) {
  const box = useRef<Box>(null);
  const last = useRef({ order, view, places: new Map<string, [x: number, y: number]>() });
  useLayoutEffect(() => {
    if (!box.current) return;
    const before = last.current;
    const items = [...box.current.querySelectorAll<HTMLElement>('[data-slide]')];
    last.current = { order, view, places: new Map(items.map((item) => [item.dataset.slide!, [item.offsetLeft, item.offsetTop]])) };
    if (before.order === order || calm.matches) return;
    for (const item of items) {
      const was = before.places.get(item.dataset.slide!);
      if (!was) {
        if (view !== undefined && view === before.view && before.places.size) (item.matches('tr') ? [...item.children] : [item]).forEach((part) => part.animate({ backgroundColor: ['#dfdbf3', '#dfdbf3', '#fff'] }, { duration: 2400, easing: 'ease-in-out' }));
        continue;
      }
      item.getAnimations().forEach((one) => one.cancel()); // The browser starts them again when an element moves in the page.
      const [x, y] = [was[0] - item.offsetLeft, was[1] - item.offsetTop];
      if (x || y) item.animate({ transform: [`translate(${x}px, ${y}px)`, 'none'] }, { duration: 340, easing: SMOOTH });
    }
  });
  return box;
}

/** A soft ring runs out of a button after a click, so that the click is seen. */
export function ringOnClick(event: MouseEvent) {
  const button = (event.target as Element).closest('.main, .plain, .danger, .small, .chips button');
  if (button && !calm.matches) button.animate({ boxShadow: ['0 0 0 0 rgb(75 63 158 / 0.45)', '0 0 0 7px rgb(75 63 158 / 0)'] }, { duration: 420, easing: 'ease-out', composite: 'add' });
}

const CHOSEN = '[aria-current], [aria-pressed="true"]';

/** Keeps a pill under the chosen option of a row of links or buttons. It stretches on its way, and can be dragged to another option. The style reads --x and --w. */
export function usePill<Track extends HTMLElement>(chosen: string) {
  const track = useRef<Track>(null);
  const now = useRef<Edges>(null);
  const frame = useRef(0);

  const place = (edges: Edges) => {
    now.current = edges;
    track.current!.style.setProperty('--x', `${edges.left}px`);
    track.current!.style.setProperty('--w', `${edges.right - edges.left}px`);
  };
  const goal = (): Edges => {
    const { offsetLeft: left, offsetWidth } = track.current!.querySelector<HTMLElement>(CHOSEN) ?? { offsetLeft: 0, offsetWidth: 0 };
    return { left, right: left + offsetWidth };
  };
  const glide = () => {
    const from = now.current;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (!from || from.left === from.right || calm.matches) return place(goal());
    const start = performance.now();
    const step = (time: number) => {
      const ms = Math.max(0, time - start);
      place(pillAt(from, goal(), ms));
      frame.current = ms < MOVE ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
  };

  useLayoutEffect(() => {
    glide();
    const box = track.current!;
    const { left, right } = goal();
    if (box.scrollWidth > box.clientWidth) box.scrollTo({ left: (left + right - box.clientWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
  }, [chosen]);

  useLayoutEffect(() => {
    const box = track.current!;
    const resized = new ResizeObserver(() => { if (!frame.current) place(goal()); }); // Also runs when the web font arrives.
    [box, ...box.children].forEach((one) => resized.observe(one));

    function press(event: PointerEvent) {
      // On a phone, a row that is too wide scrolls instead.
      if (event.button || !(event.target as Element).closest(CHOSEN) || (event.pointerType !== 'mouse' && box.scrollWidth > box.clientWidth)) return;
      const options = [...box.children] as HTMLElement[];
      const centres = options.map((option) => option.offsetLeft + option.offsetWidth / 2);
      const first = goal();
      const [least, most] = [options[0].offsetLeft - first.left, options.at(-1)!.offsetLeft + options.at(-1)!.offsetWidth - first.right];
      let [dragged, last, at, speed] = [false, event.clientX, event.timeStamp, 0];
      const move = (next: PointerEvent) => {
        const way = next.clientX - event.clientX;
        if (!dragged && Math.abs(way) < 4) return;
        dragged = true;
        cancelAnimationFrame(frame.current);
        frame.current = 0;
        speed = ((next.clientX - last) / Math.max(1, next.timeStamp - at)) * 1000;
        [last, at] = [next.clientX, next.timeStamp];
        const shift = way < least ? least - resist(least - way, box.clientWidth) : way > most ? most + resist(way - most, box.clientWidth) : way;
        place({ left: first.left + shift, right: first.right + shift });
      };
      const drop = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', drop);
        removeEventListener('pointercancel', drop);
        if (!dragged) return;
        const swallow = (click: Event) => { click.preventDefault(); click.stopPropagation(); };
        box.addEventListener('click', swallow, { capture: true });
        const option = options[landing(centres, options.findIndex((one) => one.matches(CHOSEN)), (now.current!.left + now.current!.right) / 2, speed)];
        setTimeout(() => {
          box.removeEventListener('click', swallow, { capture: true });
          if (!option.matches(CHOSEN)) option.click();
          glide();
        });
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', drop);
      addEventListener('pointercancel', drop);
    }
    const still = (event: Event) => event.preventDefault();
    box.addEventListener('pointerdown', press);
    box.addEventListener('dragstart', still); // The browser would drag the link itself.
    return () => {
      cancelAnimationFrame(frame.current);
      resized.disconnect();
      box.removeEventListener('pointerdown', press);
      box.removeEventListener('dragstart', still);
    };
  }, []);
  return track;
}
