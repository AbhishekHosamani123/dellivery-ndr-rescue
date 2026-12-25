/** Who is logged in. Buttons that this person may not use are not shown. The server checks it again. */

import { createContext, useContext } from 'react';
import type { OrderStatus } from '../../src/orders';
import { may, OWNER, type Actor } from '../../src/roles';

export interface Me { actor: Actor; counts: Partial<Record<OrderStatus, number>>; needsOps: number; proposals: number; apps: { name: string; canChange: boolean }[] }
export const MeContext = createContext<Me>({ actor: OWNER, counts: {}, needsOps: 0, proposals: 0, apps: [] });
export const useMe = () => {
  const me = useContext(MeContext);
  return { ...me, can: (method: string, path: string) => may(me.actor.role, method, path) };
};
