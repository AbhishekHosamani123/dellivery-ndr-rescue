/** Movement for the shop. Everything here does nothing extra when the visitor asks for reduced motion. */

import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Shows another page and lets the browser fade between the two. `before` and `after` name the photo that moves
 * from one to the other. Older browsers just show the page.
 */
export function turnPage(change: () => void, before: () => void, after: () => void) {
  const show = () => {
    flushSync(change);
    after();
  };
  if (still.matches || document.hidden || !document.startViewTransition) return show();
  before();
  const transition = document.startViewTransition(show);
  transition.ready.catch(() => {}); // The visitor has already moved on to another page.
  transition.finished.catch(() => {});
}

/** Changes a list. Elements with the same `data-move` slide to their new places, and new ones grow in. */
export function rearrange(change: () => void) {
  const items = () => [...document.querySelectorAll<HTMLElement>('[data-move]')];
  const onScreen = (box: DOMRect) => box.bottom > 0 && box.top < innerHeight;
  if (still.matches) return change();
  const old = new Map(items().map((item) => [item.dataset.move, item.getBoundingClientRect()]));
  flushSync(change);
  const moves = items().map((item) => ({ item, from: old.get(item.dataset.move), to: item.getBoundingClientRect() }));
  for (const { item, from, to } of moves) {
    if (!onScreen(to) && !(from && onScreen(from))) continue;
    item.dataset.seen = ''; // It must not wait for the scroll animation.
    item.style.animation = 'none';
    const start = from ? { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` } : { transform: 'scale(0.9)', opacity: 0 };
    item.animate([start, {}], { duration: 400, easing: EASE });
  }
}

const root = document.documentElement;
let scrolling = false;
addEventListener('scroll', () => { if (scrolling) root.dataset.moving = ''; }, { passive: true });
/** Call it when a page is shown and in its place. Everything is visible until the visitor scrolls, also for a printer or a picture of the whole page. */
export function newPage() {
  scrolling = false;
  delete root.dataset.moving;
  requestAnimationFrame(() => { scrolling = true; }); // Our own jump to the place of the page does not count.
}
newPage();

let watcher: IntersectionObserver | undefined;

/** Use as a `ref`: the element rises in when it is first scrolled into view. Neighbours follow each other. */
export function reveal(element: HTMLElement | null) {
  if (!element) return;
  watcher ??= new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach(({ target }, index) => {
      (target as HTMLElement).style.setProperty('--wait', `${Math.min(index, 8) * 40}ms`);
      (target as HTMLElement).dataset.seen = 'moving' in root.dataset ? 'rise' : '';
      watcher!.unobserve(target);
    });
  }, { rootMargin: '0px 0px -40px' });
  watcher.observe(element);
  return () => watcher!.unobserve(element);
}

/** Keeps a bar or pill under the chosen item of a menu. The style reads --x and --w. */
export function useSlider<T extends HTMLElement>(chosen: unknown) {
  const box = useRef<T>(null);
  useEffect(() => {
    const parent = box.current!;
    const place = () => {
      const item = parent.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
      parent.style.setProperty('--x', `${item?.offsetLeft ?? 0}px`);
      parent.style.setProperty('--w', `${item?.offsetWidth ?? 0}px`);
      return item;
    };
    const item = place();
    if (item && parent.scrollWidth > parent.clientWidth) {
      parent.scrollTo({ left: item.offsetLeft - (parent.clientWidth - item.offsetWidth) / 2, behavior: still.matches ? 'auto' : 'smooth' });
    }
    const start = requestAnimationFrame(() => { parent.dataset.ready = ''; }); // The first position is not animated.
    const resized = new ResizeObserver(place); // Also runs when the web font arrives.
    resized.observe(parent);
    [...parent.children].forEach((child) => resized.observe(child));
    return () => {
      cancelAnimationFrame(start);
      resized.disconnect();
    };
  }, [chosen]);
  return box;
}

/** Sends a copy of the product photo to the cart icon. */
export function flyToCart(photo: Element | null | undefined) {
  const cart = document.querySelector('[data-cart]');
  if (still.matches || !photo || !cart) return;
  const from = photo.getBoundingClientRect();
  const to = cart.getBoundingClientRect();
  const copy = photo.cloneNode() as HTMLElement;
  copy.className = 'flying';
  Object.assign(copy.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.append(copy);
  const x = to.left + to.width / 2 - from.left - from.width / 2;
  const y = Math.max(to.top, 0) + to.height / 2 - from.top - from.height / 2;
  const size = 26 / from.width;
  copy.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${x * 0.45}px, ${y * 0.45 - 60}px) scale(${(1 + size) / 2.4})`, opacity: 1, offset: 0.5 },
    { transform: `translate(${x}px, ${y}px) scale(${size})`, opacity: 0.3 },
  ], { duration: 650, easing: EASE }).finished.catch(() => {}).finally(() => copy.remove());
}
