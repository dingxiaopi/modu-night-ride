// Huangpu traffic: sightseeing boats, the cross-river ferry and cargo barges, with wakes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GROUND_LAYER, time } from './city';
import { buildLiner, LINER } from './liner';
import { loadVehicle, vehiclePart } from './vehicles';
import { fullCast } from './models';
import type { P2 } from './nav';

type Ring = P2[];
type Part = 'solid' | 'led' | 'window' | 'board';

/** Collects the four materials' worth of geometry for one vessel; bow points to +z. */
class Hull {
  private out: Record<Part, THREE.BufferGeometry[]> = { solid: [], led: [], window: [], board: [] };
  add(part: Part, g: THREE.BufferGeometry, color: number, gain = 1) {
    const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count, c = new THREE.Color(color).multiplyScalar(gain), a = new Float32Array(n * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    o.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.out[part].push(o);
  }
  /** Skin between two rings with the same number of points; u runs along the ring in metres. */
  skin(part: Part, a: Ring, ya: number | number[], b: Ring, yb: number | number[], color: number, gain = 1, closed = true) {
    const pos: number[] = [], uv: number[] = [], Y = (y: number | number[], i: number) => (typeof y === 'number' ? y : y[i]);
    let u = 0;
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length, l = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]);
      const q = [[a[i], Y(ya, i), u, 0], [a[j], Y(ya, j), u + l, 0], [b[j], Y(yb, j), u + l, 1], [b[i], Y(yb, i), u, 1]] as [P2, number, number, number][];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0][0], q[k][1], q[k][0][1]); uv.push(q[k][2], q[k][3]); }
      u += l;
    }
    this.add(part, geo(pos, uv), color, gain);
  }
  lid(r: Ring, y: number, color: number) {
    const pos: number[] = [];
    for (const t of THREE.ShapeUtils.triangulateShape(r.map((p) => new THREE.Vector2(p[0], p[1])), [])) for (const i of [t[0], t[2], t[1]]) pos.push(r[i][0], y, r[i][1]);
    this.add('solid', geo(pos), color);
  }
  slab(r: Ring, y0: number, y1: number, color: number) { this.skin('solid', r, y0, r, y1, color); this.lid(r, y1, color); }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, part: Part = 'solid', gain = 1) { this.add(part, new THREE.BoxGeometry(w, h, d).translate(x, y, z), color, gain); }
  /** Name board on both sides; `row` picks the text. */
  board(row: number, x: number, y: number, z: number, w: number, h: number) {
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(w, h).rotateY((s * Math.PI) / 2).translate(s * x, y, z), uv = g.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / NAMES.length);
      this.add('board', g, 0xffffff, 1.5);
    }
  }
  build() {
    const g = new THREE.Group();
    for (const k of Object.keys(this.out) as Part[]) if (this.out[k].length) g.add(new THREE.Mesh(mergeGeometries(this.out[k]), materials()[k]));
    return g;
  }
}
const geo = (pos: number[], uv?: number[]) => {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
};

