import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './media';

/** A window over the page. On a phone it comes up from below. Escape, the cross and a press beside it close it. */
export function Window({ title, className = '', onClose, children }: { title: string; className?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current!.showModal(); }, []);
  const close = () => box.current!.close();
  async function closed() { // It moves out of view before it goes.
    await Promise.allSettled(box.current!.getAnimations().map(({ finished }) => finished));
    onClose();
  }
  return (
    <dialog ref={box} className={`window ${className}`} aria-label={title} onClose={closed} onClick={(event) => { if (event.target === box.current) close(); }}>
      <div className="window-inside">
        <header><h2>{title}</h2><button className="round" onClick={close} aria-label="Close"><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}
