// Granite kerbs along every carriageway, dropped at zebra crossings and left out where streets meet.
import * as THREE from 'three';
import { LIGHT_PARS, LIGHT_UNIFORMS } from './light';
import { tex } from './load';
import { segDist, type P2, type Way } from './nav';
import type { Crossing } from './street';

const TILE = 120, STEP = 1.2;
/** Across the kerb, from the gutter outwards: distance, height, brightness. Behind the stone the paving falls back to street level. */
const PROFILE = [[0, 0, 0.45], [0.012, 0.115, 0.85], [0.035, 0.135, 1.35], [0.17, 0.135, 1.2], [0.176, 0.13, 0.75], [0.4, 0, 1]];

export function buildKerbs(roads: Way[], crossings: Crossing[], dry: (x: number, z: number) => boolean, fog: THREE.Color, density: number) {
  const ways = roads.filter((r) => !r.b && r.k !== 'service'), cells = new Map<string, { a: P2; b: P2; r: number; w: Way }[]>(), key = (x: number, z: number) => `${Math.floor(x / 30)},${Math.floor(z / 30)}`;
  for (const w of roads) for (let i = 1; i < w.p.length; i++) {
    const a = w.p[i - 1], b = w.p[i], r = w.w / 2, pad = r + 2;
    for (let x = Math.floor((Math.min(a[0], b[0]) - pad) / 30); x <= Math.floor((Math.max(a[0], b[0]) + pad) / 30); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - pad) / 30); z <= Math.floor((Math.max(a[1], b[1]) + pad) / 30); z++) { const k = `${x},${z}`, l = cells.get(k); if (l) l.push({ a, b, r, w }); else cells.set(k, [{ a, b, r, w }]); }
  }
  const open = (x: number, z: number) => !(cells.get(key(x, z)) ?? []).some((s) => segDist(x, z, s.a, s.b) < s.r + 0.16) && dry(x, z) &&
    !crossings.some((c) => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx) < 14 && Math.abs(dz) < 14 && Math.abs(dx * c.ux + dz * c.uz) < 2.7 && Math.abs(dz * c.ux - dx * c.uz) < c.half + 1.4; });
  const tiles = new Map<string, { pos: number[]; uv: number[]; col: number[]; idx: number[] }>();
  for (const w of ways) for (let i = 1; i < w.p.length; i++) {
    const a = w.p[i - 1], b = w.p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.4) continue;
    const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = Math.max(1, Math.round(l / STEP));
    for (const side of [1, -1]) {
      const o: P2 = [-u[1] * side, u[0] * side], at = (s: number, d: number): P2 => [a[0] + u[0] * s + o[0] * (w.w / 2 + d), a[1] + u[1] * s + o[1] * (w.w / 2 + d)];
      const on = Array.from({ length: n }, (_, k) => open(...at((k + 0.5) * (l / n), 0.2)) && open(...at((k + 0.5) * (l / n), 0.75)));
      for (let k = 0; k < n; k++) {
        if (!on[k]) continue;
        let e = k; while (e + 1 < n && on[e + 1] && e - k < 40) e++;
        // one run of stones; its ends slope down to the ground
        const s0 = (k * l) / n, s1 = ((e + 1) * l) / n, mid = at((s0 + s1) / 2, 0), id = `${Math.floor(mid[0] / TILE)},${Math.floor(mid[1] / TILE)}`, t = tiles.get(id) ?? { pos: [], uv: [], col: [], idx: [] };
        tiles.set(id, t);
        const cap0 = 0.35, stops: [number, number][] = s1 - s0 > 1 ? [[s0, 0.1], [s0 + cap0, 1], [s1 - 0.35, 1], [s1, 0.1]] : [[s0, 0.6], [s1, 0.6]], base = t.pos.length / 3, m = PROFILE.length;
        for (const [s, h] of stops) for (const [d, y, c] of PROFILE) { const p = at(s, d); t.pos.push(p[0], y * h, p[1]); t.uv.push(s, d); t.col.push(c, c, c); }
        for (let q = 0; q < stops.length - 1; q++) for (let j = 0; j < m - 1; j++) { const v = base + q * m + j; t.idx.push(...(side < 0 ? [v, v + m, v + 1, v + 1, v + m, v + m + 1] : [v, v + 1, v + m, v + 1, v + m + 1, v + m])); }
        k = e;
      }
    }
  }
  // lit like the ground layers in city.ts, so that stone and paving match
  const mat = new THREE.ShaderMaterial({ uniforms: { ...LIGHT_UNIFORMS, tPave: { value: tex('granite_tile_03_diff') }, fogColor: { value: fog } },
    vertexShader: 'attribute vec3 color; varying vec3 vW, vN; varying vec2 vU; varying float vC; void main(){ vU = uv; vC = color.r; vN = normal; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tPave; uniform vec3 fogColor; varying vec3 vW, vN; varying vec2 vU; varying float vC; ${LIGHT_PARS}
      void main(){ float stone = step(vU.y, .175), fw = fwidth(vU.x) + 1e-4, j = abs(fract(vU.x + .5) - .5); vec3 n = normalize(vN);
        vec3 c = mix(texture2D(tPave, vW.xz / 2.4).rgb * vec3(.4, .415, .45), texture2D(tPave, vec2(vU.x, vU.y + vW.y) / 1.1).rgb * vec3(.62, .62, .63) * (.88 + .24 * fract(sin(floor(vU.x + .5) * 71.3) * 437.5)), stone);
        c *= 1. - .6 * stone * clamp(.5 - (j - .007) / fw, 0., 1.) * min(1., .03 / fw);
        vec3 e = lampAt(vec3(vW.x, 0., vW.z), mix(vec3(0., 1., 0.), n, .7 * stone), .1) * 6.5; e /= 1. + .28 * max(e.r, max(e.g, e.b));
        c *= (vec3(.46, .52, .7) + e) * mix(1., vC, .8); float m = max(c.r, max(c.g, c.b)); c *= m > .3 ? (.3 + .32 * (1. - exp(-(m - .3) / .32))) / m : 1.;
        float d = distance(cameraPosition, vW); gl_FragColor = vec4(mix(c, fogColor, 1. - exp(-d * d * ${(density * density).toExponential(4)})), 1.); }` });
  const out = new THREE.Group();
  out.name = 'kerbs';
  for (const t of tiles.values()) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2)).setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
    g.setIndex(t.idx); g.computeVertexNormals();
    g.computeBoundingSphere();
    const mid = g.boundingSphere!.center, m = new THREE.Mesh(g, mat), lod = new THREE.LOD(); // a few centimetres of stone: nothing to see from further off
    lod.position.copy(mid); m.position.copy(mid).negate(); lod.addLevel(m, 0).addLevel(new THREE.Object3D(), 260, 0.03);
    out.add(lod);
  }
  return out;
}
