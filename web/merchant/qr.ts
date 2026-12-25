/** Turns a text into a QR code: bytes only, up to version 20. WhatsApp's codes have about 240 characters. */

/** For versions 1 to 20: how many error correction bytes a block has, and how many blocks there are. `bits` stands in the code itself. */
const LEVELS = {
  L: { bits: 1, extra: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8] },
  M: { bits: 0, extra: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16] },
};

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Where the small squares sit, on both axes. */
function alignment(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, index) => version * 4 + 10 - index * step).reverse()];
}

/** The bytes that fit beside the fixed patterns. */
function room(version: number): number {
  const count = version === 1 ? 0 : Math.floor(version / 7) + 2;
  const squares = count ? (25 * count - 10) * count - 55 : 0;
  return Math.floor(((16 * version + 128) * version + 64 - squares - (version >= 7 ? 36 : 0)) / 8);
}

/** Multiplies in the field of 256 numbers that QR codes use. */
function times(a: number, b: number): number {
  let result = 0;
  for (let bit = 7; bit >= 0; bit--) result = (result << 1) ^ ((result >>> 7) * 0x11d) ^ (((b >>> bit) & 1) * a);
  return result;
}

/** Reed-Solomon: with these extra bytes a phone can read a code that is partly dirty. */
export function correction(data: number[], length: number): number[] {
  let divisor = [...Array<number>(length - 1).fill(0), 1];
  for (let index = 0, root = 1; index < length; index++, root = times(root, 2)) divisor = divisor.map((value, at) => times(value, root) ^ (divisor[at + 1] ?? 0));
  const rest = Array<number>(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((value, at) => { rest[at] ^= times(value, factor); });
  }
  return rest;
}

/** Adds check bits to a small number, as the format and the version need them. */
function checked(value: number, bits: number, divisor: number): number {
  let rest = value;
  const top = 1 << bits;
  for (let index = 0; index < bits; index++) rest = (rest << 1) ^ (rest & (top >> 1) ? divisor : 0);
  return (value << bits) | (rest & (top - 1));
}

/** Low is good: long lines, blocks, and shapes like a corner square make a code hard to read. */
function penalty(grid: boolean[][]): number {
  const size = grid.length;
  let points = 0;
  for (const lines of [grid, grid.map((_, x) => grid.map((row) => row[x]))]) {
    for (const line of lines) {
      const text = line.map(Number).join('');
      for (const [run] of text.matchAll(/0{5,}|1{5,}/g)) points += run.length - 2;
      const wide = `0000${text}0000`;
      for (const shape of ['00001011101', '10111010000']) for (let at = wide.indexOf(shape); at >= 0; at = wide.indexOf(shape, at + 1)) points += 40;
    }
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) points += 3;
  const dark = grid.flat().filter(Boolean).length / (size * size);
  return points + Math.floor(Math.abs(dark * 20 - 10)) * 10;
}

/** The dark squares of the code, row by row. */
export function qr(text: string, level: keyof typeof LEVELS = 'L'): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const { bits, extra, blocks } = LEVELS[level];
  const space = (version: number) => room(version) - extra[version - 1] * blocks[version - 1];
  const version = extra.findIndex((_, index) => bytes.length + (index < 9 ? 2 : 3) <= space(index + 1)) + 1;
  if (!version) throw new Error('This text is too long for a QR code.');

  // "Bytes follow", how many, the bytes, and then filling.
  const stream = [0b0100, ...(version < 10 ? [bytes.length >> 4, bytes.length & 15] : [bytes.length >> 12, (bytes.length >> 8) & 15, (bytes.length >> 4) & 15, bytes.length & 15]), ...bytes.flatMap((byte) => [byte >> 4, byte & 15]), 0];
  const data = Array.from({ length: stream.length / 2 }, (_, index) => (stream[index * 2] << 4) | stream[index * 2 + 1]);
  for (let index = 0; data.length < space(version); index++) data.push(index % 2 ? 0x11 : 0xec);

  // Blocks take turns, so that a scratch does not destroy one of them.
  const count = blocks[version - 1];
  const short = Math.floor(data.length / count);
  const parts = Array.from({ length: count }, (_, index) => {
    const longer = (at: number) => Math.max(0, at - (count - (data.length % count)));
    return data.slice(index * short + longer(index), (index + 1) * short + longer(index + 1));
  });
  const fixes = parts.map((part) => correction(part, extra[version - 1]));
  const turns = (lists: number[][]) => Array.from({ length: Math.max(...lists.map(({ length }) => length)) }, (_, at) => lists.flatMap((list) => list[at] ?? [])).flat();
  const all = [...turns(parts), ...turns(fixes)];

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = dark;
    fixed[y][x] = true;
  };
  /** Squares inside squares, around a middle point. */
  const square = (x: number, y: number, radius: number, light: number[]) => {
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) set(x + dx, y + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  for (let at = 0; at < size; at++) {
    set(6, at, at % 2 === 0);
    set(at, 6, at % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) square(x, y, 4, [2, 4]);
  const places = alignment(version);
  const last = places.length - 1;
  places.forEach((y, row) => places.forEach((x, column) => {
    if (!(row === 0 && column === 0) && !(row === 0 && column === last) && !(row === last && column === 0)) square(x, y, 2, [1]);
  }));
  const write = (chosen: number) => {
    const format = checked((bits << 3) | chosen, 10, 0x537) ^ 0x5412;
    const bit = (at: number) => ((format >> at) & 1) === 1;
    for (let at = 0; at < 15; at++) {
      const near = at < 6 ? at : at < 8 ? at + 1 : 14 - at + (at === 8 ? 1 : 0);
      if (at < 8) { set(8, near, bit(at)); set(size - 1 - at, 8, bit(at)); } else { set(near, 8, bit(at)); set(8, size - 15 + at, bit(at)); }
    }
    set(8, size - 8, true);
  };
  write(0);
  if (version >= 7) {
    const marks = checked(version, 12, 0x1f25);
    for (let at = 0; at < 18; at++) {
      const [near, far] = [Math.floor(at / 3), size - 11 + (at % 3)];
      set(near, far, ((marks >> at) & 1) === 1);
      set(far, near, ((marks >> at) & 1) === 1);
    }
  }

  // The bytes run up and down in pairs of columns, from the right.
  let at = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      for (const x of [right, right - 1]) if (!fixed[y][x]) grid[y][x] = ((all[at >> 3] >> (7 - (at++ & 7))) & 1) === 1;
    }
  }

  const masked = (chosen: number) => {
    write(chosen);
    return grid.map((row, y) => row.map((dark, x) => dark !== (!fixed[y][x] && MASKS[chosen](x, y))));
  };
  return MASKS.map((_, chosen) => masked(chosen)).reduce((best, other) => (penalty(other) < penalty(best) ? other : best));
}

/** One SVG path with all dark squares. */
export const drawing = (grid: boolean[][]) => grid.map((row, y) => [...row.map(Number).join('').matchAll(/1+/g)].map(({ index, 0: { length } }) => `M${index} ${y}h${length}v1h-${length}z`).join('')).join('');
