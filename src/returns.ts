/** The rules for sending something back. The shop and the server share them. */

import type { ShopOrder } from './orders.ts';

export const RETURN_DAYS = 7;
export const RETURN_REASONS = {
  size: 'The size does not fit',
  look: 'It looks different from the photos',
  damaged: 'It is damaged or does not work',
  wrong: 'I got the wrong product',
  mind: 'I changed my mind',
};
export type ReturnReason = keyof typeof RETURN_REASONS;

export const mayReturn = ({ status, history }: Pick<ShopOrder, 'status' | 'history'>, now: number) =>
  status === 'delivered' && now - history.at(-1)!.at < RETURN_DAYS * 86_400_000;
