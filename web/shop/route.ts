/** The page in the address bar, and coming back to where you were. */

import { useEffect, useRef, useState } from 'react';
import { newPage, turnPage } from './motion';

/** `#/c/shirt?gender=men` has the page `c`, the argument `shirt` and the query `gender=men`. */
export interface Route { page: string; argument: string; extra: string; query: string }

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch { // Someone typed a lone % into the address.
    return part;
  }
}
function read(): Route {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [page = '', argument = '', extra = ''] = path.split('/').map(decode);
  return { page, argument, extra, query };
}

export const go = (path: string) => { location.hash = `/${path}`; };
/** Changes the address of this page without a new step for the back button. */
export const setQuery = (query: string) => history.replaceState(history.state, '', `${location.hash.split('?')[0]}${query && `?${query}`}`);

/** A product can be on a page more than once. The photo on the screen is the one that moves. */
function cardPhoto(id: string): HTMLElement | undefined {
  const photos = [...document.querySelectorAll<HTMLElement>(`.card [data-photo="${CSS.escape(id)}"]`)];
  return photos.find((photo) => {
    const { top, bottom, left, right } = photo.getBoundingClientRect();
    return bottom > 0 && top < innerHeight && right > 0 && left < innerWidth;
  });
}

/** A product's photo moves between its card and its page. */
export function useRoute(): Route {
  const [route, setRoute] = useState(read);
  const shown = useRef(route);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const heights = new Map<number, number>();
    let entry = 0;
    let latest = 0;
    const enter = () => { // Going back returns to where you were. New pages start at the top.
      const known = (history.state as { entry?: number } | null)?.entry;
      entry = known ?? ++latest;
      latest = Math.max(latest, entry);
      if (known === undefined) history.replaceState({ entry }, '');
      return heights.get(entry) ?? 0;
    };
    enter();
    const scrolled = () => heights.set(entry, scrollY);
    const change = () => {
      const old = shown.current;
      const next = read();
      shown.current = next;
      heights.set(entry, scrollY);
      const height = enter();
      turnPage(() => setRoute(next), () => {
        const card = next.page === 'p' ? cardPhoto(next.argument) : null;
        if (!card) return;
        document.querySelector<HTMLElement>('.gallery-main')?.style.setProperty('view-transition-name', 'none');
        card.style.setProperty('view-transition-name', 'photo');
      }, () => {
        scrollTo(0, height);
        newPage();
        document.querySelector<HTMLElement>('main')!.focus({ preventScroll: true }); // The keyboard and screen readers start at the new page.
        if (old.page !== 'p' || next.page === 'p') return;
        const card = cardPhoto(old.argument);
        card?.style.setProperty('view-transition-name', 'photo');
        setTimeout(() => card?.style.removeProperty('view-transition-name'), 600);
      });
    };
    addEventListener('hashchange', change);
    addEventListener('scroll', scrolled, { passive: true });
    return () => {
      removeEventListener('hashchange', change);
      removeEventListener('scroll', scrolled);
    };
  }, []);
  return route;
}
