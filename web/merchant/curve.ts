/** Lines for charts. */

export type Dot = [x: number, y: number];

/** How steep the curve is at each point, so that it never goes above or below its neighbours. */
function slopes(points: Dot[]): number[] {
  const between = points.slice(1).map(([x, y], index) => (y - points[index][1]) / (x - points[index][0]));
  return points.map((_, index) => {
    const [before, after] = [between[index - 1] ?? between[0], between[index] ?? between.at(-1)!];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
}

/** A soft curve through the points. It shows no value that was not there. */
export function smooth(points: Dot[]): string {
  if (points.length < 2) return points.length ? `M${points[0][0]} ${points[0][1]}h.1` : '';
  const slope = slopes(points);
  return points.slice(1).reduce((path, [x, y], index) => {
    const [px, py] = points[index];
    const third = (x - px) / 3;
    return `${path}C${(px + third).toFixed(1)} ${(py + slope[index] * third).toFixed(1)} ${(x - third).toFixed(1)} ${(y - slope[index + 1] * third).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }, `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`);
}

/** The heights of the same curve at `count` places with the same distance. Two curves cut like this can turn into each other, however many days they have. */
export function cut(points: Dot[], count: number): number[] {
  if (points.length < 2) return Array.from({ length: count }, () => points[0]?.[1] ?? 0);
  const slope = slopes(points);
  const [first, last] = [points[0][0], points.at(-1)![0]];
  let part = 0;
  return Array.from({ length: count }, (_, index) => {
    const x = first + ((last - first) * index) / (count - 1);
    while (part < points.length - 2 && x > points[part + 1][0]) part++;
    const [[x0, y0], [x1, y1]] = [points[part], points[part + 1]];
    const width = x1 - x0;
    const t = (x - x0) / width;
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + slope[part] * width * t * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) - slope[part + 1] * width * t * t * (1 - t);
  });
}

/** Round numbers from below `low` to above `high`, for the lines of a chart. Zero is always one of them. */
export function ticks(low: number, high: number): number[] {
  const [least, most] = [Math.min(0, low), Math.max(4, high)];
  const rough = (most - least) / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((part) => part * size).find((one) => one >= rough && Number.isInteger(one))!;
  const first = Math.floor(least / step);
  return Array.from({ length: Math.ceil(most / step) - first + 1 }, (_, index) => (first + index) * step);
}