const NAMES = ['浦江游览', '申江明珠', '上海轮渡', '浙海货 0618'];
let mats: Record<Part, THREE.Material> | null = null;
function materials() {
  if (mats) return mats;
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping;
    return t;
  };
  // eight saloon windows: curtains, table lamps, guests
  const cabin = paint(1024, 256, (g) => {
    g.fillStyle = '#17181c'; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 8; i++) {
      const x = i * 128 + 7, l = g.createLinearGradient(0, 40, 0, 216);
      l.addColorStop(0, '#ffe9bd'); l.addColorStop(0.5, '#e8a860'); l.addColorStop(1, '#5a3018');
      g.fillStyle = l; g.fillRect(x, 40, 114, 176);
      g.fillStyle = 'rgba(120,30,24,.75)'; g.fillRect(x, 40, 12 + (i % 3) * 6, 176); g.fillRect(x + 114 - 13, 40, 13, 176);
      g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(x + 57, 70, 9, 0, 7); g.fill();
      g.fillStyle = '#2a1710';
      for (let k = 0; k < (i * 5) % 4; k++) { const px = x + 32 + k * 25; g.beginPath(); g.arc(px, 146, 9, 0, 7); g.fill(); g.beginPath(); g.ellipse(px, 188, 15, 32, 0, 0, 7); g.fill(); }
      g.fillStyle = '#26282e'; g.fillRect(x + 55, 40, 4, 176);
    }
  });
  cabin.repeat.x = 1 / 15; // the picture holds eight windows, each just under two metres
  const names = paint(1024, 160 * NAMES.length, (g) => NAMES.forEach((n, i) => {
    g.fillStyle = ['#7a0c10', '#3a0a4a', '#0c3a80', '#101214'][i]; g.fillRect(0, i * 160, 1024, 160);
    g.fillStyle = ['#ffe6a0', '#ffd0f0', '#ffffff', '#8a8c90'][i]; g.font = '800 118px "Songti SC", "PingFang SC", "Microsoft YaHei", serif'; g.letterSpacing = '26px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 524, i * 160 + 86, 940);
  }));
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
  solid.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vec3(1., .82, .6) * .16;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(.62, .6, .56));\n#include <opaque_fragment>'); }; // own deck lights; quay lamps must not burn out the white paint
  const led = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  led.onBeforeCompile = (sh) => { // a slow shimmer running from bow to stern
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = position.z + position.y * 2.;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float time; varying float vZ;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .72 + .5 * pow(.5 + .5 * sin(vZ * .35 + time * 2.2), 3.);');
  };
  mats = { solid, led, window: new THREE.MeshBasicMaterial({ map: cabin, vertexColors: true, side: THREE.DoubleSide }), board: new THREE.MeshBasicMaterial({ map: names, vertexColors: true }) };
  return mats;
}

/** Deck outline: rounded transom, parallel sides, bow drawn to a point. */
function plan(L: number, W: number, shift = 0, bow = 0.42, blunt = 0.05): Ring {
  const right: P2[] = [], h = L / 2;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, z = -h + L * t, tip = Math.max(0, (t - (1 - bow)) / bow), stern = Math.max(0, 1 - t / 0.08);
    right.push([(W / 2) * (1 - (1 - blunt) * tip ** 2.1) * (1 - 0.18 * stern ** 2), z + shift]);
  }
  return [...right, ...[...right].reverse().map(([x, z]): P2 => [-x, z])];
}
const grow = (r: Ring, kx: number, kz: number, dz = 0): Ring => r.map(([x, z]) => [x * kx, z * kz + dz]);

/** Upswept hip roof of a pavilion, with lit eaves and ridge. */
function pavilion(h: Hull, w: number, l: number, y: number, rise: number, z: number, tile: number, glow: number) {
  const eave: P2[] = [], ys: number[] = [], ridge: P2[] = [], corners: P2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) {
    const a = corners[k], b = corners[(k + 1) % 4], t = i / 6, x = a[0] + (b[0] - a[0]) * t, q = a[1] + (b[1] - a[1]) * t, e = Math.abs(t - 0.5) * 2;
    const flick = 1 + 0.09 * e ** 6;
    eave.push([x * (w / 2) * flick, z + q * (l / 2) * flick]); ys.push(y + 0.85 * e ** 4);
    ridge.push([x * w * 0.03, z + q * (l / 2 - w * 0.36)]);
  }
  const mid = eave.map(([x, q], i): P2 => [x * 0.5 + ridge[i][0] * 0.5, q * 0.52 + ridge[i][1] * 0.48]);
  h.skin('solid', eave, ys, mid, y + rise * 0.36, tile); h.skin('solid', mid, y + rise * 0.36, ridge, y + rise, tile);
  h.skin('led', eave, ys, eave, ys.map((v) => v - 0.13), glow, 2.4);
  h.box(0.22, 0.24, l - w * 0.7, 0, y + rise + 0.05, z, glow, 'led', 1.7);
}

