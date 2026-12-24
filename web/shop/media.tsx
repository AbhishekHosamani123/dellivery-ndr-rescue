/** Product photos and the shop's line icons. */

import { useState } from 'react';
import type { Product } from '../../src/catalogue';

/** A square photo. `view` picks the second photo, `sizes` tells the browser how wide it is shown. */
export function Photo({ product, view = 0, sizes = '260px', eager, alt = '' }: { product: Product; view?: number; sizes?: string; eager?: boolean; alt?: string }) {
  const [ready, setReady] = useState(false);
  const file = `/photos/${product.id}${view ? `-${view + 1}` : ''}`;
  return (
    <img className={`photo ${ready ? '' : 'loading'}`} src={`${file}-400.webp`} srcSet={`${file}-400.webp 400w, ${file}-800.webp 800w`} sizes={sizes}
      width="400" height="400" alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onLoad={() => setReady(true)} onError={() => setReady(true)} />
  );
}

const ICONS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-4 3-6 7-6s7 2 7 6z',
  heart: 'M12 20C5 15 3 11 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 2.500-2 6.500-9 11.500z',
  bag: 'M5 8h14l1 12H4zM8.500 8V7a3.500 3.500 0 0 1 7 0v1',
  search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500 21 21',
  left: 'M14 6l-6 6 6 6',
  right: 'M10 6l6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chat: 'M4 5h16v11H9l-5 4z',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  spark: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l.8 2.200L22 18l-2.200.8L19 21l-.8-2.200L16 18l2.200-.8z',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
