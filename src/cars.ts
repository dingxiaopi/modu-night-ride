// Car bodies: one lofted shell per type with real creases, sills and bumper corners.
// Glass, lamps, grilles and shut lines are drawn analytically in the fragment shader: their edges
// stay sharp up close, and lamps, grilles and cabins are ray-cast behind the surface for real depth.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CarShape {
  len: number; w: number; roof: number; belt: number; r: number;
  front: number; rear: number;             // axle positions (z)
  cowl: number; header: number;            // windscreen base and top (z)
  tail: number; deck: number;              // rear glass top and base (z)
  hood: number; boot: number;              // heights of bonnet front edge and boot lid
  floor: number; lean: number;             // sill height, inward slope of the side glass
  plan: number; rake: number; bulge: number; // bumper corner sweep, nose slope, rear glass curvature
}
export type BodyKind = 'sedan' | 'taxi' | 'suv' | 'police' | 'mpv' | 'ev' | 'm3' | 'my';
export const SHAPES: Record<BodyKind, CarShape> = {
  sedan: { len: 4.75, w: 1.84, roof: 1.45, belt: 0.95, r: 0.335, front: 1.42, rear: -1.38, cowl: 0.98, header: 0.2, tail: -1.1, deck: -1.85, hood: 0.84, boot: 1.0, floor: 0.19, lean: 0.4, plan: 0.27, rake: 0.1, bulge: 0.02 },
  taxi: { len: 4.6, w: 1.8, roof: 1.5, belt: 0.95, r: 0.32, front: 1.38, rear: -1.3, cowl: 1.0, header: 0.36, tail: -1.12, deck: -1.6, hood: 0.86, boot: 1.0, floor: 0.2, lean: 0.33, plan: 0.17, rake: 0.05, bulge: 0.01 },
  suv: { len: 4.75, w: 1.92, roof: 1.7, belt: 1.08, r: 0.37, front: 1.42, rear: -1.36, cowl: 0.98, header: 0.36, tail: -1.85, deck: -2.16, hood: 1.0, boot: 1.12, floor: 0.25, lean: 0.3, plan: 0.21, rake: 0.05, bulge: 0.02 },
  mpv: { len: 5.1, w: 1.9, roof: 1.8, belt: 1.06, r: 0.345, front: 1.62, rear: -1.5, cowl: 1.42, header: 0.7, tail: -2.16, deck: -2.4, hood: 1.0, boot: 1.1, floor: 0.2, lean: 0.24, plan: 0.21, rake: 0.09, bulge: 0.02 },
  ev: { len: 4.35, w: 1.84, roof: 1.58, belt: 0.99, r: 0.345, front: 1.38, rear: -1.38, cowl: 1.18, header: 0.36, tail: -1.45, deck: -1.95, hood: 0.88, boot: 1.08, floor: 0.2, lean: 0.36, plan: 0.25, rake: 0.13, bulge: 0.035 },
  // cab-forward, short bonnet, one unbroken arc from windscreen to tail
  m3: { len: 4.72, w: 1.85, roof: 1.44, belt: 0.93, r: 0.342, front: 1.48, rear: -1.4, cowl: 1.26, header: 0.22, tail: -1.0, deck: -1.98, hood: 0.77, boot: 0.99, floor: 0.17, lean: 0.42, plan: 0.29, rake: 0.17, bulge: 0.05 },
  my: { len: 4.79, w: 1.92, roof: 1.62, belt: 1.02, r: 0.349, front: 1.49, rear: -1.41, cowl: 1.32, header: 0.26, tail: -1.36, deck: -2.14, hood: 0.85, boot: 1.12, floor: 0.2, lean: 0.4, plan: 0.29, rake: 0.18, bulge: 0.05 },
  police: { len: 4.8, w: 1.85, roof: 1.47, belt: 0.95, r: 0.335, front: 1.43, rear: -1.4, cowl: 1.0, header: 0.26, tail: -1.05, deck: -1.76, hood: 0.84, boot: 1.0, floor: 0.19, lean: 0.38, plan: 0.21, rake: 0.07, bulge: 0.015 },
};

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const isTesla = (k: BodyKind) => k === 'm3' || k === 'my';
const isElectric = (k: BodyKind) => k === 'ev' || isTesla(k);
const WEDGE = 0.012, BOW = 0.09, BOWR = 0.06; // belt line rise towards the tail; plan curvature of front and rear glass

/** Height of the body silhouette on the centreline: a polyline with softly rounded corners. */
function topLine(s: CarShape, z: number) {
  const L = s.len / 2, cowlY = s.belt + 0.03, p: [number, number][] = [
    [L + 1, s.hood - 0.06], [L, s.hood - 0.045], [L - 0.12, s.hood - 0.01], [mix(s.cowl, L, 0.5), mix(cowlY, s.hood, 0.36)], [s.cowl, cowlY],
    [(s.cowl + s.header) / 2, (cowlY + s.roof - 0.035) / 2 + 0.022], [s.header, s.roof - 0.035], [mix(s.header, s.tail, 0.35), s.roof], [mix(s.header, s.tail, 0.65), s.roof - 0.004],
    [s.tail, s.roof - 0.045], [(s.tail + s.deck) / 2, (s.roof - 0.045 + s.boot) / 2 + s.bulge], [s.deck, s.boot], [-L + 0.08, s.boot - 0.004], [-L, s.boot - 0.02], [-L - 1, s.boot - 0.02]];
  let sum = 0;
  for (let q = -4; q <= 4; q++) {
    const v = z + q * 0.017;
    let i = 0;
    while (p[i + 1][0] > v) i++;
    sum += mix(p[i][1], p[i + 1][1], (v - p[i][0]) / (p[i + 1][0] - p[i][0]));
  }
  return sum / 9;
}
const halfWidth = (s: CarShape, z: number) => (s.w / 2) * (1 - 0.03 * (z / (s.len / 2)) ** 2);
const beltAt = (s: CarShape, z: number) => s.belt - WEDGE * z;

/** Half cross-section from the centre of the floor, round the flank, to the centre of the roof. `fine` adds chamfered creases. */
function section(s: CarShape, z: number, fine: boolean): [number, number][] {
  const L = s.len / 2, h = halfWidth(s, z), top = topLine(s, z), by = Math.min(beltAt(s, z), top - 0.028);
  const nose = smooth(s.front + s.r, L, z), rump = smooth(-s.rear + s.r, L, -z), fl = s.floor + 0.02 * nose + 0.07 * rump;
  const cabin = clamp((top - by) / (s.roof - s.belt), 0, 1), yc = Math.min(beltAt(s, z) - 0.15, by - 0.075);
  const yr = top - mix(0.022, 0.06, smooth(0.05, 0.5, cabin)), xr = 0.925 * h - s.lean * Math.max(0, yr - by);
  const c: [number, number, number, number][] = [ // x, y, corner size, divisions of the edge that follows
    [0, fl, 0, 2], [0.86 * h, fl, 0.03, 1], [0.955 * h, fl + 0.035, 0.012, 1], [0.968 * h, fl + 0.105, 0.008, 1], [0.95 * h, fl + 0.13, 0.008, 3],
    [0.972 * h, mix(fl, yc, 0.52), 0.05, 4], [h, yc, 0.009, 3], [0.962 * h, by - 0.024, 0.014, 1], [0.925 * h, by, 0.008, 6],
    [xr, yr, 0.022, 4], [0.58 * xr, top - 0.009, 0.06, 3], [0, top, 0, 0]];
  const out: [number, number][] = [];
  c.forEach(([x, y, r, n], i) => {
    const a = c[i - 1], b = c[i + 1], at = (o: typeof a, d: number): [number, number] => { const k = Math.min(0.45, d / Math.max(1e-6, Math.hypot(o[0] - x, o[1] - y))); return [mix(x, o[0], k), mix(y, o[1], k)]; };
    if (fine && a && b) out.push(at(a, r), at(b, r)); else out.push([x, y]);
    if (!b) return;
    for (let k = 1; k < (fine ? n : i === 8 ? 2 : 1); k++) {
      const t = k / (fine ? n : 2), bow = i === 8 ? 0.05 * t * (1 - t) * cabin : 0; // side glass is slightly barrelled
      out.push([mix(x, b[0], t) + bow, mix(y, b[1], t)]);
    }
  });
  // wheel arches swell gently out of the flank
  for (const p of out) if (p[1] < by - 0.03 && p[0] > 0.8 * h) {
    const d = Math.min(Math.hypot(z - s.front, p[1] - s.r), Math.hypot(z - s.rear, p[1] - s.r)) - s.r - 0.05;
    p[0] += 0.02 * Math.exp(-Math.max(0, d) / 0.075) * smooth(0.02, 0.1, p[1] - fl);
  }
  return out;
}

/** Bumper surface: z of the nose (sign 1) or tail (sign -1) at a given point across the car. */
export function faceZ(s: CarShape, sign: number, x: number, y: number) {
  const L = s.len / 2, u = Math.abs(x) / (s.w / 2);
  let drop = s.plan * (sign > 0 ? 1 : 0.8) * Math.pow(u, 3.1);
  if (sign > 0) drop += s.rake * Math.pow(clamp((y - 0.56) / (s.hood - 0.56), 0, 1.2), 1.5) + 0.05 * clamp((0.4 - y) / 0.2, 0, 1) ** 2 + 0.02 * smooth(0.5, 0.58, y);
  else drop += 0.035 * smooth(0.57, 0.67, y) + 0.05 * clamp((y - 0.62) / (s.boot - 0.62), 0, 1.2) ** 2 - 0.022 * smooth(s.boot - 0.09, s.boot - 0.02, y) + 0.09 * clamp((0.42 - y) / 0.2, 0, 1) ** 1.5;
  return sign * (L - drop);
}
/** Maps the straight loft onto the bumper surfaces and bows the glass. */
function warp(s: CarShape, x: number, y: number, z: number): [number, number, number] {
  const L = s.len / 2, u = x / (s.w / 2), up = smooth(s.belt - 0.03, s.belt, y);
  const dz = up * u * u * (-BOW * smooth(s.header - 0.5, s.header - 0.05, z) * smooth(s.cowl + 0.38, s.cowl + 0.02, z) + BOWR * smooth(s.tail + 0.4, s.tail, z) * smooth(s.deck - 0.2, s.deck, z));
  for (const g of [1, -1]) {
    const a = g > 0 ? s.front + s.r + 0.08 : -s.rear + s.r + 0.08, d = z * g;
    if (d > a) return [x * (1 - 0.045 * ((d - a) / (L - a)) ** 2), y, g * (a + ((d - a) * (faceZ(s, g, x, y) * g - a)) / (L - a)) + dz];
  }
  return [x, y, z + dz];
}

