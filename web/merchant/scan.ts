/** Reads one place along a chart with the mouse, a finger or the arrow keys. */

import { useState, type KeyboardEvent, type PointerEvent } from 'react';

export function useScan(count: number) {
  const [over, setOver] = useState<number | null>(null);
  const show = (place: number) => setOver(Math.max(0, Math.min(count - 1, place)));
  return {
    over,
    scan: {
      tabIndex: 0,
      onPointerMove: (event: PointerEvent<HTMLElement>) => { const box = event.currentTarget.getBoundingClientRect(); show(Math.floor(((event.clientX - box.left) / box.width) * count)); },
      onPointerLeave: () => setOver(null),
      onBlur: () => setOver(null),
      onKeyDown: (event: KeyboardEvent) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        show((over ?? (step > 0 ? -1 : count)) + step);
      },
    },
  };
}
