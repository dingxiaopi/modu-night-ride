// Downloads. What the first view needs comes first and drives the progress bar; the rest follows while the player is already riding.
import * as THREE from 'three';

const BASE = import.meta.env.BASE_URL;
let report = (_: number) => {}, due = 0, got = 0;
export const onProgress = (f: (share: number) => void) => { report = f; };
/** Fetches a file. `size` (bytes, roughly) counts it towards the progress bar. */
export async function grab(path: string, size = 0) {
  due += size;
  for (let go = 0; ; go++) {
    let mine = 0;
    try {
      const r = await fetch(BASE + path, { priority: path.startsWith('tex/') ? 'low' : 'auto' });
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      if (!r.body || !size) return await r.arrayBuffer();
      const parts: Uint8Array[] = [], reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        const step = Math.min(value.length, size - mine); mine += step; got += step; report(got / due);
      }
      got += size - mine; mine = size; report(got / due);
      return await new Blob(parts as BlobPart[]).arrayBuffer();
    } catch (e) { // a dropped connection should not end the game before it starts
      got -= mine;
      if (go > 2) throw e;
      await new Promise((ok) => setTimeout(ok, 700 * 2 ** go));
    }
  }
}

const textures = new Map<string, THREE.Texture>(), pending: Promise<void>[] = [];
/** A repeating texture from public/tex. It fills in when the picture arrives; `size` makes the start wait for it. */
export function tex(name: string, srgb = true, size = 0) {
  let t = textures.get(name);
  if (!t) {
    const made = (t = new THREE.Texture());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, t);
    const load = grab(`tex/${name}.webp`, size).then(async (b) => {
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([b], { type: 'image/webp' }));
      await image.decode();
      made.image = image; made.needsUpdate = true;
    });
    if (size) pending.push(load); else load.catch((e) => console.warn(e));
  }
  return t;
}
/** Starts the pictures of the ground and walls; resolves once they are all here. */
export function firstTextures() {
  for (const [name, srgb, kb] of [['asphalt_02_diff', true, 366], ['asphalt_02_nor_gl', false, 362], ['granite_tile_03_diff', true, 294], ['granite_tile_03_nor_gl', false, 95], ['leafy_grass_diff', true, 332],
    ['grey_plaster_02_diff', true, 326], ['white_sandstone_blocks_02_diff', true, 244], ['bark_platanus_diff', true, 212]] as const) tex(name, srgb, kb * 1000);
  return Promise.all(pending).then(() => [...textures.values()].filter((t) => t.image));
}

/** The night panorama used for reflections, unpacked from 8 bits (see scripts/pack-textures.html). Its lamps stop at 3: brighter ones blew out in windscreens. */
export async function panorama() {
  const image = await createImageBitmap(new Blob([await grab('tex/shanghai_bund.webp', 80000)], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = image.width; c.height = image.height; g.drawImage(image, 0, 0);
  const p = g.getImageData(0, 0, c.width, c.height).data, d = new Uint16Array(p.length), table = Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(3 * (i / 255) ** 2)), one = THREE.DataUtils.toHalfFloat(1);
  for (let i = 0; i < p.length; i++) d[i] = i % 4 === 3 ? one : table[p[i]];
  const t = new THREE.DataTexture(d, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.flipY = true; t.needsUpdate = true;
  return t;
}