/** Outer x of the flank at a height, for door handles and lettering. */
function sideX(s: CarShape, z: number, y: number) {
  const p = section(s, z, true);
  for (let i = p.length - 2; i > 0; i--) if (p[i][1] <= y && p[i + 1][1] >= y && p[i][0] > 0.5) return mix(p[i][0], p[i + 1][0], (y - p[i][1]) / Math.max(1e-6, p[i + 1][1] - p[i][1]));
  return s.w / 2;
}

function shell(s: CarShape, fine: boolean) {
  const L = s.len / 2, R = 0.055, NZ = fine ? 112 : 38, pos: number[] = [], idx: number[] = [];
  // stations spaced by arc length of the silhouette, so steep glass gets enough of them
  const zs: number[] = [], arc = [0], N = 1200, zAt = (i: number) => mix(-L + R, L - R, i / N);
  for (let i = 1; i <= N; i++) arc.push(arc[i - 1] + Math.hypot(zAt(i) - zAt(i - 1), topLine(s, zAt(i)) - topLine(s, zAt(i - 1))));
  for (let i = 0, k = 0; i <= NZ; i++) { while (k < N && arc[k] < (arc[N] * i) / NZ) k++; zs.push(zAt(k)); }
  const rings: [number, number][][] = [], zed: number[] = [], mid = 0.52;
  // the caps close onto a line across the bumper; the two sides overlap slightly so no gap can show
  const add = (z: number, inset: number, t: number, base: number) => {
    rings.push(section(s, base, fine).map(([x, y]) => [x * (1 - inset / 0.9) * mix(1, 0.82, t), mix(mid + (y - mid) * (1 - inset / 0.32), mid - 0.002 * Math.sign(y - mid), t)] as [number, number]));
    zed.push(z);
  };
  const caps = fine ? [1, 0.86, 0.72, 0.58, 0.45, 0.32, 0.2, 0.09] : [1, 0.6, 0.25], turn = fine ? [90, 67, 45, 22] : [90, 45];
  for (const t of caps) add(-L, R, t, -L);
  for (const a of turn) { const q = (a * Math.PI) / 180; add(-L + R - R * Math.sin(q), R * (1 - Math.cos(q)), 0, -L + R - R * Math.sin(q)); }
  for (const z of zs) add(z, 0, 0, z);
  for (const a of [...turn].reverse()) { const q = (a * Math.PI) / 180; add(L - R + R * Math.sin(q), R * (1 - Math.cos(q)), 0, L - R + R * Math.sin(q)); }
  for (const t of [...caps].reverse()) add(L, R, t, L);
  rings.forEach((r, i) => r.forEach(([x, y]) => pos.push(...warp(s, x, y, zed[i]))));
  const n = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const half = new THREE.BufferGeometry();
  half.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  half.setIndex(idx);
  half.computeVertexNormals();
  const NM = half.attributes.normal, P = half.attributes.position;
  for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 1e-4) { // weld the centreline
    const v = new THREE.Vector3(0, NM.getY(i), NM.getZ(i)).normalize();
    NM.setXYZ(i, v.x, v.y, v.z);
  }
  return mergeGeometries([half, mirrored(half)]);
}
function mirrored(g: THREE.BufferGeometry) {
  const o = g.clone().scale(-1, 1, 1), ix = o.index!.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  return o;
}
// Pieces that share the paint shader; `aux` picks the finish: 0 body, 1 mirror, 2 bright metal, 3 gloss black, 4 plain paint.
const tag = (g: THREE.BufferGeometry, aux: number) => { g.deleteAttribute('uv'); g.setAttribute('aux', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(aux), 1)); return g; };
const mirrorAt = (s: CarShape) => new THREE.Vector3(s.w / 2 + 0.075, s.belt + 0.115, s.cowl - 0.36);
const pillars = (s: CarShape) => ({ b: (s.front + s.rear) / 2 - 0.12, c: s.rear + 0.24 });
const handleY = (s: CarShape) => s.belt - 0.085;

function bodyGeometry(kind: BodyKind, fine: boolean) {
  const s = SHAPES[kind], out = [tag(shell(s, fine), 0)], m = mirrorAt(s), seg = fine ? 4 : 1, { b, c } = pillars(s);
  const both = (g: THREE.BufferGeometry, aux: number) => { const o = mirrored(g); out.push(tag(g, aux), tag(o, aux)); };
  // mirror housing tapers towards its tip and leans into the wind
  const cup = new RoundedBoxGeometry(0.215, 0.145, 0.12, seg, 0.05), q = cup.attributes.position;
  for (let i = 0; i < q.count; i++) { const t = q.getX(i) / 0.215 + 0.5; q.setXYZ(i, q.getX(i), q.getY(i) * (1 - 0.2 * t) + 0.012 * t, q.getZ(i) * (q.getZ(i) > 0 ? 1 - 0.35 * t : 1) - 0.035 * t); }
  cup.computeVertexNormals();
  both(ix(cup.translate(m.x, m.y, m.z)), 1);
  if (fine) {
    both(ix(new RoundedBoxGeometry(0.17, 0.03, 0.06, 2, 0.012).rotateZ(0.32).translate(m.x - 0.1, m.y - 0.085, m.z + 0.01)), 3);
    if (!isElectric(kind)) for (const z of [b + 0.2, c + 0.24]) {
      const x = sideX(s, z, handleY(s));
      both(ix(new RoundedBoxGeometry(0.018, 0.026, 0.2, 2, 0.008).translate(x + 0.026, handleY(s) + 0.005, z)), kind === 'sedan' || kind === 'mpv' ? 2 : 4);
      for (const e of [-0.08, 0.08]) both(ix(new THREE.BoxGeometry(0.03, 0.018, 0.02).translate(x + 0.01, handleY(s) + 0.005, z + e)), 3);
    }
  }
  if (kind !== 'taxi' && kind !== 'police') { // shark-fin aerial
    const z = s.tail + 0.16, g = new THREE.ConeGeometry(0.075, 0.075, fine ? 14 : 5, fine ? 4 : 1), v = g.attributes.position;
    for (let i = 0; i < v.count; i++) { const t = v.getY(i) / 0.075 + 0.5; v.setXYZ(i, v.getX(i) * 0.42, v.getY(i), v.getZ(i) * 1.25 - 0.075 * t * t); }
    g.computeVertexNormals();
    out.push(tag(ix(g.translate(0, topLine(s, z) + 0.03, z)), 4));
  }
  if (kind === 'suv' || kind === 'mpv' || kind === 'ev') // roof spoiler over the rear glass
  {
    const half = 0.9 * s.w / 2 - s.lean * (s.roof - s.belt - 0.06) - 0.09, g = new RoundedBoxGeometry(half * 2, 0.036, 0.2, seg, 0.016), v = g.attributes.position;
    for (let i = 0; i < v.count; i++) { const u = v.getX(i) / half; v.setXYZ(i, v.getX(i) * (v.getZ(i) < 0 ? 0.93 : 1), v.getY(i) - 0.045 * u ** 4 - (v.getZ(i) < 0 ? 0.02 : 0), v.getZ(i) + 0.07 * u * u); }
    g.computeVertexNormals();
    out.push(tag(ix(g.translate(0, topLine(s, s.tail) - 0.004, s.tail - 0.055)), 4));
  }
  return mergeGeometries(out);
}
/** RoundedBoxGeometry is not indexed; the shell is. */
function ix(g: THREE.BufferGeometry) {
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return g;
}

let env: THREE.Texture | null = null;
export const setCarEnvironment = (t: THREE.Texture) => { env = t; paints.forEach((m) => { m.envMap = t; m.needsUpdate = true; }); };
const paints = new Map<string, THREE.MeshPhysicalMaterial>();

