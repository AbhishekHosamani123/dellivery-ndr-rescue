/** Puts the demo video in KV, in pieces: node eval/film.mjs demo.mp4 [--remote] */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [path, ...where] = process.argv.slice(2);
if (!path) throw new Error('Which file? node eval/film.mjs demo.mp4 [--remote]');
const bytes = readFileSync(path);
const piece = 4 * 1024 * 1024;
const film = { size: bytes.length, piece, name: createHash('sha256').update(bytes).digest('hex').slice(0, 12) };
const folder = mkdtempSync(join(tmpdir(), 'film-'));
const put = (key, content) => {
  const file = join(folder, 'piece');
  writeFileSync(file, content);
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'kv', 'key', 'put', key, '--path', file, '--binding', 'OAUTH_KV', where.includes('--remote') ? '--remote' : '--local'], { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('Saved', key);
};
try {
  for (let index = 0; index * piece < bytes.length; index++) put(`video:${film.name}:${index}`, bytes.subarray(index * piece, (index + 1) * piece));
  put('video:film', JSON.stringify(film)); // Last, so visitors never see half a film.
} finally {
  rmSync(folder, { recursive: true, force: true });
}
