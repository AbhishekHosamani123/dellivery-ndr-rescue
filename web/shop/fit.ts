/** Body measures for each size. A guide only, because every cut is a little different. */

import { sizesOf, type Product } from '../../src/catalogue';

export interface Fit { measure: string; how: string; unit: 'inches' | 'cm'; rows: { size: string; upTo: number }[] }

const CHEST = { men: [36, 38, 40, 42, 44], women: [34, 36, 38, 40, 42] };
const FOOT = [24.5, 25.5, 26, 27, 28, 29];

export function fitOf(product: Pick<Product, 'kind' | 'gender' | 'group'>): Fit {
  const rows = (measures: number[]) => sizesOf(product).map((size, index) => ({ size, upTo: measures[index] }));
  if (product.group === 'footwear') return { measure: 'Foot length', how: 'Stand on paper, and measure from the heel to the longest toe. Our sizes are Indian (UK) sizes.', unit: 'cm', rows: rows(FOOT) };
  if (product.kind === 'jeans') return { measure: 'Waist', how: 'Measure where you wear your jeans.', unit: 'inches', rows: rows(sizesOf(product).map(Number)) };
  return { measure: 'Chest', how: 'Measure around the widest part, under your arms.', unit: 'inches', rows: rows(CHEST[product.gender === 'women' ? 'women' : 'men']) };
}

/** The smallest size that is wide enough, or nothing when the measure is outside our sizes. */
export const sizeFor = ({ rows }: Fit, measure: number) => (measure > rows[0].upTo * 0.8 ? rows.find(({ upTo }) => measure <= upTo)?.size : undefined);
