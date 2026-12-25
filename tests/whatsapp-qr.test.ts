import { describe, expect, it } from 'vitest';
import { correction, drawing, qr } from '../web/merchant/qr.ts';

/** Each row of a code as one hexadecimal number. */
const rows = (grid: boolean[][]) => grid.map((row) => BigInt(`0b${row.map(Number).join('')}`).toString(16).padStart(Math.ceil(row.length / 4), '0'));

describe('the QR code', () => {
  it('is the same as one made by another program (OpenCV), in version 1', () => {
    expect(rows(qr('Hello, Shopi', 'M'))).toEqual(`
    1fcd7f 104f41 175c5d 17515d 175b5d 105941 1fd57f 001f00 17c57c 11110d 0dfece
    1794ac 0cd261 001578 1fc526 1053ac 175853 1750f8 175fe4 10459c 1fd5d2`.trim().split(/\s+/));
  });
  it('is the same in version 7, which has two blocks and writes its version into the corners', () => {
    expect(rows(qr(`This text is long enough for version seven, which also writes its own number into the corners. ${'a'.repeat(50)}`))).toEqual(`
    1fd5c9e6797f 1057d686ca41 1746877eea5d 174e195aab5d 175691f5575d 105231144041 1fd55555557f 0018a91b9800 1cdef5f5b6f3
    0017841a9aaf 05d0d6d9bb21 172b02a11032 0fc045b5569a 1d91641aaab1 06450c5bbb81 16127abdbc10 086124b95a19 12832613b801
    04f0165b08bd 0e9f4aa112d8 15fa65f557f2 0b10ed1aab13 1b5dff5bbb5d 1d16891f1d19 03f7e5fd93f0 1db3a7409b69 09f65feb114d
    16978ca11348 19da6f5557e9 06a0475aab09 11fe0e2bb97d 19ac48211a6a 0af9275f166a 198c26c98aa6 016d1ee0bb7d 0f3c83a113ca
    136045f557fb 001e651aab19 1fc5fd5bb955 1052ab195b18 1747e7f171f3 1747a68b8bfa 1752dba8a9d6 105f49111180 1fd2451557a9`.trim().split(/\s+/));
  });
  it('adds the error correction bytes of the standard example', () => {
    expect(correction([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
  it('takes the smallest size that fits', () => {
    const version = (length: number, level?: 'L' | 'M') => (qr('x'.repeat(length), level).length - 17) / 4;
    expect([17, 18, 106, 230, 271, 321, 858].map((length) => version(length))).toEqual([1, 2, 5, 9, 10, 11, 20]);
    expect([14, 15, 213, 331, 666].map((length) => version(length, 'M'))).toEqual([1, 2, 10, 13, 20]);
    expect(() => qr('x'.repeat(859))).toThrow('too long');
  });
  it('has the three corner squares and the dotted lines between them', () => {
    const grid = qr('2@' + 'aB3/+='.repeat(40));
    const corner = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
    const at = (x: number, y: number) => Array.from({ length: 7 }, (_, row) => grid[y + row].slice(x, x + 7).map(Number).join(''));
    for (const [x, y] of [[0, 0], [grid.length - 7, 0], [0, grid.length - 7]]) expect(at(x, y)).toEqual(corner);
    for (let step = 8; step < grid.length - 8; step++) expect([grid[6][step], grid[step][6]]).toEqual([step % 2 === 0, step % 2 === 0]);
  });
  it('becomes one path for the page', () => {
    expect(drawing([[true, true, false], [false, false, true]])).toBe('M0 0h2v1h-2zM2 1h1v1h-1z');
  });
});