/** Three-deck sightseeing boat. */
function cruise(L: number, W: number, glow: number, second: number, body: number, name: number, traditional: boolean) {
  const h = new Hull(), deck = plan(L, W);
  h.skin('solid', grow(deck, 0.8, 0.95, -0.8), 0, deck, 2, body);
  h.lid(deck, 2, 0x8a7660);
  h.skin('led', grow(deck, 1.006, 1.004), 1.72, grow(deck, 1.006, 1.004), 1.9, glow, 2.2);
  h.skin('solid', deck, 2, grow(deck, 1.01, 1.006), 2.55, 0xf0ece2); // bulwark
  const tiers = [{ l: 0.78, w: 0.84, y: 2, z: -2.4 }, { l: 0.64, w: 0.78, y: 4.95, z: -3.4 }];
  for (const [i, t] of tiers.entries()) {
    const r = plan(L * t.l, W * t.w, t.z, 0.34, 0.3), roof = plan(L * t.l + 2.4, W * t.w + 1.5, t.z, 0.34, 0.3), y = t.y;
    h.skin('solid', r, y, r, y + 0.55, 0xe8e2d4);
    h.skin('window', r.map((p): P2 => p), y + 0.55, r, y + 2.55, 0xffffff, 1.15);
    h.skin('solid', r, y + 2.55, r, y + 2.75, 0xe8e2d4);
    h.skin('solid', r, y + 2.74, roof, y + 2.75, 0xd8c8a8); h.slab(roof, y + 2.75, y + 2.95, 0xefe9dc);
    const edge = grow(roof, 1.004, 1.002); h.skin('led', edge, y + 2.79, edge, y + 2.93, i ? second : glow, 2.6);
    for (const p of r.filter((_, k) => k % 3 === 0)) h.box(0.12, 2.9, 0.12, p[0] * 1.09, y + 1.4, p[1], glow, 'led', 0.55); // lit pillars
  }
  // open top deck: rail, guests, canopy or pavilions
  const top = plan(L * 0.64 + 1.8, W * 0.78 + 1, -3.4, 0.34, 0.3), y = 7.9;
  for (const k of [0.5, 1.05]) h.skin('solid', top, y + k, top, y + k + 0.05, 0xc8ccd0);
  for (const p of top) h.box(0.05, 1.05, 0.05, p[0], y + 0.52, p[1], 0xc8ccd0);
  for (let i = 0; i < 26; i++) {
    const a = Math.sin(i * 12.9) * 43758.5, u = a - Math.floor(a), s = i % 2 ? 1 : -1, z = -L * 0.3 + u * L * 0.5, c = [0x2a3040, 0x7a2a28, 0x30503a, 0xb8b0a0, 0x1c1c20][i % 5];
    h.add('solid', new THREE.CapsuleGeometry(0.2, 0.85, 3, 7).translate(s * (W * 0.38 - (i % 3) * 0.5), y + 0.65, z), c);
    h.add('solid', new THREE.SphereGeometry(0.13, 7, 6).translate(s * (W * 0.38 - (i % 3) * 0.5), y + 1.42, z), 0xb08868);
  }
  if (traditional) {
    for (const [z, l] of [[-L * 0.22, L * 0.24], [L * 0.08, L * 0.17]]) {
      for (const x of [-1, 1]) for (const e of [-1, 0, 1]) h.box(0.28, 2.7, 0.28, x * W * 0.3, y + 1.35, z + e * l * 0.42, 0xa01c14);
      pavilion(h, W * 0.86, l + 2, y + 2.7, 1.9, z, 0xb8862c, glow);
    }
    pavilion(h, W * 0.52, L * 0.13, y + 5.6, 1.7, -L * 0.22, 0xb8862c, second);
    h.box(W * 0.36, 1.4, L * 0.09, 0, y + 5, -L * 0.22, 0xffe0a0, 'window', 1.2);
  } else {
    for (const x of [-1, 1]) for (const z of [-0.34, -0.2, -0.06]) h.box(0.12, 2.5, 0.12, x * W * 0.32, y + 1.25, z * L, 0xe0e0e0);
    const shade = plan(L * 0.36, W * 0.8, -L * 0.2, 0.2, 0.6); h.slab(shade, y + 2.5, y + 2.65, 0xf4f1ea); h.skin('led', shade, y + 2.51, shade, y + 2.64, glow, 2.6);
    h.box(W * 0.42, 2.1, 3.4, 0, y + 1.05, L * 0.13, 0xf0ece2); h.box(W * 0.43, 0.9, 3.5, 0, y + 1.35, L * 0.13, 0x9fc4e0, 'led', 0.5); h.box(W * 0.5, 0.14, 4.2, 0, y + 2.17, L * 0.13, 0xf4f1ea);
    h.box(0.16, 4, 0.16, 0, y + 4, L * 0.1, 0xd8dade); h.box(1.6, 0.1, 0.1, 0, y + 4.9, L * 0.1, 0xd8dade);
  }
  h.box(0.24, 0.24, 0.24, 0, y + (traditional ? 7.8 : 6.1), traditional ? -L * 0.22 : L * 0.1, 0xffffff, 'led', 3);
  h.board(name, W * 0.42 + 0.72, 4.82 + 0.75, -L * 0.1, 9.5, 1.15);
  return h.build();
}

