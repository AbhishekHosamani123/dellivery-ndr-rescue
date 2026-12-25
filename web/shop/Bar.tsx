import { useEffect, useRef, type ReactNode } from 'react';
import { rupees } from './names';

/** The price and the main button. On a phone they stay at the bottom of the screen, and --bar tells the rest of the page how much room that takes. */
export function Bar({ label, price, children }: { label: string; price: number; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { style } = document.documentElement;
    const watcher = new ResizeObserver(() => style.setProperty('--bar', getComputedStyle(bar.current!).position === 'fixed' ? `${bar.current!.offsetHeight}px` : '0px'));
    watcher.observe(bar.current!);
    return () => {
      watcher.disconnect();
      style.removeProperty('--bar');
    };
  }, []);
  return <div className="bar" ref={bar}><p>{label}<b>{rupees(price)}</b></p>{children}</div>;
}