const f = (v: number) => v.toFixed(4);
const v2 = (x: number, y: number) => `vec2(${f(x)}, ${f(y)})`;
/** Headlamps, grille and intakes. Inputs: a (distance across, continuing round the corner), y, q (ray hit inside the lamp). */
function noseGLSL(kind: BodyKind, s: CarShape) {
  const h = s.hood, W = s.w / 2, quad = (p: number[][]) => `quad(vec2(a, y), ${p.map(([x, y]) => v2(x, y)).join(', ')})`;
  const lens = (x: number, y: number, r: number, k = 1) => `lens(q.xy, ${v2(x, y)}, ${f(r)}, ${f(k)}, lampGlow, chromeM, lamp);`;
  const slats = (n: number, w: number) => `{ float b = tri(gp.y * ${f(n)}); float bar = smoothstep(${f(w)}, ${f(w + 0.12)}, b) * gm; chromeM = max(chromeM, bar); tilt.y = (fract(gp.y * ${f(n)} + .5) - .5) * 5. * bar; }`;
  switch (kind) {
    case 'sedan': return `
      lamp = ${quad([[0.44, h - 0.165], [0.86, h - 0.175], [1.13, h - 0.075], [0.47, h - 0.105]])};
      gr = max(abs(y - ${f(h - 0.185)}) - .1, sd - .4 - (y - ${f(h - 0.185)}) * .35); low = max(abs(y - .29) - .05, sd - .52 + (y - .29) * .8);
      side = ${`quad(vec2(a, y), vec2(.68, .27), vec2(.94, .3), vec2(.99, .44), vec2(.74, .36))`};
      GRILLE ${slats(24, 0.42)} chromeM = max(chromeM, aa(abs(gr) - .009));
      LAMP ${lens(0.58, h - 0.137, 0.026)} ${lens(0.7, h - 0.137, 0.026)} lampGlow += lm * vec3(.9, .95, 1.) * aa(abs(lamp + .014) - .0045) * step(y, ${f(h - 0.135)}) * 2.4;`;
    case 'police': return `
      lamp = ${quad([[0.47, h - 0.19], [0.9, h - 0.18], [1.06, h - 0.07], [0.47, h - 0.09]])};
      gr = max(abs(y - ${f(h - 0.145)}) - .058, sd - .455); low = max(abs(y - .315) - .07, sd - .44 + (y - .31) * .5);
      side = rbox(vec2(a, y), vec2(.76, .33), vec2(.16, .05), .02);
      GRILLE ${slats(28, 0.55)} chromeM = max(chromeM, aa(abs(gr) - .006));
      LAMP ${lens(0.6, h - 0.135, 0.034)} ${lens(0.76, h - 0.13, 0.028, 0.5)} lampGlow += lm * vec3(.9, .95, 1.) * aa(abs(y - ${f(h - 0.172)}) - .005) * 1.8;`;
    case 'taxi': return `
      lamp = ${quad([[0.45, h - 0.205], [0.92, h - 0.2], [1.02, h - 0.075], [0.45, h - 0.08]])};
      gr = rbox(vec2(sd, y), vec2(0., ${f(h - 0.14)}), vec2(.41, .055), .015); low = rbox(vec2(sd, y), vec2(0., .3), vec2(.55, .055), .02);
      side = length(vec2(a - .72, y - .31)) - .045;
      GRILLE trimM = max(trimM, gm); { float b = smoothstep(.45, .7, tri(gp.y * 34.)); Hs += b * .012 * gm; lampGlow += b * gm * vec3(.05, .052, .056); } chromeM = max(chromeM, max(aa(abs(gr) - .007), aa(max(abs(sd) - .012, gr))));
      trimM = max(trimM, aa(abs(y - .475) - .022)); Hs += .01 * smoothstep(.03, .02, abs(y - .475));
      LAMP ${lens(0.62, h - 0.14, 0.047, 0.8)} ${lens(0.77, h - 0.14, 0.035, 0.3)} lampGlow += lm * vec3(1., .45, .05) * aa(.86 - a) * .3;`;
    case 'suv': return `
      lamp = ${quad([[0.5, h - 0.175], [0.95, h - 0.16], [1.1, h - 0.075], [0.5, h - 0.115]])};
      gr = max(max(abs(y - ${f(h - 0.225)}) - .15, sd - .47 + abs(y - ${f(h - 0.19)}) * .55), -1.); low = max(abs(y - .4) - .055, sd - .5 - (y - .4) * .5);
      side = ${`quad(vec2(a, y), vec2(.7, .5), vec2(.92, .47), vec2(.97, .66), vec2(.78, .64))`};
      GRILLE { float net = max(tri(gp.x * 9. + gp.y * 15.), tri(gp.x * 9. - gp.y * 15.)); net = smoothstep(.66, .8, net) * gm; lampGlow += net * vec3(.035, .037, .042); }
      chromeM = max(chromeM, max(aa(abs(gr + .006) - .013), gm * aa(abs(y - ${f(h - 0.19)}) - .014)));
      chromeM = max(chromeM, .8 * aa(rbox(vec2(sd, y), vec2(0., .315), vec2(.42, .022), .015)));
      LAMP ${lens(0.64, h - 0.142, 0.024)} ${lens(0.74, h - 0.139, 0.024)} ${lens(0.84, h - 0.136, 0.022, 0.6)} lampGlow += lm * vec3(.9, .95, 1.) * aa(abs(lamp + .012) - .005) * step(${f(h - 0.142)}, y) * 2.2;
      lampGlow += vec3(1., .85, .6) * smoothstep(.035, .01, length(vec2(a - .82, y - .56))) * .7;`;
    case 'mpv': return `
      lamp = ${quad([[0.53, h - 0.19], [0.95, h - 0.17], [1.1, h - 0.06], [0.53, h - 0.1]])};
      gr = max(abs(y - ${f(h - 0.265)}) - .185, sd - .5 - (y - ${f(h - 0.265)}) * .18); low = max(abs(y - .29) - .042, sd - .62);
      side = ${`quad(vec2(a, y), vec2(.7, .37), vec2(.93, .37), vec2(.96, .68), vec2(.86, .68))`};
      GRILLE { float b = tri(sd * 15.); float bar = smoothstep(.48, .6, b) * gm; chromeM = max(chromeM, bar); tilt.x = (fract(sd * 15. + .5) - .5) * 5. * bar * sign(vP.x); } chromeM = max(chromeM, aa(abs(gr + .004) - .013));
      chromeM = max(chromeM, aa(abs(side) - .006));
      LAMP ${lens(0.64, h - 0.142, 0.027)} ${lens(0.76, h - 0.138, 0.027)} lampGlow += lm * vec3(.95, .97, 1.) * aa(abs(y - ${f(h - 0.097)} - (a - .55) * .055) - .006) * 2.4;`;
    case 'ev': return `
      lamp = ${quad([[0.6, 0.47], [0.9, 0.5], [0.96, 0.6], [0.63, 0.59]])};
      gr = 1.; low = max(abs(y - .3) - .062, sd - .58 + (y - .3) * .9); side = 1.;
      float strip = rbox(vec2(a, y), vec2(0., ${f(h - 0.135)}), vec2(1.12, .024), .02); glossM = max(glossM, aa(strip)); Hs -= .006 * smoothstep(.004, -.006, strip);
      lampGlow += vec3(.86, .94, 1.) * (aa(abs(y - ${f(h - 0.13)}) - .0055) * step(a, 1.09) * 1.7 + aa(max(abs(y - ${f(h - 0.135)}) - .013, abs(a - .9) - .13)) * 2.2);
      LAMP ${lens(0.7, 0.54, 0.028)} ${lens(0.81, 0.545, 0.024, 0.7)}`;
    case 'm3': return `
      lamp = ${quad([[0.5, h - 0.15], [0.8, h - 0.165], [1.1, h - 0.045], [0.93, h - 0.045]])};
      gr = 1.; low = max(abs(y - .29) - .048, sd - .66 + (y - .29) * 1.2); side = quad(vec2(a, y), vec2(.87, .29), vec2(.98, .31), vec2(1., .47), vec2(.93, .42));
      H += .012 * smoothstep(.0, .05, y - .44 - .1 * sd) * smoothstep(.75, .55, y);
      LAMP ${lens(0.72, h - 0.128, 0.02)} ${lens(0.82, h - 0.108, 0.02)} lampGlow += lm * vec3(.9, .95, 1.) * aa(abs(lamp + .011) - .004) * step(${f(0.78)}, a + (y - ${f(h - 0.1)}) * 3.) * 2.4;`;
    case 'my': return `
      lamp = 1.; gr = 1.; low = max(abs(y - .33) - .065, sd - .6 + (y - .33) * .9); side = quad(vec2(a, y), vec2(.66, .47), vec2(.97, .47), vec2(1., .59), vec2(.7, .57));
      float strip = rbox(vec2(a, y + a * a * .012), vec2(0., ${f(h - 0.105)}), vec2(1.13, .019), .015); glossM = max(glossM, aa(strip)); Hs -= .006 * smoothstep(.004, -.006, strip);
      lampGlow += vec3(.9, .95, 1.) * aa(abs(strip + .012) - .004) * smoothstep(1.13, 1., a) * (.5 + 1.9 * smoothstep(.55, .7, a));
      GRILLE lens(q.xy, vec2(.76, .525), .021, 1., lampGlow, chromeM, side); lens(q.xy, vec2(.86, .53), .021, .8, lampGlow, chromeM, side);`;
  }
  return `/* ${W} */`;
}
/** Tail lamps, boot details and rear bumper. */
function tailGLSL(kind: BodyKind, s: CarShape) {
  const b = s.boot, quad = (p: number[][]) => `quad(vec2(a, y), ${p.map(([x, y]) => v2(x, y)).join(', ')})`;
  const pipes = `{ float e = rbox(vec2(sd, y), vec2(.56, .33), vec2(.075, .03), .028); chromeM = max(chromeM, aa(abs(e) - .009)); black = max(black, aa(e + .008)); Hs += .012 * smoothstep(.012, .004, abs(e)); }`;
  switch (kind) {
    case 'sedan': return `
      tl = ${quad([[0.34, b - 0.17], [0.95, b - 0.24], [1.14, b - 0.075], [0.38, b - 0.11]])}; diff = max(y - .4 - .04 * step(.5, sd), sd - .72);
      guide = max(aa(abs(tl + .016) - .006), aa(abs(y - ${f(b - 0.142)} + (a - .4) * .02) - .005) * step(.42, a)); chromeM = max(chromeM, aa(abs(y - ${f(b - 0.105)}) - .006) * step(sd, .4)); ${pipes}`;
    case 'police': return `
      tl = ${quad([[0.5, b - 0.23], [0.98, b - 0.23], [1.08, b - 0.07], [0.5, b - 0.075]])}; diff = max(y - .36, sd - .6);
      guide = max(aa(abs(y - ${f(b - 0.105)}) - .009), aa(abs(y - ${f(b - 0.195)}) - .009)); white = step(.5, a) * step(a, .64) * step(abs(y - ${f(b - 0.15)}), .025);`;
    case 'taxi': return `
      tl = ${quad([[0.6, b - 0.31], [0.97, b - 0.31], [1.0, b - 0.06], [0.6, b - 0.06]])}; diff = rbox(vec2(sd, y), vec2(0., .47), vec2(.9, .03), .01);
      guide = aa(rbox(vec2(a, y), vec2(.8, ${f(b - 0.11)}), vec2(.15, .025), .01)) * .55; white = step(abs(y - ${f(b - 0.265)}), .03); amber = step(abs(y - ${f(b - 0.19)}), .032);`;
    case 'suv': return `
      tl = min(${quad([[0.52, b - 0.175], [1.0, b - 0.2], [1.1, b - 0.07], [0.52, b - 0.11]])}, ${quad([[0.86, b - 0.36], [0.97, b - 0.36], [1.1, b - 0.1], [0.84, b - 0.12]])}); diff = max(y - .52, sd - 1.);
      guide = aa(abs(tl + .02) - .008); chromeM = max(chromeM, .8 * aa(rbox(vec2(sd, y), vec2(0., .36), vec2(.5, .035), .02))); trimM = max(trimM, aa(rbox(vec2(sd, y), vec2(0., ${f(b - 0.14)}), vec2(.55, .02), .01)));`;
    case 'mpv': return `
      tl = ${quad([[0.72, b - 0.42], [0.96, b - 0.42], [1.1, b - 0.02], [0.78, b - 0.02]])}; diff = max(y - .36, sd - .75);
      guide = max(aa(abs(tl + .025) - .007), aa(tri(y * 9.) - .22) * step(.86, a)); chromeM = max(chromeM, aa(rbox(vec2(sd, y), vec2(0., ${f(b - 0.13)}), vec2(.76, .02), .01)));`;
    case 'ev': return `
      tl = rbox(vec2(a, y), vec2(0., ${f(b - 0.13)}), vec2(1.14, .032), .02); diff = max(y - .42, sd - .7 + (y - .4) * .5);
      guide = max(aa(abs(y - ${f(b - 0.13)}) - .006), aa(max(abs(y - ${f(b - 0.13)}) - .018, abs(tri(a * 14.) - .5) - .28)) * step(.66, a));`;
    default: return `
      { vec2 c = vec2(a, y - (a - .6) * .1); tl = quad(c, ${v2(0.42, b - 0.215)}, ${v2(1.0, b - 0.225)}, ${v2(1.15, b - 0.12)}, ${v2(0.5, b - 0.125)}); }
      diff = max(y - ${kind === 'my' ? '.44' : '.39'}, sd - .74 + (y - .3) * .4); guide = aa(abs(tl + .014) - .007) * max(step(.88, a), step(y - (a - .6) * .1, ${f(b - 0.18)})); white = step(a, .68) * step(${f(b - 0.175)}, y - (a - .6) * .1) * .6;`;
  }
}