/** An optional passenger trip fixes the ferry phase until disembarkation. */
export const crossing = { phase: -1, back: false, position: new THREE.Vector3(), busy: false };

function ferry() {
  const h = new Hull(), L = 34, W = 10.5, deck = plan(L, W, 0, 0.2, 0.55);
  h.skin('solid', grow(deck, 0.88, 0.96), 0, deck, 1.7, 0x14508c); h.lid(deck, 1.7, 0x4c5a58); h.skin('solid', deck, 1.7, deck, 2.5, 0xeef0f2);
  for (const [y, l] of [[1.7, 0.84], [4.6, 0.7]]) {
    const r = plan(L * l, W * 0.9, -0.8, 0.15, 0.7), e = plan(L * l + 1.4, W * 0.98, -0.8, 0.15, 0.7);
    h.skin('solid', r, y, r, y + 0.8, 0xeef0f2); h.skin('window', r, y + 0.8, r, y + 2.4, 0xeaf2ff, 1); h.skin('solid', r, y + 2.4, r, y + 2.7, 0xeef0f2);
    h.slab(e, y + 2.7, y + 2.9, y < 2 ? 0x2a68a8 : 0xf0f2f4); h.skin('led', e, y + 2.72, e, y + 2.82, 0xbfe0ff, 1.5);
  }
  h.box(4.6, 2.3, 3.2, 0, 8.6, 5, 0xf0f2f4); h.box(4.7, 0.95, 3.3, 0, 8.9, 5, 0x8fb8d8, 'led', 0.45); h.box(5.4, 0.16, 4, 0, 9.8, 5, 0x2a68a8);
  h.add('solid', new THREE.CylinderGeometry(0.75, 0.9, 2.6, 14).translate(0, 8.7, -6), 0x2a68a8);
  h.box(0.12, 3, 0.12, 0, 11.3, 4.6, 0xd0d4d8); h.box(0.22, 0.22, 0.22, 0, 12.9, 4.6, 0xffffff, 'led', 3);
  h.board(2, W * 0.45 + 0.06, 5.0, 0, 8.4, 0.72);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) h.add('solid', new THREE.TorusGeometry(0.42, 0.16, 7, 14).rotateY(Math.PI / 2).translate(s * W * 0.5, 1.15, -12 + i * 4.4), 0x0c0c0c); // tyre fenders
  return h.build();
}

