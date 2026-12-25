/** How the pill under a row of tabs moves. `usePill` puts it on the screen. */

/** The left and the right edge of the pill, in pixels. */
export interface Edges { left: number; right: number }

const LEAD = 300;
const SETTLE = 160;
/** How long one move takes. */
export const MOVE = LEAD + SETTLE;

/** Where the pill is `ms` after it left. The edge in front goes first. The one behind follows, goes 3 px too far and settles. */
export function pillAt(from: Edges, to: Edges, ms: number): Edges {
  const right = to.left + to.right >= from.left + from.right;
  const part = Math.min(1, ms / LEAD);
  const settled = 1 - (1 - Math.min(1, Math.max(0, ms - LEAD) / SETTLE)) ** 3;
  const front = 1 - (1 - part) ** 3;
  const behind = part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2;
  const between = (a: number, b: number, share: number) => a + (b - a) * share;
  const slack = (right ? 3 : -3) * (1 - settled) * behind;
  return right
    ? { left: between(from.left, to.left, behind) + slack, right: between(from.right, to.right, front) }
    : { left: between(from.left, to.left, front), right: between(from.right, to.right, behind) + slack };
}

/** Pulling past the end gets harder and harder. */
export const resist = (over: number, width: number) => (over * width * 0.55) / (width + 0.55 * over);

/** The option on which a pill lands that was let go at `centre` with `speed` (px per second). A quick flick moves at least one. */
export function landing(centres: number[], start: number, centre: number, speed: number): number {
  const aim = centre + speed * 0.12;
  const nearest = centres.reduce((best, one, index) => (Math.abs(one - aim) < Math.abs(centres[best] - aim) ? index : best), 0);
  if (nearest !== start || Math.abs(speed) < 110) return nearest;
  return Math.min(centres.length - 1, Math.max(0, start + Math.sign(speed)));
}
