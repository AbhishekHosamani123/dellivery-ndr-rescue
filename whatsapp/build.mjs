/** Puts the Worker and the WhatsApp library into dist/index.js. Four things in the library need another form on Cloudflare. */

import { build } from 'esbuild';
import { copyFile, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const here = import.meta.dirname;
const core = dirname(createRequire(join(here, 'src/')).resolve('baileys-core'));

function swap(text, from, to) {
  if (!text.includes(from)) throw new Error(`baileys-core has changed. Not found: ${from}`);
  return text.replace(from, to);
}

const workers = {
  name: 'workers',
  setup(bundle) {
    // 1. Cloudflare opens a WebSocket with fetch, not with the package "ws".
    bundle.onResolve({ filter: /^ws$/ }, () => ({ path: join(here, 'src/socket.ts') }));
    // 2. It takes WebAssembly only as a module, not as bytes from a file.
    bundle.onLoad({ filter: /baileys-core[\\/]dist[\\/]index\.js$/ }, async ({ path }) => {
      let text = await readFile(path, 'utf8');
      text = swap(text, 'import { readFileSync } from "node:fs";', 'import simd from "./simd.wasm";');
      text = swap(text, /var wasmLocations = \{[\s\S]*?\};/.exec(text)?.[0] ?? 'var wasmLocations', '');
      text = swap(text, 'var __wasmSimdActive = initializeWasm(resolveWasm);', 'initSync({ module: simd });\nvar __wasmSimdActive = true;');
      return { contents: text, loader: 'js' };
    });
  },
};

const { metafile } = await build({
  absWorkingDir: here,
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true, format: 'esm', platform: 'node', target: 'es2024', minify: true, metafile: true, logLevel: 'warning',
  // 3. Some older packages inside call require().
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire('/');" },
  // 4. Pictures, link previews and voice notes would need these. The library works without them.
  external: ['cloudflare:*', '*.wasm', 'jimp', 'sharp', 'link-preview-js', 'audio-decode', 'better-sqlite3'],
  plugins: [workers],
});
await copyFile(join(core, 'wasm/simd.wasm'), join(here, 'dist/simd.wasm'));
console.log(`WhatsApp Worker: ${Math.round(Object.values(metafile.outputs)[0].bytes / 1024)} KB`);