/** The sand barge is modelled in Blender (scripts/ships/build-barge.py). */
let load: Promise<void> | null = null, hide: THREE.Material | null = null, grit: THREE.Material | null = null, shine: THREE.Material | null = null;
function barge() {
  const o = new THREE.Group(), part = (p: string, m: THREE.Material) => new THREE.Mesh(vehiclePart(`barge/${p}`), m);
  if (!grit) { // rust weeps down the plates and the sand is damp in its hollows; both follow the hull, not the screen
    const weather = (m: THREE.MeshStandardMaterial, code: string, own: string, key: string) => { m.customProgramCacheKey = () => key; m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vO = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP; varying vec3 vO; float bh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n{ float near = 1. - smoothstep(.04, .3, max(fwidth(vP.z), fwidth(vP.x))); ${code} }`).replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += ${own};`)
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(.62, .6, .56));\n#include <opaque_fragment>'); }; return m; };
    hide = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide }), `vec3 c = diffuseColor.rgb; float plate = step(.5, abs(vO.x) + abs(vO.z)) * step(vP.y, 4.4), u = vP.z + vP.x * .7;
      float weep = smoothstep(.5, .86, bn(vec2(u * 2.6, vP.y * .3)) * .6 + bn(vec2(u * .7, 3.)) * .45), scale = smoothstep(.45, .8, bn(vec2(u * .9, vP.y * 2.4)) * .7 + bn(vec2(u, vP.y) * 6.) * .3), low = smoothstep(1.5, .2, vP.y);
      c = mix(c, vec3(.13, .042, .018), plate * clamp(weep * .5 + low * scale * .8, 0., .85)); c *= mix(1., .8 + .4 * bn(vec2(u * .5, vP.y * .8 + 9.)), plate); c *= 1. - .3 * plate * near * smoothstep(.03, .0, abs(fract(u / 3.) - .5) * 3. - .0) * step(vP.y, 4.); diffuseColor.rgb = c;`, 'vColor.rgb * vec3(1., .82, .6) * .16', 'barge hull');
    grit = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), `float slope = bn(vP.xz * .55) * .6 + bn(vP.xz * 1.7) * .4, damp = clamp(smoothstep(4.9, 3.3, vP.y) * .7 + (slope - .5) * .8, 0., 1.);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.42, .4, .4), damp) * (.86 + .28 * bn(vP.xz * 5.)) * mix(1., .72 + .56 * bh(floor(vP.xz * 28.)), near * .6);`, 'diffuseColor.rgb * vec3(1., .86, .7) * .2', 'barge sand');
  }
  shine ??= new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  load ??= fullCast.then(() => loadVehicle('barge', 218152)); // not needed for the first view, so it comes after everything that is
  load.then(() => o.add(new THREE.LOD().addLevel(part('hull', hide!), 0).addLevel(part('hull_far', hide!), 330, 0.05), part('sand', grit!), part('glow', shine!)));
  const h = new Hull(); h.board(3, 6.33, 2.35, 22 + 6.4, 4.4, 0.5); o.add(h.build());
  return o;
}

