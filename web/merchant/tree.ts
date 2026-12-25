/** The menu tree: which rows hang under a section, and the lines they hang on. */

/** One row for each page. Pages with the same `under` share the row of the first one, and unfold from there. */
export function rowsOf<Page extends { under?: string }>(pages: Page[]): Page[][] {
  const rows: Page[][] = [];
  for (const page of pages) {
    const row = page.under && rows.find(([first]) => first.under === page.under);
    if (row) row.push(page);
    else rows.push([page]);
  }
  return rows;
}

/** The trunk is at `x`, the rows begin at `end`, and `y` is the middle of a row. */
export interface Trunk { x: number; end: number }

const RADIUS = 8;
const corner = (end: number) => `a${RADIUS} ${RADIUS} 0 0 0 ${RADIUS} ${RADIUS}H${end}`;

/** The way from the top of the trunk to one row. */
export const wayTo = ({ x, end }: Trunk, y: number) => `M${x} 0V${y - RADIUS}${corner(end)}`;

/** The whole tree: the trunk once, and a branch for every row. */
export const wholeTree = ({ x, end }: Trunk, rows: number[]) =>
  rows.length ? `M${x} 0V${rows.at(-1)! - RADIUS}${rows.map((y) => `M${x} ${y - RADIUS}${corner(end)}`).join('')}` : '';

/** How far the way to row `y` runs together with the way to row `other`, as a part of its own length. */
export function shared({ x, end }: Trunk, y: number, other: number): number {
  const trunk = y - RADIUS;
  return Math.min(trunk, other - RADIUS) / (trunk + (Math.PI / 2) * RADIUS + end - x - RADIUS);
}
