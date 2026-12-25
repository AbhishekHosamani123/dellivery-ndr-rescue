/** Parts that the conversation with Shopi and the rescue chat share. */

import type { ReactNode } from 'react';
import { Icon } from './media';

export const onPhone = () => matchMedia('(max-width: 640px)').matches;
export const linkTo = (page: string) => `#/${page.split('/').map(encodeURIComponent).join('/')}`;

const SIGNS = {
  mic: 'M12 15a3.500 3.500 0 0 0 3.500-3.500v-5a3.500 3.500 0 0 0-7 0v5A3.500 3.500 0 0 0 12 15zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3',
  send: 'M12 20V5M6 11l6-6 6 6',
  again: 'M4.500 12a7.500 7.500 0 1 0 2.200-5.300M4 4v4h4',
};
export const Sign = ({ name }: { name: keyof typeof SIGNS }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SIGNS[name]} /></svg>
);

/** `children` are more buttons, before the one that closes the panel. */
export function Head({ icon, name, tag, text, onClose, children }: { icon: 'spark' | 'truck'; name: string; tag: string; text: string; onClose: () => void; children?: ReactNode }) {
  return (
    <header className="sa-head">
      <span className="sa-logo"><Icon name={icon} /></span>
      <div><strong>{name}</strong> <em>{tag}</em><p>{text}</p></div>
      {children}
      <button onClick={onClose} aria-label="Close the assistant"><Icon name="close" /></button>
    </header>
  );
}