// Street lamps mirrored in lacquer are near-infinite points; roll them off so bloom does not swallow the car.
const KNEE = 'vec3 lit = outgoingLight - totalEmissiveRadiance; float peak = max(lit.r, max(lit.g, lit.b)); if (peak > .5) lit *= (.5 + (peak - .5) / (1. + (peak - .5) * 1.8)) / peak; outgoingLight = lit + totalEmissiveRadiance;\n';
/** `parked` is for instanced cars in the car parks: lamps off, nobody at the wheel. */
function paintMaterial(kind: BodyKind, color: number, parked = false) {
  const key = kind + color + parked, hit = paints.get(key);
  if (hit) return hit;
  const s = SHAPES[kind], L = s.len / 2, tesla = isTesla(kind), ev = isElectric(kind), { b: bp, c: cp } = pillars(s), m0 = mirrorAt(s), hy = handleY(s);
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, envMap: env, envMapIntensity: 0.6 });
  const sub = (src: string, at: string, to: string) => { if (!src.includes(at)) console.error('car shader: missing ' + at); return src.replace(at, () => to); };
  m.customProgramCacheKey = () => 'car-' + kind + parked;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sub(sh.vertexShader, '#include <common>', '#include <common>\nattribute float aux; varying vec3 vP; varying vec3 vNo; varying vec3 vCam; varying float vAux;');
    // the model matrix is rigid, so its transpose is its inverse
    sh.vertexShader = sub(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vNo = normal; vAux = aux; \n      mat4 body = modelMatrix;\n      #ifdef USE_INSTANCING\n      body = modelMatrix * instanceMatrix;\n      #endif\n      vCam = transpose(mat3(body)) * (cameraPosition - body[3].xyz);');
    let fs = sub(sh.fragmentShader, '#include <common>', `#include <common>
      uniform mat3 normalMatrix; varying vec3 vP; varying vec3 vNo; varying vec3 vCam; varying float vAux;
      const float L = ${f(L)}, W2 = ${f(s.w / 2)}, BELT = ${f(s.belt)}, ROOF = ${f(s.roof)}, HOOD = ${f(s.hood)}, BOOT = ${f(s.boot)}, RW = ${f(s.r)}, ZF = ${f(s.front)}, ZR = ${f(s.rear)};
      const float COWL = ${f(s.cowl)}, HEAD = ${f(s.header)}, TAIL = ${f(s.tail)}, DECK = ${f(s.deck)}, FL = ${f(s.floor)}, LEAN = ${f(s.lean)}, BP = ${f(bp)}, CP = ${f(cp)};
      float aa(float d){ float w = max(fwidth(d), 1e-4); return clamp(.5 - d / w, 0., 1.); }
      float tri(float x){ return abs(fract(x) - .5) * 2.; }
      float rbox(vec2 p, vec2 c, vec2 b, float r){ vec2 q = abs(p - c) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      float edge(vec2 p, vec2 a, vec2 b){ vec2 d = normalize(b - a); return dot(p - a, vec2(d.y, -d.x)); }
      float smax(float a, float b){ float h = max(.014 - abs(a - b), 0.); return max(a, b) + h * h * 18.; }
      float quad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d){ return smax(smax(edge(p, a, b), edge(p, b, c)), smax(edge(p, c, d), edge(p, d, a))); }
      // projector lamp: bright core, glass rim and a polished bowl around it
      void lens(vec2 p, vec2 c, float r, float k, inout vec3 glow, inout float chrome, float inside){
        float e = length(p - c), on = aa(inside + .004);
        glow += on * k * vec3(1., .96, .88) * (smoothstep(r, r * .25, e) * 3.4 + smoothstep(.0035, 0., abs(e - r * 1.06)) * .5);
        glow += on * k * vec3(.5, .55, .62) * smoothstep(r * 1.75, r * 1.1, e) * .16 * (1. + .8 * sin(atan(p.y - c.y, p.x - c.x) * 2. + 1.));
      }
      float windows(vec2 zy, float bY, float rY){
        float g = max(bY - zy.y, zy.y - rY);
        g = smax(g, edge(zy, vec2(COWL - .21, bY), vec2(HEAD - .15, rY)));
        return smax(g, edge(zy, vec2(TAIL + .1, rY), vec2(DECK + ${f(s.tail - s.deck > 0.4 ? 0.34 : 0.2)}, bY)));
      }
      // solid seat part with rounded edges as seen from front or back; returns distance and shade
      vec2 block(vec3 o, vec3 d, vec3 c, vec3 b, float r){
        vec3 inv = 1. / d, m = (c - o) * inv, k = abs(inv) * b, n = m - k, x = m + k; float a = max(max(n.x, n.y), n.z), e = min(min(x.x, x.y), x.z);
        if (a > e || a < 0.) return vec2(99., 0.);
        vec3 p = o + d * a - c; float s = n.x > max(n.y, n.z) ? -1. : rbox(p.xy, vec2(0.), b.xy, r); if (s > 0.) return vec2(99., 0.);
        return vec2(a, n.y > max(n.x, n.z) ? 1.5 : n.x > n.z ? .7 : 1. + .7 * smoothstep(-.025, 0., s));
      }
      float ball(vec3 o, vec3 d, vec3 c, vec3 r){ o = (o - c) / r; d /= r; float b = dot(o, d), q = dot(d, d), h = b * b - q * (dot(o, o) - 1.); return h < 0. ? 99. : (-b - sqrt(h)) / q; }
      // what is seen through the glass: seats, driver, wheel, dashboard and the windows on the far side
      vec3 cabinView(vec3 o, vec3 d, vec3 street){
        float t = 9.; vec3 c = vec3(.004);
        float side = (${f(s.w / 2 - 0.16)} * sign(d.x) - o.x) / (abs(d.x) < 1e-3 ? 1e-3 : d.x), ends = ((d.z > 0. ? COWL - .2 : TAIL - .25) - o.z) / (abs(d.z) < 1e-3 ? 1e-3 : d.z);
        t = min(side > 0. ? side : 9., ends > 0. ? ends : 9.);
        vec3 h = o + d * t; float open = side < ends ? smoothstep(.012, -.012, max(windows(h.zy, BELT + .02, ROOF - .1), .04 - abs(h.z - BP))) : smoothstep(BELT + .02, BELT + .06, h.y);
        c = mix(vec3(.007, .007, .008), street, open * smoothstep(ROOF, ROOF - .12, h.y));
        for (int i = 0; i < 2; i++) { // seat rows, from the side and from the ends
          float z0 = i == 0 ? BP + .02 : CP + .1;
          for (int k = -1; k < 2; k += 2) {
            float x = float(k) * .37; vec2 b = block(o, d, vec3(x, BELT - .04, z0), vec3(.23, .23, .06), .07), r = block(o, d, vec3(x, BELT + .27, z0 - .03), vec3(.12, .07, .04), .045);
            if (r.x < b.x) b = r; if (b.x < t) { t = b.x; c = vec3(.015, .0145, .016) * b.y; }
          }
        }
        float a = 0.;
        ${parked ? '' : `vec3 hc = vec3(.37, BELT + .25, BP + .2);
        a = ball(o, d, hc, vec3(.078, .115, .095)); if (a > 0. && a < t) { t = a; c = mix(vec3(.05, .032, .024), vec3(.006), smoothstep(.02, .05, (o + d * a).y - hc.y - (o.z + d.z * a - hc.z) * .5)); }
        a = ball(o, d, hc - vec3(0., .31, .02), vec3(.22, .22, .12)); if (a > 0. && a < t) { t = a; c = vec3(.018, .021, .03); }`}
        a = (BP + .62 - o.z) / d.z; vec3 p = o + d * a; if (a > 0. && a < t && abs(length((p.xy - vec2(.37, BELT - .02))) - .17) < .014) { t = a; c = vec3(.004); }
        a = (BELT + .005 - o.y) / d.y; p = o + d * a; if (a > 0. && a < t && p.z > BP + .72) c = vec3(.009); // dashboard top
        return c;
      }`);
    fs = sub(fs, '#include <color_fragment>', `#include <color_fragment>
      vec3 lampGlow = vec3(0.); float glassM = 0., trimM = 0., chromeM = 0., glossM = 0., H = 0., Hs = 0., amberM = 0.; vec3 tilt = vec3(0.);
      {
        float sd = abs(vP.x), z = vP.z, y = vP.y; vec2 zy = vec2(z, y); vec3 n = normalize(vNo), rd = normalize(vP - vCam);
        if (vAux > .5) {
          if (vAux < 1.5) { // mirror: painted cap, dark base, real mirror facing back
            float back = step(n.z, -.75), e = rbox(vec2(sd, y), ${v2(m0.x + 0.004, m0.y + 0.004)}, vec2(.088, .052), .035);
            trimM = max(aa(y - ${f(m0.y - 0.035)}), back); glassM = back * aa(e);
            lampGlow += vec3(.02, .022, .028) * glassM; amberM = (1. - back) * aa(abs(y - ${f(m0.y - 0.022)}) - .005) * step(.3, n.z) * step(${f(m0.x - 0.02)}, sd);
          } else if (vAux < 2.5) chromeM = 1.; else if (vAux < 3.5) glossM = 1.;
        } else {
          float wd = min(length(zy - vec2(ZF, RW)), length(zy - vec2(ZR, RW))) - RW - .05;
          if (wd < 0. && sd > ${f(s.w * 0.3)} && y < BELT) discard;
          float hz = W2 * (1. - .03 * z * z / (L * L)), belt = BELT - ${f(WEDGE)} * z, bY = belt + .022, rY = ROOF - .098, u = sd / W2;
          float xw = .925 * hz - LEAN * (y - belt), g = windows(zy, bY, rY), flank = step(xw - .03, sd);
          float black = 0.;
          // side glass between slim pillars, in a gloss frame with a bright (or black) surround
          float sg = max(g, xw - .03 - sd), pil = min(abs(z - BP) - .042, abs(z - CP) - .02);
          glassM = aa(max(sg, -pil)); glossM = aa(sg - .012); trimM = max(trimM, aa(abs(g - .003) - .004) * flank);
          ${tesla || kind === 'taxi' || kind === 'police' ? 'glossM = max(glossM, aa(max(g - .022, xw - .03 - sd)));' : `chromeM = aa(max(abs(g - .021) - .008, xw - .03 - sd))${kind === 'suv' ? ' * step(y, bY)' : ''};`}
          Hs -= .006 * smoothstep(.012, .0, sg);
          // windscreen and rear glass with ceramic borders
          float zb = z + ${f(BOW)} * u * u, zr = z - ${f(BOWR)} * u * u;
          float ws = max(max(sd - xw + .05, HEAD + .05 - zb), max(zb - COWL + .05, bY - .03 - y)), cowl = max(max(sd - xw + .04, zb - COWL - .035), COWL - .06 - zb);
          ${s.tail - s.deck < 0.4 ? 'float rg = max(rbox(vec2(sd * (1. + (y - BELT) * .1), y), vec2(0., (BELT + ROOF) * .5 - .01), vec2(xw - .075 + LEAN * (y - BELT) * .4, (ROOF - BELT) * .5 - .085), .05), zr - TAIL - .03);' : 'float rg = max(max(sd - xw + .06, zr - TAIL + .05), max(DECK + .05 - zr, BOOT + .015 - y));'}
          glassM = max(glassM, max(aa(ws + .03), aa(rg + .035))); glossM = max(glossM, max(aa(ws), aa(rg))); trimM = max(trimM, aa(cowl) * step(BELT - .02, y));
          Hs -= .003 * (smoothstep(.004, -.004, ws) + smoothstep(.004, -.004, rg));
          lampGlow += vec3(1., .03, .01) * aa(rbox(vec2(sd, zr), vec2(0., TAIL - .075), vec2(.13, .008), .005)) * .35 * step(ROOF - .3, y); // high brake light
          ${tesla ? `{ float gr = max(sd - W2 * .68, max(z - HEAD - .03, TAIL - .03 - z)); float up = step(ROOF - .2, y) * step(.5, n.y); glossM = max(glossM, aa(gr) * up); glassM = max(glassM, aa(max(gr + .015, .04 - abs(z - BP))) * up); }` : ''}
          // shut lines
          float s1 = 1.;
          if (y < bY && z < ZF && z > ZR - RW && y > FL + .1) {
            float fd = ${f(Math.min(s.cowl - 0.14, s.front - s.r - 0.13))};
            float door = max(max(CP - z, RW + .11 - length(zy - vec2(ZR, RW))), z - fd);
            s1 = min(abs(max(door, FL + .15 - y)), max(abs(z - BP), door));
            ${kind === 'mpv' ? 's1 = min(s1, max(abs(y - .84), max(z - CP, ZR - RW + .02 - z)));' : ''}
            if (vP.x < 0.) s1 = min(s1, abs(rbox(zy, vec2(ZR - .02, BELT - .16), vec2(.075, .075), .025)));
            float hd = min(rbox(zy, ${v2(bp + 0.2, hy)}, vec2(.105, .024), .02), rbox(zy, ${v2(cp + 0.24, hy)}, vec2(.105, .024), .02));
            ${ev ? 's1 = min(s1, abs(hd + .006)); Hs += .002 * smoothstep(0., -.01, hd);' : 'Hs -= .014 * smoothstep(.004, -.03, hd) * step(hd, .01); black = max(black, .35 * aa(hd + .008));'}
          }
          // bonnet and boot lid
          if (z > COWL + .03 && n.y > .3 && y > HOOD - .05) { s1 = min(s1, abs(sd - ${f(s.w / 2 * 0.86)} + max(0., z - COWL) * .07)); float dome = sd - ${f(s.w / 2 * 0.62)} + (z - COWL) * ${f(kind === 'taxi' ? 0.03 : 0.2)}; tilt.x += sign(vP.x) * ${f(kind === 'ev' || kind === 'm3' || kind === 'my' ? 0.06 : 0.16)} * smoothstep(.04, .0, abs(dome)) * smoothstep(L - .3, L - .65, z); }
          if (z > ZF && y > HOOD - .16) s1 = min(s1, abs(y - ${f(s.hood - (ev && kind !== 'ev' ? 0.03 : 0.045))}) + step(${f(s.w / 2 * 0.84)}, sd));
          if (z < DECK + .05 && z > -L + .05 && n.y > .4) s1 = min(s1, abs(sd - ${f(s.w / 2 * 0.8)}));
          // sill, body cladding, arch liners
          trimM = max(trimM, aa(y - ${f(s.floor + (kind === 'suv' ? 0.17 : kind === 'ev' ? 0.13 : 0.03))}));
          ${kind === 'suv' ? 'trimM = max(trimM, aa(wd - .055) * step(.6, sd) * step(y, .92));' : kind === 'ev' ? 'trimM = max(trimM, aa(wd - .025) * step(.6, sd));' : ''}
          { vec2 c = zy - vec2(z > 0. ? ZF : ZR, RW); tilt.zy += normalize(c) * (.5 * smoothstep(.012, .03, wd) * smoothstep(.06, .035, wd) - .12 * smoothstep(.014, .0, wd)) * step(.6, sd) * step(y, belt - .1); }
          float a = sd + .62 * max(0., L - .06 - abs(z)); // unrolls the bumper corners
          if (z > ZF + RW + .07 && y < HOOD + .05) {
            float lamp = 1., gr = 1., low = 1., side = 1.; vec3 q = vec3(sd, y, z) + vec3(rd.x * sign(vP.x), rd.yz) * min(.045 / max(-rd.z, .25), .12);
            vec2 gp = q.xy; float gm = 0., lm = 0.;
            ${noseGLSL(kind, s).replace('GRILLE', 'gm = aa(gr); black = max(black, max(gm, max(aa(low), aa(side)))); Hs -= .02 * (smoothstep(.0, -.014, gr) + smoothstep(0., -.014, low) + smoothstep(0., -.014, side));')
              .replace('LAMP', `lm = aa(lamp); glossM = max(glossM, lm); Hs -= .005 * smoothstep(.004, -.004, lamp); { float rib = tri(q.x * 34. + q.y * 8.); lampGlow += lm * vec3(.05, .055, .065) * smoothstep(.75, 1., rib); }`)}
            ${kind === 'ev' || kind === 'm3' ? 'black = max(black, max(aa(low), aa(side))); Hs -= .02 * (smoothstep(0., -.014, low) + smoothstep(0., -.014, side));' : ''}
            { float vane = tri(gp.y * 26.); float v = smoothstep(.55, .75, vane) * aa(low); trimM = max(trimM, v); Hs += v * .006; }
            if (lamp > .02 && z < ${f(L - s.plan * 0.45)}) s1 = min(s1, abs(z - ${f(s.front + s.r + 0.1)}) + step(HOOD - .12, y));
            s1 = min(s1, abs(rbox(vec2(vP.x, y), ${v2(0.32, 0.485)}, vec2(.03, .03), .008))); // towing eye
          }
          if (z < ZR - RW - .07 && y < BOOT + .03) {
            float tl = 1., diff = 1., guide = 0., white = 0., amber = 0.; vec3 q = vec3(sd, y, z) + vec3(rd.x * sign(vP.x), rd.yz) * min(.04 / max(rd.z, .25), .1);
            ${tailGLSL(kind, s)}
            float tm = aa(tl), cell = max(smoothstep(.72, .95, tri(q.x * 26.)), smoothstep(.72, .95, tri(q.y * 30.)));
            vec3 red = mix(vec3(.1, .002, .003), vec3(.32, .008, .01), cell);
            red = mix(red, vec3(.34, .35, .37) * (.35 + cell), white); red = mix(red, vec3(.4, .12, .0) * (.4 + cell), amber);
            glossM = max(glossM, tm); chromeM *= 1. - tm; Hs -= .004 * smoothstep(.004, -.004, tl);
            lampGlow += tm * (red * .42 + vec3(1., .035, .015) * guide * 2.6 + vec3(1., .03, .015) * smoothstep(.03, .0, abs(tl + .02)) * .12);
            trimM = max(trimM, aa(diff)); Hs -= .006 * smoothstep(.004, -.004, diff);
            Hs += .014 * smoothstep(.55, .8, tri(sd * 5. + .5)) * aa(diff) * step(y, .37) * step(sd, .45);
            float pl = rbox(vec2(sd, y), vec2(0., ${f(plateY(kind, -1))}), vec2(.31, .095), .03); Hs -= .012 * smoothstep(.01, -.012, pl); // number plate recess
            float rf = rbox(vec2(a, y), vec2(.84, .45), vec2(.085, .013), .008); lampGlow += vec3(.22, .006, .004) * aa(rf); glossM = max(glossM, aa(rf));
            float lid = ${s.tail - s.deck < 0.4 || kind === 'ev' || kind === 'my' ? `max(sd - ${f(s.w / 2 * 0.8)}, .63 - y)` : `max(sd - ${f(s.w / 2 * 0.62)}, .63 - y)`}; if (tl > .0) s1 = min(s1, abs(lid));
            s1 = min(s1, abs(y - .63) + step(sd, ${f(s.w / 2 * 0.6)}) * 0. + step(.0, -tl));
          }
          ${kind === 'police' ? `{ float k = y - .63 - .035 * z, on = step(.55, sd) * step(z, ZF + .62) * step(ZR - .62, z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.008, .035, .26), max(aa(abs(k) - .085), aa(abs(k + .115) - .012)) * on); }` : ''}
          ${kind === 'taxi' ? `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .64, .63), aa(y - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75, .55, .08), aa(abs(y - .512) - .006) * flank);` : ''}
          float px = length(fwidth(vP)), ln = clamp(.5 - (s1 - .0028) / max(px, .0008), 0., 1.) * min(1., .006 / max(px, 1e-4) + .25);
          black = max(black, ln * .92); Hs -= .003 * smoothstep(.009, .002, s1);
          H = H * smoothstep(.03, .01, px) + Hs * smoothstep(.005, .002, px);
          lampGlow *= 1. - black * (1. - step(.001, dot(lampGlow, lampGlow)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.006), black); chromeM *= 1. - ln;
          if (black > .5 && chromeM < .5) trimM = max(trimM, black);
          diffuseColor.rgb *= mix(.4, 1., smoothstep(.16, .5, y)); // road grime and underbody occlusion
          if (glassM > 0.) { vec3 street = vec3(.03, .029, .034);
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
            street = .012 + textureCubeUV(envMap, normalize((vec4(-vViewPosition, 0.) * viewMatrix).xyz + vec3(0., .1, 0.)), .16).rgb * .34; street *= .75 / (1. + street);
            #endif
            vec3 c = cabinView(vP, rd, street); lampGlow = mix(lampGlow, c, glassM); }
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.014, .015, .017), trimM); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.006), glossM);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .52, .55), chromeM); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.), glassM); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .16, .01), amberM);
        chromeM *= 1. - glassM;
      }`);
    fs = sub(fs, '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .55, trimM); roughnessFactor = mix(roughnessFactor, .08, max(glossM, glassM)); roughnessFactor = mix(roughnessFactor, .16, chromeM);`);
    fs = sub(fs, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor * (1. - max(max(trimM, glossM), glassM)), 1., chromeM);');
    // relief from the analytic height field, in metres
    fs = sub(fs, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 gH = sign(det) * (clamp(dFdx(H), -.02, .02) * r1 + clamp(dFdy(H), -.02, .02) * r2); normal = normalize(normalize(abs(det) * normal + gH)${parked ? '' : ' + normalMatrix * tilt'}); }`);
    fs = sub(fs, '#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normalize(mix(normal, nonPerturbedNormal, max(glassM, glossM)));');
    fs = sub(fs, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - .92 * trimM * (1. - glossM); material.specularF90 *= 1. - glassM; material.specularColor *= 1. - glassM; // one reflection per pane');
    fs = sub(fs, '#include <opaque_fragment>', KNEE + '#include <opaque_fragment>');
    sh.fragmentShader = sub(fs, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lampGlow' + (parked ? ' * mix(.04, 1., glassM);' : ';'));
  };
  paints.set(key, m);
  return m;
}
const plateY = (kind: BodyKind, sign: number) => sign > 0 ? (kind === 'suv' || kind === 'mpv' ? 0.47 : kind === 'taxi' ? 0.42 : kind === 'ev' || kind === 'my' ? 0.44 : 0.42) : SHAPES[kind].boot - (kind === 'mpv' || kind === 'my' ? 0.31 : kind === 'suv' ? 0.3 : 0.27);

// ---- one atlas holds fictional number plates, the taxi roof sign, police lettering and scooter graphics
/** Scooter graphics in the atlas: x, y, width, height in pixels. */
export const ATLAS = {
  boxBack: [512, 560, 220, 190], boxSide: [740, 560, 200, 190], blueBack: [0, 912, 127, 110], blueSide: [130, 912, 116, 110], bikePlate: [780, 760, 160, 94], dash: [780, 864, 160, 70], phone: [952, 560, 66, 136],
} as const;
const CELL = 256, ROW = 80, BLUE = 12, GREEN = 12, WHITE = 4;
let atlas: THREE.CanvasTexture | null = null;
function atlasTexture() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 1024;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let seed = 7;
  const pick = (a: string) => a[(seed = (seed * 16807) % 2147483647) % a.length];
  for (let i = 0; i < BLUE + GREEN + WHITE; i++) {
    const x = (i % 4) * CELL, y = Math.floor(i / 4) * ROW, type = i < BLUE ? 0 : i < BLUE + GREEN ? 1 : 2;
    if (type === 1) { const q = g.createLinearGradient(0, y, 0, y + ROW); q.addColorStop(0, '#e9f5ec'); q.addColorStop(1, '#35c069'); g.fillStyle = q; } else g.fillStyle = type ? '#eef0ee' : '#0b3fb4';
    g.fillRect(x, y, CELL, ROW);
    g.strokeStyle = g.fillStyle = type ? '#0c0e10' : '#f4f7fb';
    g.lineWidth = 2.5; g.beginPath(); g.roundRect(x + 5, y + 4, CELL - 10, ROW - 8, 7); g.stroke();
    // the letter O never appears on real Chinese plates, so none of these belongs to anyone
    const d = () => pick('0123456789'), A = pick('ABCDEFGHJKLMN');
    const tail = type === 1 ? [pick('DF'), 'O', d(), d(), d(), d()] : type === 2 ? ['O', d(), d(), d(), '警'] : [[pick('BCEHKRT'), 'O', d(), d(), d()], ['O', d(), pick('HKMPW'), d(), d()], [d(), d(), 'O', d(), pick('KLRSX')]][i % 3];
    const all = ['沪', A, ...tail], step = (CELL - 40) / all.length;
    all.forEach((t, k) => {
      g.fillStyle = t === '警' ? '#c8141e' : type ? '#0c0e10' : '#f4f7fb';
      g.font = `${/[沪警]/.test(t) ? '600 38px' : '700 52px'} "DIN Alternate", "Arial Narrow", Arial, "PingFang SC", "Microsoft YaHei", sans-serif`;
      g.fillText(t, x + 15 + step * (k + 0.5) + (k > 1 ? 8 : -2), y + ROW / 2 + 3, step - 3);
    });
    g.beginPath(); g.arc(x + 15 + step * 2 + 3, y + ROW / 2, 3, 0, 7); g.fillStyle = type ? '#0c0e10' : '#f4f7fb'; g.fill();
  }
  const text = (t: string, x: number, y: number, w: number, h: number, fill: string, back: string, font: string) => { g.fillStyle = back; if (back) g.fillRect(x, y, w, h); g.fillStyle = fill; g.font = font; g.fillText(t, x + w / 2, y + h / 2 + 3, w - 16); };
  const zh = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  text('出 租', 0, 600, 256, 120, '#052b14', '#7dffa6', `800 88px ${zh}`);
  text('TAXI', 256, 600, 256, 120, '#052b14', '#7dffa6', `800 84px Arial, sans-serif`);
  text('警察 POLICE', 0, 760, 768, 150, '#ffffff', '', `800 112px ${zh}`);
  for (const [k, title, cloth, ink] of [['boxBack', '魔都外卖', '#f2b400', '#17140a'], ['boxSide', '热食速递', '#f2b400', '#17140a'], ['blueBack', '蓝鲸快送', '#1784d8', '#ffffff'], ['blueSide', '准时达', '#1784d8', '#ffffff']] as const) { // insulated box: seams, reflective band, lettering
    const blue = k === 'blueBack' || k === 'blueSide', [x, y] = blue ? [0, 0] : ATLAS[k], [w, h] = k === 'boxSide' || k === 'blueSide' ? [200, 190] : [220, 190];
    g.save(); if (blue) { g.translate(ATLAS[k][0], ATLAS[k][1]); g.scale(ATLAS[k][2] / w, ATLAS[k][3] / h); }
    g.fillStyle = cloth; g.fillRect(x, y, w, h);
    g.strokeStyle = '#8f6a00'; g.lineWidth = 2; g.setLineDash([5, 3]); g.strokeRect(x + 6, y + 6, w - 12, h - 12); g.setLineDash([]);
    g.fillStyle = '#c9ccd0'; g.fillRect(x, y + h - 52, w, 22); g.fillStyle = '#9fa3a9'; for (let i = 0; i < w; i += 8) g.fillRect(x + i, y + h - 52, 1, 22);
    text(title, x, y + 44, w, 56, ink, '', `800 44px ${zh}`);
    g.fillStyle = ink; g.fillRect(x + 24, y + 104, w - 48, 3);
    g.restore();
  }
  { const [x, y, w, h] = ATLAS.bikePlate; g.fillStyle = '#e9efe9'; g.fillRect(x, y, w, h); g.strokeStyle = '#14713a'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, w - 10, h - 10); text('上海 电动', x, y + 8, w, 30, '#14713a', '', `600 20px ${zh}`); text('O48207', x, y + 36, w, 48, '#14713a', '', '700 42px "Arial Narrow", Arial, sans-serif'); }
  { const [x, y, w, h] = ATLAS.dash; g.fillStyle = '#06161c'; g.fillRect(x, y, w, h); text('28', x + 20, y, 80, h, '#b8f4ff', '', '700 50px Arial, sans-serif'); g.font = '600 14px Arial'; g.fillText('km/h', x + 118, y + 44); g.fillStyle = '#4fe08a'; for (let i = 0; i < 4; i++) g.fillRect(x + 104 + i * 9, y + 16, 7, 12); }
  { const [x, y, w, h] = ATLAS.phone; g.fillStyle = '#e8ecef'; g.fillRect(x, y, w, h); g.strokeStyle = '#fff'; g.lineWidth = 6; for (const [a, b, c2, d] of [[0, 40, 66, 58], [20, 14, 34, 110], [0, 88, 66, 76]]) { g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + c2, y + d); g.stroke(); }
    g.strokeStyle = '#1f7cf0'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x + 33, y + 108); g.lineTo(x + 30, y + 83); g.lineTo(x + 24, y + 47); g.lineTo(x + 58, y + 56); g.stroke();
    g.fillStyle = '#f04a2a'; g.beginPath(); g.arc(x + 57, y + 55, 5, 0, 7); g.fill(); g.fillStyle = '#143a66'; g.fillRect(x, y, w, 14); g.fillStyle = '#f2b400'; g.fillRect(x, y + h - 16, w, 16); }
  g.fillStyle = '#fff'; g.fillRect(960, 960, 64, 64);
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  return atlas;
}
type Rect = [number, number, number, number]; // pixels in the atlas
const cellRect = (i: number): Rect => [(i % 4) * CELL, Math.floor(i / 4) * ROW, CELL, ROW];
/** Quad facing +z whose texture coordinates cover part of the atlas. */
export const decal = (w: number, h: number, [x, y, dx, dy]: readonly [number, number, number, number], nx = 1, ny = 1) => {
  const g = new THREE.PlaneGeometry(w, h, nx, ny), u = g.attributes.uv;
  for (let i = 0; i < u.count; i++) u.setXY(i, (x + u.getX(i) * dx) / 1024, 1 - (y + (1 - u.getY(i)) * dy) / 1024);
  return g;
};

// ---- wheels, wells, plates and small fittings share one vertex-coloured mesh per type. Colours above 1 glow.
export const paint = (g: THREE.BufferGeometry, c: number, k = 1, keepUv = false) => {
  g = g.index ? g.toNonIndexed() : g;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!keepUv) for (let i = 0, u = g.attributes.uv; i < u.count; i++) u.setXY(i, 0.97, 0.03); // white texel
  const col = new THREE.Color(c).multiplyScalar(k), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
let partsMat: THREE.MeshStandardMaterial | null = null;
export function partsMaterial() {
  if (partsMat) return partsMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55, envMapIntensity: 1.1, map: atlasTexture(), alphaTest: 0.5, side: THREE.DoubleSide, envMap: env });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vMapUv.y > .06) metalnessFactor = .05; if (vColor.r < .012) { metalnessFactor = 0.; roughnessFactor = .75; } // printed plates and rubber are not metal')
      .replace('#include <opaque_fragment>', KNEE + 'outgoingLight *= step(.0022, vColor.r); // wheel wells and underbody stay black\noutgoingLight += diffuseColor.rgb * max(0., max(vColor.r, vColor.g) - 1.) * 2.6;\n#include <opaque_fragment>');
  };
  return (partsMat = m);
}

export type WheelStyle = 'twin' | 'cover' | 'five' | 'multi' | 'petal' | 'turbine' | 'steel' | 'scooter';
const STYLES: Record<WheelStyle, { n: number; w0: number; w1: number; twist: number; split: number; dish: number; face: number; dark: number; rim: number }> = {
  twin: { n: 5, w0: 0.085, w1: 0.065, twist: 0, split: 0.19, dish: 0.18, face: 0x858a91, dark: 0x1a1c1f, rim: 0x7c8188 },
  cover: { n: 8, w0: 0.1, w1: 0.2, twist: 0.1, split: 0, dish: 0.05, face: 0x81868d, dark: 0x24272b, rim: 0x6e737a },
  five: { n: 5, w0: 0.13, w1: 0.2, twist: 0, split: 0, dish: 0.22, face: 0x8a8f96, dark: 0x101114, rim: 0x4a4e54 },
  multi: { n: 14, w0: 0.045, w1: 0.05, twist: 0.06, split: 0, dish: 0.1, face: 0x8d9299, dark: 0x1d1f23, rim: 0x858a91 },
  petal: { n: 6, w0: 0.1, w1: 0.27, twist: 0.2, split: 0, dish: 0.08, face: 0x7d8289, dark: 0x0d0e11, rim: 0x5a5e65 },
  turbine: { n: 10, w0: 0.055, w1: 0.13, twist: 0.42, split: 0, dish: 0.1, face: 0x6a6f77, dark: 0x0c0d10, rim: 0x74797f },
  steel: { n: 10, w0: 0.075, w1: 0.09, twist: 0, split: 0, dish: 0.2, face: 0x757a81, dark: 0x141518, rim: 0x74797f },
  scooter: { n: 5, w0: 0.1, w1: 0.09, twist: 0.35, split: 0, dish: 0, face: 0x34373c, dark: 0x1a1b1e, rim: 0x3a3d42 },
};
/** Swept spoke with bevelled flanks: three smooth strips along a curve from hub to rim. */
function spoke(r: number, h: number, st: (typeof STYLES)[WheelStyle], a0: number, a1: number, N: number) {
  const strips: number[][] = [[], [], []], idx: number[] = [], r0 = r * 0.1, r1 = r * 0.66;
  for (let i = 0; i <= N; i++) {
    const t = i / N, q = mix(r0, r1, t), w = r * mix(st.w0, st.w1, t * t * (3 - 2 * t)), ang = mix(a0, a1, t) + st.twist * t * t;
    const x = -h * (0.9 - st.dish * 4 * (1 - t) * t - st.dish * 0.7 * (1 - t)), cy = Math.cos(ang), cz = Math.sin(ang);
    const at = (o: number, back: number) => [x + back, q * cy - o * cz, q * cz + o * cy];
    const [p0, p1, p2, p3] = [at(-w, h * 0.42), at(-w * 0.66, 0), at(w * 0.66, 0), at(w, h * 0.42)];
    strips[0].push(...p0, ...p1); strips[1].push(...p1, ...p2); strips[2].push(...p2, ...p3);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  return strips.map((p, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return paint(g, i === 1 ? st.face : st.face, i === 1 ? 1 : 0.45);
  });
}
export function wheelGeometry(r: number, w: number, style: WheelStyle = 'twin', fine = true) {
  const st = STYLES[style], out: THREE.BufferGeometry[] = [], h = w / 2, seg = fine ? 40 : 16;
  const lathe = (p: number[][], c: number, k = 1) => out.push(paint(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateZ(Math.PI / 2), c, k));
  // tyre: bead, bulged sidewall, rounded shoulder and three tread grooves (outer face is +h here, -x after the turn)
  const g = r * 0.972;
  lathe(fine ? [[r * 0.7, -h], [r * 0.84, -h * 1.03], [r * 0.965, -h * 0.88], [r, -h * 0.68], [r, -h * 0.42], [g, -h * 0.39], [g, -h * 0.31], [r, -h * 0.28], [r, -h * 0.05], [g, -h * 0.03], [g, h * 0.05], [r, h * 0.07], [r, h * 0.3], [g, h * 0.33], [g, h * 0.41], [r, h * 0.44], [r, h * 0.68], [r * 0.965, h * 0.88], [r * 0.9, h * 1.0], [r * 0.885, h * 1.025], [r * 0.8, h * 1.02], [r * 0.7, h * 0.94]]
    : [[r * 0.7, -h], [r * 0.94, -h], [r, -h * 0.65], [r, h * 0.65], [r * 0.94, h], [r * 0.7, h * 0.94]], 0x17171a);
  lathe([[r * 0.715, h * 0.95], [r * 0.7, h * 1.0], [r * 0.675, h * 0.97], [r * 0.655, h * 0.72], ...(fine ? [[r * 0.63, h * 0.3], [r * 0.62, -h * 0.9]] : [])], st.rim);
  out.push(paint(new THREE.CircleGeometry(r * 0.65, fine ? 32 : 12).rotateY(-Math.PI / 2).translate(-h * 0.02, 0, 0), 0x0d0d0f));
  if (fine) out.push(paint(new THREE.RingGeometry(r * 0.24, r * 0.52, 32).rotateY(-Math.PI / 2).translate(-h * 0.12, 0, 0), 0x55585d)); // brake disc
  if (style === 'petal' || style === 'turbine' || style === 'cover') out.push(paint(new THREE.CircleGeometry(r * 0.65, fine ? 32 : 12).rotateY(-Math.PI / 2).translate(-h * 0.36, 0, 0), st.dark));
  for (let i = 0; i < st.n; i++) {
    const a = (i * Math.PI * 2) / st.n;
    for (const d of st.split ? [-1, 1] : [0]) out.push(...spoke(r, h, st, a + d * st.split * 0.6, a + d * st.split, fine ? 6 : 1).filter((_, k) => fine || k === 1));
  }
  out.push(paint(new THREE.CylinderGeometry(r * 0.15, r * 0.17, h * 0.3, fine ? 20 : 8).rotateZ(Math.PI / 2).translate(-h * (0.86 - st.dish * 0.7), 0, 0), st.face, 0.7));
  if (fine) {
    out.push(paint(new THREE.CylinderGeometry(r * 0.095, r * 0.095, h * 0.34, 16).rotateZ(Math.PI / 2).translate(-h * (0.88 - st.dish * 0.7), 0, 0), 0x1c1e22));
    if (style !== 'scooter' && style !== 'turbine' && style !== 'cover') for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5 + 0.63; out.push(paint(new THREE.CylinderGeometry(r * 0.024, r * 0.024, h * 0.3, 6).rotateZ(Math.PI / 2).translate(-h * (0.86 - st.dish * 0.7), Math.cos(a) * r * 0.128, Math.sin(a) * r * 0.128), 0x3a3d42)); }
  }
  return mergeGeometries(out); // outer face towards -x
}
const WHEEL: Record<BodyKind, WheelStyle> = { sedan: 'twin', taxi: 'cover', suv: 'five', mpv: 'multi', ev: 'petal', m3: 'turbine', my: 'turbine', police: 'steel' };

function partsGeometry(kind: BodyKind, fine: boolean) {
  const s = SHAPES[kind], out: THREE.BufferGeometry[] = [], seg = fine ? 28 : 10;
  for (const x of [-1, 1]) for (const z of [s.front, s.rear]) // dark wheel wells
{
    const dip = Math.asin((s.r - s.floor - 0.015) / (s.r + 0.08)), sweep = Math.PI + dip * 2; // reaches down to the sill
    out.push(paint(new THREE.CylinderGeometry(s.r + 0.08, s.r + 0.08, 0.4, seg, 1, true, -dip, sweep).rotateZ(Math.PI / 2).translate(x * (s.w / 2 - 0.26), s.r, z), 0x050505),
      paint(new THREE.CircleGeometry(s.r + 0.08, seg, -dip, sweep).rotateY((x * Math.PI) / 2).translate(x * (s.w / 2 - 0.45), s.r, z), 0x050505));
  }
  for (const z of [s.front, s.rear]) {
    const top = s.r * 2 + 0.06, base = s.floor + 0.03;
    out.push(paint(new THREE.BoxGeometry(s.w - 0.86, top - base, s.r * 2 + 0.3).translate(0, (top + base) / 2, z), 0x030303));
  } // blocks the view through the arches
  const plates: THREE.BufferGeometry[] = [];
  for (const g of [1, -1]) { // number plates in thin black holders, following the slope of the bumper
    const y = plateY(kind, g), z0 = faceZ(s, g, 0, y - 0.07), z1 = faceZ(s, g, 0, y + 0.07), tilt = Math.atan2((z0 - z1) * g, 0.14), z = g > 0 ? Math.max(z0, z1, faceZ(s, g, 0.24, y)) : Math.min(z0, z1);
    const set = (q: THREE.BufferGeometry, d: number) => q.translate(0, 0, d).rotateX(-tilt * 0.6).rotateY(g > 0 ? 0 : Math.PI).translate(0, y, z);
    out.push(paint(set(new RoundedBoxGeometry(0.47, 0.165, 0.022, 1, 0.008), 0.006), 0x101114));
    plates.push(paint(set(decal(0.44, 0.14, cellRect(0)), 0.0185), 0xffffff, 0.8, true));
  }
  if (fine) {
    const L = (z: number, x: number) => new THREE.Vector3(x, topLine(s, z) - 0.02 * (x / 0.7) ** 2 + 0.014, z - BOW * (x / (s.w / 2)) ** 2);
    for (const [a, b] of [[0.62, 0.02], [-0.06, -0.6]]) { // wipers parked along the base of the screen
      const q = Array.from({ length: 5 }, (_, i) => L(mix(s.cowl - 0.035, s.cowl - 0.12, i / 4), mix(a, b, i / 4)));
      out.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 8, 0.007, 4), 0x0c0d0f), paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([L(s.cowl + 0.01, a - 0.03), L(s.cowl - 0.02, mix(a, b, 0.25)), q[2]]), 4, 0.009, 4), 0x141518));
    }
  }
  if (kind === 'suv') for (const x of [-1, 1]) { // roof rails on three feet
    const rail = [0.12, -0.05, -0.8, -1.5, -1.68].map((z, i) => new THREE.Vector3(x * 0.6, topLine(s, z) + (i % 4 ? 0.035 : -0.03), z));
    out.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail, false, 'catmullrom', 0.2), fine ? 24 : 8, 0.016, fine ? 8 : 4), 0x9a9ea5));
    for (const z of [-0.02, -0.78, -1.54]) out.push(paint(new THREE.BoxGeometry(0.028, 0.08, 0.09).translate(x * 0.6, topLine(s, z) - 0.012, z), 0x26282c));
  }
  if (kind === 'taxi') { // roof light: dark plinth, glowing box with lettering on both faces
    const y = s.roof, z = -0.22;
    out.push(paint(new RoundedBoxGeometry(0.62, 0.035, 0.2, 2, 0.015).translate(0, y + 0.012, z), 0x141518), paint(new RoundedBoxGeometry(0.54, 0.14, 0.13, fine ? 4 : 1, 0.035).translate(0, y + 0.095, z), 0x2fd070, 0.8));
    for (const g of [1, -1]) for (const [i, x] of [[0, -0.125], [1, 0.125]]) plates.push(paint(decal(0.24, 0.108, [i * 256, 600, 256, 120]).translate(x, 0, 0.068).rotateY(g > 0 ? 0 : Math.PI).translate(0, y + 0.095, z), 0xffffff, 1.35, true));
  }
  if (kind === 'police') { // light bar chassis with feet, centre speaker and white alley lamps
    const y = s.roof + 0.03, z = -0.3;
    out.push(paint(new RoundedBoxGeometry(1.18, 0.034, 0.27, 2, 0.015).translate(0, y + 0.012, z), 0x1b1d21), paint(new RoundedBoxGeometry(0.17, 0.085, 0.21, 3, 0.02).translate(0, y + 0.065, z), 0x1b1d21));
    for (const x of [-0.46, 0.46]) out.push(paint(new THREE.BoxGeometry(0.06, 0.06, 0.18).translate(x, y - 0.02, z), 0x0d0e10));
    if (fine) for (let i = 0; i < 5; i++) out.push(paint(new THREE.BoxGeometry(0.12, 0.007, 0.004).translate(0, y + 0.04 + i * 0.013, z + 0.107), 0x6a6e74));
    for (const x of [-1, 1]) { // lettering wraps the front doors
      const q = decal(0.78, 0.152, [0, 760, 768, 150], 6, 2).rotateY((x * Math.PI) / 2).translate(0, 0.645, 0.4), v = q.attributes.position;
      for (let i = 0; i < v.count; i++) v.setX(i, x * (sideX(s, v.getZ(i), v.getY(i)) + 0.004));
      plates.push(paint(q, 0xffffff, 1.07, true));
    }
  }
  return mergeGeometries([...plates, ...out]); // printed quads first: the opening 12 vertices are the number plates
}
/** Shares every buffer with `g` except the texture coordinates, which select another number plate. */
function withPlate(g: THREE.BufferGeometry, cell: number) {
  const out = new THREE.BufferGeometry(), uv = g.attributes.uv.clone(), [x, y] = cellRect(cell);
  for (const k of ['position', 'normal', 'color']) out.setAttribute(k, g.attributes[k]);
  for (let i = 0; i < 12; i++) uv.setXY(i, uv.getX(i) + x / 1024, uv.getY(i) - y / 1024);
  out.setAttribute('uv', uv);
  return out;
}

const bodies = new Map<string, ReturnType<typeof makeGeometry>>();
const makeGeometry = (kind: BodyKind) => ({
  shell: bodyGeometry(kind, true), far: bodyGeometry(kind, false), parts: partsGeometry(kind, true), farParts: partsGeometry(kind, false), plates: new Map<number, [THREE.BufferGeometry, THREE.BufferGeometry]>(),
  wheel: wheelGeometry(SHAPES[kind].r, 0.225, WHEEL[kind]), farWheel: wheelGeometry(SHAPES[kind].r, 0.225, WHEEL[kind], false),
});
function geometry(kind: BodyKind) {
  let hit = bodies.get(kind);
  if (!hit) bodies.set(kind, (hit = makeGeometry(kind)));
  return hit;
}

let serial = 0;
/** Returns the car body plus its four spinning wheels (front pair first). */
export function buildCar(kind: BodyKind, color: number) {
  const s = SHAPES[kind], g = geometry(kind), group = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const mat = partsMaterial(), skin = paintMaterial(kind, color), n = serial++;
  mat.envMap = env;
  const cell = kind === 'police' ? BLUE + GREEN + (n % WHITE) : (n * 5) % 12 + (isElectric(kind) ? BLUE : 0);
  if (!g.plates.has(cell)) g.plates.set(cell, [withPlate(g.parts, cell), withPlate(g.farParts, cell)]);
  const [near, far] = g.plates.get(cell)!;
  const pair = (a: THREE.BufferGeometry, b: THREE.BufferGeometry, m: THREE.Material, d: number) => new THREE.LOD().addLevel(new THREE.Mesh(a, m), 0).addLevel(new THREE.Mesh(b, m), d, 0.1);
  group.add(pair(g.shell, g.far, skin, 26), pair(near, far, mat, 26));
  for (const z of [s.front, s.rear]) for (const x of [-1, 1]) {
    const pivot = new THREE.Group(), w = pair(g.wheel, g.farWheel, mat, 22);
    if (x > 0) w.scale.x = -1;
    pivot.position.set(x * (s.w / 2 - 0.158), s.r, z);
    pivot.add(w);
    group.add(pivot);
    wheels.push(pivot);
  }
  return { group, wheels };
}

/** A parked car as two geometries for instancing, each with a light version: painted shell, and everything else. */
export function parkedCar(kind: BodyKind, color: number) {
  const s = SHAPES[kind], g = geometry(kind), mat = partsMaterial(), plate = (serial++ * 5) % 12 + (isElectric(kind) ? BLUE : 0);
  mat.envMap = env;
  const whole = (parts: THREE.BufferGeometry, wheel: THREE.BufferGeometry) => mergeGeometries([withPlate(parts, plate), ...[s.front, s.rear].flatMap((z) => [-1, 1].map((x) => wheel.clone().rotateY(x > 0 ? Math.PI : 0).translate(x * (s.w / 2 - 0.158), s.r, z)))]);
  return { shell: g.shell, far: g.far, skin: paintMaterial(kind, color, true), parts: whole(g.parts, g.wheel), farParts: whole(g.farParts, g.farWheel), partsMat: mat };
}

// ---- brake lights: a bloom of red over both tail lamps, the high-level lamp, and a wash on the road behind
const brakeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 u; void main(){ float r = length(u); gl_FragColor = vec4(vec3(2.6, .09, .04) * (pow(max(0., 1. - r), 2.) + .9 * smoothstep(.42, .2, length(u * vec2(1., 1.6)))), 1.); }' });
const brakeGeo = new Map<string, THREE.BufferGeometry>();
export function brakeGlow(kind: BodyKind) {
  const s = SHAPES[kind], L = s.len / 2, key = 'brake' + kind;
  let g = brakeGeo.get(key);
  if (!g) {
    g = mergeGeometries([...[-1, 1].map((x) => new THREE.PlaneGeometry(0.5, 0.26).rotateY(Math.PI - x * 0.42).translate(x * s.w * 0.4, s.boot - (kind === 'taxi' ? 0.19 : 0.15), -L + 0.02)),
      new THREE.PlaneGeometry(0.5, 0.07).rotateY(Math.PI).translate(0, s.roof - 0.1, s.tail - 0.2)]);
    brakeGeo.set(key, g);
  }
  const m = new THREE.Mesh(g, brakeMat);
  m.visible = false;
  return m;
}
