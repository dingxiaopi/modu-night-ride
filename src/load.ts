// Downloads. What the first view needs comes first and drives the progress bar; the rest follows while the player is already riding.
import * as THREE from 'three';
import { COLUMNS, SURFACES, SURFACE_SHEET, TILE_SIZE, tileOrigin } from './surfaces';

const BASE = import.meta.env.BASE_URL;
/** Every download with its hash, its size and, for models, its gzipped size. Written by vite.config.js; empty on the development server. */
declare const __FILES__: Record<string, [string, number, number?]>;
let files: typeof __FILES__ = {};
try { files = __FILES__; } catch { /* development: plain files at plain addresses */ }
const unzip = (data: ArrayBuffer) => new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
let report = (_: number) => {}, due = 0, got = 0;
export const onProgress = (f: (share: number) => void) => { report = f; };
/** Fetches a file. `size` (bytes, roughly) counts it towards the progress bar. */
export async function grab(path: string, size = 0) {
  const known = files[path], small = !!known?.[2] && typeof DecompressionStream !== 'undefined';
  if (size && known) size = small ? known[2]! : known[1];
  const url = BASE + (small ? path.replace(/glb$/, 'glz') : path) + (known ? `?v=${known[0]}` : '');
  due += size;
  for (let go = 0; ; go++) {
    let mine = 0, missing = false;
    try {
      const r = await fetch(url, { priority: !size && path.startsWith('tex/') ? 'low' : 'auto' });
      if (!r.ok) {
        missing = r.status === 404 || r.status === 410;
        throw new Error(`${path}: ${r.status}`);
      }
      if (!r.body || !size) { const data = await r.arrayBuffer(); return small ? await unzip(data) : data; }
      const parts: Uint8Array[] = [], reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        const step = Math.min(value.length, size - mine); mine += step; got += step; report(got / due);
      }
      got += size - mine; mine = size; report(got / due);
      const data = await new Blob(parts as BlobPart[]).arrayBuffer();
      return small ? await unzip(data) : data;
    } catch (e) { // a dropped connection should not end the game before it starts
      got -= mine;
      if (missing || go > 2) throw e;
      await new Promise((ok) => setTimeout(ok, 700 * 2 ** go));
    }
  }
}

const textures = new Map<string, THREE.Texture>();
function makeTexture(name: string, srgb: boolean) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  textures.set(name, t);
  return t;
}

async function picture(name: string, size = 0) {
  const data = await grab(`tex/${name}.webp`, size);
  const image = new Image();
  const url = URL.createObjectURL(new Blob([data], { type: 'image/webp' }));
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

/** Materials keep this same texture when its full-resolution image arrives. */
export function tex(name: string, srgb = true) {
  const cached = textures.get(name);
  if (cached) return cached;
  const t = makeTexture(name, srgb);
  picture(name).then(image => { t.image = image; t.needsUpdate = true; }).catch(e => console.warn(e));
  return t;
}

/** Use a small version of every surface on a cold start. The independent
 * tiles preserve wrapping and the linear colour space of normal maps. */
export async function firstTextures(full: boolean) {
  const tiles = SURFACES.map(name => makeTexture(name, !name.endsWith('_nor_gl')));
  const original = async (i: number) => {
    const image = await picture(SURFACES[i]);
    const t = tiles[i];
    // WebGL storage has a fixed size. Release the smaller allocation first.
    if (t.image) t.dispose();
    t.image = image;
    t.needsUpdate = true;
  };
  if (!full) {
    try {
      const sheet = await picture(SURFACE_SHEET, 194176);
      if (sheet.width !== TILE_SIZE * COLUMNS || sheet.height !== TILE_SIZE * Math.ceil(tiles.length / COLUMNS)) {
        throw new Error('Unexpected surface sheet dimensions');
      }
      tiles.forEach((t, i) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = TILE_SIZE;
        const [x, y] = tileOrigin(i);
        canvas.getContext('2d')!.drawImage(sheet, x, y, TILE_SIZE, TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE);
        t.image = canvas;
        t.needsUpdate = true;
      });
      return { tiles, upgrade: () => {
        // Start during city assembly. A failed optional download keeps its preview.
        tiles.forEach((_, i) => original(i).catch(e => console.warn(e)));
      } };
    } catch (e) { console.warn('Loading original surfaces instead', e); }
  }
  await Promise.all(tiles.map((_, i) => original(i)));
  return { tiles, upgrade: () => {} };
}

/** The night panorama used for reflections, unpacked from 8 bits (see scripts/pack-textures.html). Its lamps stop at 3: brighter ones blew out in windscreens. */
export async function panorama() {
  const image = await createImageBitmap(new Blob([await grab('tex/shanghai_bund.webp', 80000)], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = image.width; c.height = image.height; g.drawImage(image, 0, 0); image.close();
  const W = c.width, H = c.height, p = g.getImageData(0, 0, W, H).data, d = new Uint16Array(p.length), half = THREE.DataUtils.toHalfFloat, one = half(1), v = [0, 0, 0];
  /** Adds one pixel. The floodlit fronts burnt out to lemon yellow in the photograph: back to the amber of the Bund. */
  const add = (x: number, y: number, k: number) => {
    const i = (y * W + (x % W)) * 4, r = 3 * (p[i] / 255) ** 2, q = 3 * (p[i + 1] / 255) ** 2, b = 3 * (p[i + 2] / 255) ** 2, l = r * 0.5 + q * 0.5, warm = THREE.MathUtils.clamp((Math.min(r, q) - b * 1.6) / (l + 0.02), 0, 1) * 0.9;
    v[0] += k * (r + (l * 0.86 - r) * warm); v[1] += k * (q + (l * 0.55 - q) * warm); v[2] += k * (b + (l * 0.27 - b) * warm);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // the city stands on every side: what is behind is repeated in front, dimmer
    v.fill(0); add(x, y, 1); if (y < H * 0.56) { add(x + W / 2, y, 0.4); add(x + Math.round(W * 0.27), y, 0.3); }
    const i = (y * W + x) * 4; d[i] = half(v[0]); d[i + 1] = half(v[1]); d[i + 2] = half(v[2]); d[i + 3] = one;
  }
  const t = new THREE.DataTexture(d, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.flipY = true; t.needsUpdate = true;
  return t;
}
