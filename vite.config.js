import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Hosts squeeze scripts and JSON on the way out, but not models. Each .glb therefore also ships as a gzipped .glz, and `src/load.ts`
 *  gets a list of every download: a hash for the address, so that browsers may keep files for good, and the size for the progress bar. */
function downloads() {
  const files = {}, packed = new Map();
  let out = 'dist', root = '.';
  return {
    name: 'downloads', apply: 'build',
    config(c) {
      root = join(c.root ?? process.cwd(), 'public');
      for (const path of readdirSync(root, { recursive: true }).map((p) => p.replaceAll('\\', '/')).filter((p) => /\.(glb|webp|json)$/.test(p)).sort()) {
        const data = readFileSync(join(root, path)), entry = [createHash('sha256').update(data).digest('hex').slice(0, 8), data.length];
        if (path.endsWith('.glb')) { const z = gzipSync(data, { level: 9 }); packed.set(path.replace(/glb$/, 'glz'), z); entry.push(z.length); }
        files[path] = entry;
      }
      return { define: { __FILES__: JSON.stringify(files) } };
    },
    configResolved(c) { out = join(c.root, c.build.outDir); },
    closeBundle() { for (const [path, z] of packed) writeFileSync(join(out, path), z); },
  };
}
export default { build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, plugins: [downloads()] };
