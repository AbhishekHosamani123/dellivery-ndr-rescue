/** One character of a figure that can roll. */
export interface Digit { char: string; /** What stood here before. */ old: string; up: boolean; /** The change in which it came. 0 is the first text. */ turn: number }

const figure = (text: string) => Number(text.replace(/[^\d.]/g, ''));

/** The characters after the figure changed. Places count from the right, because figures grow on the left. A character that stays is not touched, so it does not move. */
export function roll(before: Digit[], text: string, turn: number): Digit[] {
  const up = figure(text) > figure(before.map(({ char }) => char).join(''));
  return [...text].map((char, at) => {
    const was = before[before.length - text.length + at];
    return was?.char === char ? was : { char, old: was?.char ?? '', up, turn };
  });
}