/** Foam: turbulent streak astern and two spreading arms. */
function wake(L: number, W: number) {
  const len = L * 2.6, w = W * 5.2, m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, 0, L * 0.5 - len / 2 + 1), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, k: { value: new THREE.Vector4(w, len, W, L) }, v: { value: 1 } },
    vertexShader: 'varying vec2 u; varying vec3 q; void main(){ u = uv; vec4 p = modelMatrix * vec4(position, 1.); q = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec2 u; varying vec3 q; uniform float time, v; uniform vec4 k;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ float x = abs(u.x - .5) * k.x, z = (1. - u.y) * k.y - 1.; // metres from centreline, metres aft of the bow
        float foam = n(q.xz * .9 + time * .4) * .6 + n(q.xz * 2.7 - time * .5) * .4, fade = pow(max(0., 1. - z / k.y), 1.5) * smoothstep(0., 3., z);
        float arm = exp(-pow((x - k.z * .42 - z * .13) / (.7 + z * .028), 2.)), aft = max(0., z - k.w * .92);
        float mid = (1. - smoothstep(k.z * .3, k.z * .5 + aft * .05, x)) * smoothstep(0., 4., aft) * exp(-aft / 45.);
        gl_FragColor = vec4(vec3(.62, .66, .78) * smoothstep(.34, .8, foam) * (arm * .5 + mid * .8) * fade * v, 1.); }`,
  }));
  m.renderOrder = -12.4;
  m.layers.set(GROUND_LAYER);
  return m;
}

// Mid-channel, digitised from the river outline; it continues past the map so boats leave through the haze.
const CHANNEL: P2[] = [[925, -1500], [750, -1400], [585, -1300], [400, -1190], [150, -1060], [-180, -930], [-440, -800], [-585, -680], [-690, -560], [-765, -430], [-805, -300], [-808, -200], [-795, -100], [-753, 0], [-708, 100], [-625, 200], [-542, 300], [-455, 400], [-345, 500], [-240, 600], [-130, 700], [-30, 800], [155, 1000], [326, 1200], [478, 1400], [607, 1600], [705, 1800], [787, 2000]];

export function buildRiver(scene: THREE.Scene) {
  const curve = new THREE.CatmullRomCurve3(CHANNEL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), total = curve.getLength();
  curve.arcLengthDivisions = 600; curve.updateArcLengths();
  const fleet: { o: THREE.Object3D; s: number; dir: number; v: number; off: number; ph: number }[] = [];
  const launch = (o: THREE.Object3D, L: number, W: number, s: number, dir: number, v: number, off: number) => {
    o.add(wake(L, W)); scene.add(o); fleet.push({ o, s: s * total, dir, v, off, ph: s * 40 });
  };
  const gold = 0xffb040, rose = 0xff3a90, ice = 0x58c8ff, violet = 0x9a50ff;
  // everyone keeps right: southbound along the Bund, northbound along Lujiazui
  launch(cruise(46, 11, gold, rose, 0x7a1414, 0, true), 46, 11, 0.415, 1, 3.6, 62);
  launch(cruise(50, 11.5, ice, violet, 0xe8ebee, 1, false), 50, 11.5, 0.5, -1, 4.4, 58);
  launch(cruise(44, 10.5, rose, gold, 0x20254a, 0, false), 44, 10.5, 0.33, 1, 4.1, 84);
  launch(cruise(48, 11, 0x50ffc0, gold, 0x14463c, 1, true), 48, 11, 0.56, -1, 3.5, 92);
  launch(cruise(46, 11, violet, ice, 0xe8ebee, 0, false), 46, 11, 0.24, -1, 4.2, 75);
  launch(barge(), 68, 12.5, 0.46, 1, 2.7, 118); launch(barge(), 68, 12.5, 0.29, -1, 2.5, 116); launch(barge(), 68, 12.5, 0.66, 1, 2.7, 114);
  // a cruise liner has the middle of the channel; another lies at the North Bund terminal
  launch(buildLiner('海上明珠', 'PEARL OF THE SEA'), LINER.len, LINER.w, 0.335, 1, 2.9, 0); const liner = fleet[fleet.length - 1];
  { const moored = buildLiner('东方之星', 'STAR OF THE ORIENT'), a: P2 = [-540, -1034], b: P2 = [-118, -1226], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    moored.position.set((a[0] + b[0]) / 2 - u[1] * 38, 0, (a[1] + b[1]) / 2 + u[0] * 38); moored.rotation.y = Math.atan2(-u[0], -u[1]); scene.add(moored); }
  // the ferry shuttles between two piers and rests at each
  const boat = ferry(), foam = wake(34, 10.5), A = new THREE.Vector3(-812, 0, 318), B = new THREE.Vector3(-292, 0, 352);
  boat.add(foam); scene.add(boat);
  let clock = 0; const cross = (() => { let best = 0, d = Infinity; for (let i = 0; i <= 400; i++) { const p = curve.getPointAt(i / 400), q = Math.hypot(p.x + 552, p.z - 335); if (q < d) { d = q; best = i / 400; } } return best * total; })();
  const pos = new THREE.Vector3(), tan = new THREE.Vector3();
  return function update(dt: number) {
    for (const b of fleet) {
      b.s = (b.s + b.dir * b.v * dt + total) % total;
      curve.getPointAt(b.s / total, pos); curve.getTangentAt(b.s / total, tan).multiplyScalar(b.dir);
      // offset to the right of travel
      b.o.position.set(pos.x - tan.z * b.off, Math.sin(time.value * 0.7 + b.ph) * 0.05 - 0.05, pos.z + tan.x * b.off);
      b.o.rotation.set(Math.sin(time.value * 0.5 + b.ph) * 0.004, Math.atan2(tan.x, tan.z), Math.sin(time.value * 0.8 + b.ph) * 0.009);
    }
    const trip = 130, rest = 24, u0 = clock % (trip + rest), gap = (cross - liner.s) * liner.dir;
    // the captain waits at the pier until the liner has gone by
    if (!(u0 > trip + rest - 3 && gap > -LINER.len / 2 - 60 && gap < LINER.len / 2 + 60 + trip * liner.v)) clock += dt;
    crossing.busy = Math.abs(gap) < LINER.len / 2 + 125;
    if (crossing.phase >= 0) clock = crossing.phase * trip + (crossing.back ? rest + trip : 0);
    const u = clock % (2 * (trip + rest)), back = u > trip + rest, t = Math.min(1, (u - (back ? trip + rest : 0)) / trip), e = t * t * (3 - 2 * t);
    boat.position.lerpVectors(back ? B : A, back ? A : B, e);
    crossing.position.copy(boat.position);
    boat.rotation.y = Math.atan2(B.x - A.x, B.z - A.z) + (back ? Math.PI : 0);
    boat.rotation.z = Math.sin(time.value * 0.9) * 0.008;
    (foam.material as THREE.ShaderMaterial).uniforms.v.value = 4 * t * (1 - t);
  };
}
