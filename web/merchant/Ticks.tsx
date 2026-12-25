import type { Tick } from '../../src/chats';

const LOOK: Record<Tick, [string, string]> = {
  waiting: ['Waiting', 'M9 1.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM9 3.500V6l1.700 1.100'],
  sent: ['Sent', 'M4 6.500 7.300 9.800 14 2.500'],
  delivered: ['Delivered', 'M1.500 6.500 4.800 9.800 11.500 2.500M7.500 9.200l.6.6 6.700-7.300'],
  read: ['Read', 'M1.500 6.500 4.800 9.800 11.500 2.500M7.500 9.200l.6.6 6.700-7.300'],
  failed: ['Not sent', 'M9 1.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM9 3.700v2.600M9 8.300v.1'],
};

/** The marks that WhatsApp shows, always with their word. */
export const Ticks = ({ tick }: { tick: Tick }) => <span className={`ticks ${tick}`}><svg viewBox="0 0 17 12" aria-hidden="true"><path d={LOOK[tick][1]} /></svg>{LOOK[tick][0]}</span>;
