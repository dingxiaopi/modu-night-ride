// Nanjing Road East, the pedestrian street that runs west from the Bund: neon, strings of lamps, the inscribed stone at the entrance,
// and the little sightseeing trams that ring their way up and down. Every shop name is invented.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shoppingStreet } from './shopfronts';
import { furnish } from './promenade';
import { time } from './city';
import { crowd, type Seat } from './figures';
import { GROUND_LAYER } from './layers';
import type { CityMap, P2, Walls } from './nav';
import type { Street } from './street';
import { vehiclePart } from './vehicles';

export const NANJING = '南京东路';
const LANE = 2.6, WEST = -1418;
/** Centre line from the Bund westwards, one point a metre: x, z and the direction. */
let mid: { x: number; z: number; ux: number; uz: number }[] = [];
/** Closed line the trams follow: up one side, round, down the other. */
let loop: P2[] = [];

function centre(map: CityMap) {
  const ways = map.walks.filter((w) => w.n === NANJING).sort((a, b) => b.p[0][0] - a.p[0][0]), pts: P2[] = [];
  for (const w of ways) for (const p of w.p) if (!pts.length || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) > 2) pts.push(p);
  let out: P2[] = [];
  for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < l; s++) { const x = a[0] + ((b[0] - a[0]) * s) / l; if (x > WEST) out.push([x, a[1] + ((b[1] - a[1]) * s) / l]); } }
  for (let k = 0; k < 40; k++) out = out.map((p, i): P2 => (i && i < out.length - 1 ? [(out[i - 1][0] + 2 * p[0] + out[i + 1][0]) / 4, (out[i - 1][1] + 2 * p[1] + out[i + 1][1]) / 4] : p));
  mid = out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: p[0], z: p[1], ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; });
}

// name, neon colour, second colour. Upright signs, then the wide ones
const UPRIGHT: [string, string, string][] = [['沪江钟表行', '#ff3a4a', '#ffd23a'], ['永宁百货', '#ff2a3a', '#38e0ff'], ['丰裕食品', '#ffb020', '#ff4030'], ['国泰绸缎庄', '#ff4fa8', '#ffe060'], ['大光明照相', '#38d8ff', '#ff5a8a'], ['和记鞋帽', '#5aff8a', '#ffd23a'],
  ['福源茶庄', '#7dff6a', '#ffb020'], ['南洋参茸行', '#ff5030', '#ffe060'], ['新世纪影院', '#c070ff', '#38e0ff'], ['海派旗袍', '#ff5ab0', '#ffd0f0'], ['金陵药房', '#40ff9a', '#ffffff'], ['红房子西餐', '#ff3030', '#ffd890']];
const WIDE: [string, string, string, string][] = [['永宁百货', 'YONG NING · SINCE 1917', '#ff2a3a', '#ffd23a'], ['新世纪大戏院', 'NEW CENTURY THEATRE', '#38d8ff', '#ff4fa8'], ['丰裕食品公司', '月饼 · 糕点 · 糖果', '#ffb020', '#ff3a3a'], ['南京路 不夜城', 'THE STREET THAT NEVER SLEEPS', '#ff4fa8', '#38e0ff'],
  ['沪江钟表', '钟 表 眼 镜 修 理', '#ffd23a', '#ff3a4a'], ['国泰绸缎', '绫 罗 绸 缎 · 量 体 裁 衣', '#c070ff', '#ffd23a'], ['大光明', '照 相 · 冲 印', '#5aff8a', '#38e0ff'], ['福源茶庄', '龙 井 · 碧 螺 春 · 祁 红', '#7dff6a', '#ffb020']];
const CW = 170, CH = 1000;
function neonSheet() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 2048;
  const zh = '"PingFang SC", "Microsoft YaHei", sans-serif', song = '"Songti SC", "STSong", SimSun, serif';
  g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  /** A bent glass tube: wide glow, saturated body, pale core. */
  const tube = (col: string, w: number, draw: () => void) => { g.save(); g.strokeStyle = g.fillStyle = col; g.shadowColor = col; g.shadowBlur = w * 3.2; g.lineWidth = w; draw(); g.shadowBlur = w; draw(); g.shadowBlur = 0; g.strokeStyle = g.fillStyle = 'rgba(255,255,255,.62)'; g.lineWidth = w * 0.34; draw(); g.restore(); };
  UPRIGHT.forEach(([t, a, b], i) => {
    const x = i * CW; g.save(); g.beginPath(); g.rect(x, 0, CW, CH); g.clip();
    const l = g.createLinearGradient(x, 0, x + CW, 0); l.addColorStop(0, '#0c0508'); l.addColorStop(0.5, '#1c0c12'); l.addColorStop(1, '#0c0508'); g.fillStyle = l; g.fillRect(x, 0, CW, CH);
    tube(b, 6, () => { g.beginPath(); g.roundRect(x + 12, 12, CW - 24, CH - 24, 16); g.stroke(); }); tube(a, 3.5, () => { g.beginPath(); g.roundRect(x + 23, 23, CW - 46, CH - 46, 10); g.stroke(); });
    const step = (CH - 90) / t.length, px = Math.min(118, step * 0.86); g.font = `800 ${px}px ${i % 3 === 1 ? song : zh}`;
    [...t].forEach((ch, k) => { const y = 45 + step * (k + 0.5) + 4; g.save(); g.fillStyle = a; g.shadowColor = a; g.shadowBlur = 16; g.fillText(ch, x + CW / 2, y); g.shadowBlur = 5; g.fillText(ch, x + CW / 2, y); g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.8; g.strokeText(ch, x + CW / 2, y); g.restore(); });
    g.restore();
  });
  WIDE.forEach(([t, sub, a, b], i) => {
    const x = (i % 2) * 1024, y = 1024 + Math.floor(i / 2) * 256; g.save(); g.beginPath(); g.rect(x, y, 1024, 256); g.clip(); g.fillStyle = '#0a0508'; g.fillRect(x, y, 1024, 256);
    for (let k = 0; k < 13; k++) { g.save(); g.globalAlpha = 0.3; tube(b, 3, () => { g.beginPath(); g.moveTo(x + 512, y + 300); const q = Math.PI * (1.04 + (k * 0.92) / 12); g.lineTo(x + 512 + Math.cos(q) * 900, y + 300 + Math.sin(q) * 900); g.stroke(); }); g.restore(); } // sunburst
    tube(b, 6, () => { g.beginPath(); g.roundRect(x + 14, y + 14, 996, 228, 20); g.stroke(); });
    g.letterSpacing = '14px'; g.font = `800 ${[...t].length > 5 ? 118 : 134}px ${i % 2 ? song : zh}`; g.fillStyle = a; g.shadowColor = a; g.shadowBlur = 18; g.fillText(t, x + 519, y + 106, 940); g.shadowBlur = 5; g.fillText(t, x + 519, y + 106, 940); g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.strokeText(t, x + 519, y + 106, 940);
    g.letterSpacing = '5px'; g.font = `700 36px ${zh}`; g.fillStyle = b; g.shadowColor = b; g.shadowBlur = 14; g.fillText(sub, x + 514, y + 205, 900); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const steady = (g: THREE.BufferGeometry, name: string, v: number[]) => { const n = g.attributes.position.count, a = new Float32Array(n * v.length); for (let i = 0; i < n; i++) a.set(v, i * v.length); return g.setAttribute(name, new THREE.BufferAttribute(a, v.length)); };

/** Tells which walls look on to the street, before anything is built. */
export function shopFronts(map: CityMap) {
  centre(map);
  return (a: P2, b: P2) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; if (l < 7) return false;
    return mid.some((q) => Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < 1 && Math.abs((z - q.z) * q.ux - (x - q.x) * q.uz) < 15 && Math.abs(((b[0] - a[0]) * q.ux + (b[1] - a[1]) * q.uz) / l) > 0.85);
  };
}
export const spine = () => mid;

export function buildNanjing(map: CityMap, scene: THREE.Scene, walls: Walls, street: Street) {
  const { trunks } = street;
  if (mid.length < 60) return;
  const rnd = (k: number) => { const v = Math.sin(k * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
  const near = map.buildings.filter((b) => b.m < 3 && b.p.some((p) => p[0] < -1090 && p[0] > -1470 && p[1] > -400 && p[1] < -160));
  /** The wall met by looking sideways from the middle of the street. */
  const wallAt = (i: number, side: number) => {
    const q = mid[i], o: P2 = [-q.uz * side, q.ux * side]; let best = 24, hit: { d: number; n: P2; h: number; s: string; door: number } | null = null;
    for (const b of near) b.p.forEach((a, k) => {
      const c = b.p[(k + 1) % b.p.length], ex = c[0] - a[0], ez = c[1] - a[1], den = o[0] * ez - o[1] * ex; if (Math.abs(den) < 1e-6) return;
      const t = ((a[0] - q.x) * ez - (a[1] - q.z) * ex) / den, v = ((a[0] - q.x) * o[1] - (a[1] - q.z) * o[0]) / den;
      if (t > 3 && t < best && v >= 0 && v <= 1) { const l = Math.hypot(ex, ez); let n: P2 = [ez / l, -ex / l]; if (n[0] * o[0] + n[1] * o[1] > 0) n = [-n[0], -n[1]]; best = t; hit = { d: t, n, h: b.h, s: b.s, door: b.h > 9 && l > 13 ? Math.abs(v - 0.5) * l : 99 }; }
    });
    const f = hit as { d: number; n: P2; h: number; s: string; door: number } | null; return f && { ...f, x: q.x + o[0] * f.d, z: q.z + o[1] * f.d };
  };
  shoppingStreet(scene, walls, mid.length, wallAt);
  furnish(scene, walls, mid, wallAt, street);
  const faces: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = [], bulbs: THREE.BufferGeometry[] = [], spill: THREE.BufferGeometry[] = [], pools: THREE.BufferGeometry[] = [];
  const face = (w: number, h: number, u: number[], seed: number) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, at = new Float32Array(8); for (let i = 0; i < 4; i++) { at[i * 2] = uv.getX(i); at[i * 2 + 1] = uv.getY(i); uv.setXY(i, (u[0] + uv.getX(i) * u[2]) / 2048, 1 - (u[1] + (1 - uv.getY(i)) * u[3]) / 2048); } g.setAttribute('at', new THREE.BufferAttribute(at, 2)); return steady(g, 'seed', [seed]); };
  const frameAt = (x: number, y: number, z: number, n: P2) => new THREE.Matrix4().makeRotationY(Math.atan2(n[0], n[1])).setPosition(x, y, z);
  const bulbRow = (path: [number, number][], z: number, col: string, m: THREE.Matrix4) => { // chasing bulbs round a sign
    let k = 0; for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.26)); for (let j = 0; j < n; j++, k++) { const c = new THREE.Color(col).lerp(new THREE.Color('#ffd9a0'), 0.55), q = new THREE.OctahedronGeometry(0.05).translate(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, z).applyMatrix4(m); q.deleteAttribute('uv'); q.deleteAttribute('normal'); bulbs.push(steady(steady(q, 'color', c.toArray()), 'ph', [k])); } } };
  const glowAt = (x: number, y: number, z: number, n: P2, w: number, h: number, col: string, k: number) => spill.push(steady(new THREE.PlaneGeometry(w, h).applyMatrix4(frameAt(x + n[0] * 0.35, y, z + n[1] * 0.35, n)), 'tint', new THREE.Color(col).multiplyScalar(k).toArray()));
  const poolAt = (x: number, z: number, r: number, col: string, k: number) => pools.push(steady(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2).translate(x, 0, z), 'tint', new THREE.Color(col).multiplyScalar(k).toArray()));
  let n = 0, wide = 0;
  for (const side of [1, -1]) for (let i = side > 0 ? 22 : 30; i < mid.length - 6; i += 8 + Math.floor(rnd(n * 3.3) * 6), n++) {
    const f = wallAt(i, side); if (!f || f.h < 13) continue;
    if (n % 4 === 2 && f.h > 17) { // a wide one flat on the wall
      const e = wallAt(Math.min(mid.length - 1, i + 6), side), e2 = wallAt(Math.max(0, i - 6), side); if (!e || !e2 || Math.abs(e.d - f.d) > 0.9 || Math.abs(e2.d - f.d) > 0.9) continue;
      const k = wide++ % WIDE.length, w = 10.5, h = w / 4, y = Math.min(f.h - 3.2, 9.5 + rnd(n) * 4), m = frameAt(f.x + f.n[0] * 1.15, y, f.z + f.n[1] * 1.15, f.n);
      faces.push(face(w, h, [(k % 2) * 1024, 1024 + Math.floor(k / 2) * 256, 1024, 256], n + 0.5).translate(0, 0, 0.13).applyMatrix4(m)); iron.push(new RoundedBoxGeometry(w + 0.5, h + 0.5, 0.22, 2, 0.05).applyMatrix4(m));
      for (const x of [-w * 0.4, 0, w * 0.4]) iron.push(new RoundedBoxGeometry(0.1, 0.1, 1.2, 1, 0.01).translate(x, 0, -0.6).applyMatrix4(m));
      bulbRow([[-w / 2 - 0.12, -h / 2 - 0.12], [w / 2 + 0.12, -h / 2 - 0.12], [w / 2 + 0.12, h / 2 + 0.12], [-w / 2 - 0.12, h / 2 + 0.12]], 0.16, WIDE[k][3], m);
      glowAt(f.x, y, f.z, f.n, w * 1.9, h * 4, WIDE[k][2], 0.34); poolAt(f.x + f.n[0] * 5, f.z + f.n[1] * 5, 7, WIDE[k][2], 0.05); i += 7; continue;
    }
    const k = (n * 5 + (side > 0 ? 0 : 3)) % UPRIGHT.length, h = Math.min(f.h - 7.5, 6.2 + rnd(n * 7.7) * 3.4), w = (h * CW) / CH, y = 5.6 + h / 2 + rnd(n * 1.9) * Math.min(3, f.h - 13), out = w / 2 + 0.75;
    const along: P2 = [f.n[1], -f.n[0]], X = f.x + f.n[0] * out, Z = f.z + f.n[1] * out; // hangs square to the wall, a face each way
    for (const s of [1, -1]) faces.push(face(w, h, [k * CW, 0, CW, CH], n).translate(0, 0, 0.16).applyMatrix4(frameAt(X, y, Z, [along[0] * s, along[1] * s])));
    const m = frameAt(X, y, Z, along); iron.push(new RoundedBoxGeometry(w + 0.16, h + 0.16, 0.29, 2, 0.06).applyMatrix4(m));
    for (const e of [-0.38, 0.38]) iron.push(new RoundedBoxGeometry(0.75, 0.07, 0.07, 1, 0.01).translate(0, 0, 0).applyMatrix4(frameAt(f.x + f.n[0] * 0.36, y + h * e, f.z + f.n[1] * 0.36, along)));
    glowAt(f.x, y, f.z, f.n, 6.5, h * 1.7, UPRIGHT[k][1], 0.32); poolAt(X + f.n[0] * 0.8, Z + f.n[1] * 0.8, 5, UPRIGHT[k][1], 0.065);
  }
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, name: string) => { if (!g.length) return null; const o = new THREE.Mesh(mergeGeometries(g), m); o.name = name; scene.add(o); return o; };
  const neon = new THREE.MeshBasicMaterial({ map: neonSheet() });
  neon.onBeforeCompile = (sh) => { // breathing, a band of light running up, letters lit one after another; a tired tube here and there
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; attribute vec2 at; varying float vS; varying vec2 vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = seed; vA = at;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float time; varying float vS; varying vec2 vA;').replace('#include <map_fragment>', `#include <map_fragment>
      { float r = fract(sin(vS * 91.7) * 4375.5), t = time * (.5 + .4 * r) + r * 20., mode = mod(floor(vS), 4.), k = 1.;
        if (mode < 1.) k = .82 + .3 * sin(t * 2.4); else if (mode < 2.) k = .75 + .6 * exp(-pow((fract(vA.y - t * .35) - .5) * 5., 2.));
        else if (mode < 3.) k = mix(.16, 1.1, step(1. - min(1., fract(t * .16) * 1.7), vA.y)) ; else k = 1. - .55 * step(.93, fract(sin(floor(time * 11.) * 12.9 + r * 50.) * 437.5)) * step(.55, r);
        diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.25)) * 1.45 * k; }`);
  };
  add(faces, neon, 'neon');
  add(iron, new THREE.MeshStandardMaterial({ color: 0x1b1614, roughness: 0.5, metalness: 0.5 }), 'neon frames');
  const chase = new THREE.MeshBasicMaterial({ vertexColors: true });
  chase.onBeforeCompile = (sh) => { sh.uniforms.time = time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ph; uniform float time; varying float vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = .35 + 2.6 * step(.5, fract(ph / 4. - time * 1.6));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vK;'); };
  add(bulbs, chase, 'neon bulbs');
  const soft = (depth: boolean) => new THREE.ShaderMaterial({ transparent: depth, depthWrite: false, depthTest: depth, // the pools belong with the ground layers, under everything that stands on them
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 tint; varying vec3 c; varying vec2 u; void main(){ c = tint; u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 c; varying vec2 u; void main(){ float r = max(0., 1. - dot(u, u)); gl_FragColor = vec4(c * r * r * r, 1.); }' });
  add(spill, soft(true), 'neon spill')!.layers.set(GROUND_LAYER);
  { const o = add(pools, soft(false), 'neon pools')!; o.renderOrder = -12.9; o.layers.set(GROUND_LAYER); }

  // ---- strings of lamps from wall to wall
  const lampAt: THREE.Vector3[] = [], cords: THREE.BufferGeometry[] = [];
  for (let i = 14; i < mid.length - 8; i += 15) {
    const a = wallAt(i, 1), b = wallAt(i, -1); if (!a || !b || a.h < 12 || b.h < 12) continue;
    const A = new THREE.Vector3(a.x, 8.6, a.z), B = new THREE.Vector3(b.x, 8.6, b.z), l = A.distanceTo(B), N = Math.round(l / 0.75), pts: THREE.Vector3[] = [];
    for (let k = 0; k <= N; k++) { const t = k / N, p = A.clone().lerp(B, t); p.y -= 1.5 * 4 * t * (1 - t); pts.push(p); if (k && k < N) lampAt.push(p.clone().add(new THREE.Vector3(0, -0.11, 0))); }
    cords.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, 0.012, 4));
  }
  const lamps = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.085, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 1.9, 0.95) }), lampAt.length), M = new THREE.Matrix4();
  lampAt.forEach((p, i) => lamps.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z))); lamps.computeBoundingSphere(); scene.add(lamps);
  { const o = add(cords, new THREE.MeshBasicMaterial({ color: 0x0a0a0c }), 'lamp cords'); o?.layers.set(GROUND_LAYER); }

  // ---- the stone at the corner of the Bund
  { const q = mid[7], n: P2 = [-q.ux, -q.uz], x = q.x + q.uz * 6.2, z = q.z - q.ux * 6.2, m = frameAt(x, 0, z, n), c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 384;
    g.fillStyle = '#5c1a16'; g.fillRect(0, 0, 1024, 384); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rnd(i) > 0.5 ? '255,190,170' : '20,4,4'},${0.04 + 0.1 * rnd(i + 0.5)})`; g.fillRect(rnd(i * 1.7) * 1024, rnd(i * 2.3) * 384, 2, 2); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 148px "Kaiti SC", "STKaiti", KaiTi, serif'; g.fillStyle = '#2a0806'; g.fillText('南京路步行街', 516, 164, 960); g.fillStyle = '#ffcf6a'; g.fillText('南京路步行街', 512, 158, 960); g.font = '600 40px Georgia, serif'; g.letterSpacing = '8px'; g.fillText('NANJING ROAD EAST', 512, 312);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const slab = new THREE.Mesh(new RoundedBoxGeometry(4.6, 1.8, 0.7, 3, 0.05).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: 0x5c1a16, roughness: 0.25 })), foot = new THREE.Mesh(new RoundedBoxGeometry(5.2, 0.34, 1.2, 2, 0.04).translate(0, 0.17, 0), new THREE.MeshStandardMaterial({ color: 0x6e6a64, roughness: 0.6 }));
    const text = [1, -1].map((s) => new THREE.PlaneGeometry(4.5, 1.69).translate(0, 1.2, 0.356).rotateY(s > 0 ? 0 : Math.PI)), words = new THREE.Mesh(mergeGeometries(text), new THREE.MeshBasicMaterial({ map: t, color: 0xb0a8a0 }));
    const o = new THREE.Group(); o.add(slab, foot, words); o.applyMatrix4(m); scene.add(o);
    const P = (a: number, b: number): P2 => [x + n[1] * a + n[0] * b, z - n[0] * a + n[1] * b], w = [P(-2.6, -0.6), P(2.6, -0.6), P(2.6, 0.6), P(-2.6, 0.6)]; w.forEach((v, k) => walls.add(v, w[(k + 1) % 4], true)); }

  // ---- the trams' line, kept off whatever trees stand near the middle
  const lane = (s: number) => mid.slice(16, -14).map((q): P2 => { let d = LANE; const at = (e: number): P2 => [q.x - q.uz * s * e, q.z + q.ux * s * e]; for (; d > 1.7 && trunks.some((t) => { const p = at(d); return Math.hypot(t[0] - p[0], t[1] - p[1]) < 2.9; }); d -= 0.15); return at(d); });
  const go = lane(1), back = lane(-1).reverse(), turn = (a: P2, b: P2, ux: number, uz: number): P2[] => Array.from({ length: 9 }, (_, i) => { const t = (Math.PI * (i + 1)) / 10, c: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, k = Math.cos(t); return [c[0] + (a[0] - c[0]) * k + ux * Math.sin(t) * r * 1.5, c[1] + (a[1] - c[1]) * k + uz * Math.sin(t) * r * 1.5]; });
  const e = mid[mid.length - 15], b = mid[16];
  loop = [...go, ...turn(go[go.length - 1], back[0], e.ux, e.uz), ...back, ...turn(back[back.length - 1], go[0], -b.ux, -b.uz)];
  for (let k = 0; k < 12; k++) loop = loop.map((p, i): P2 => { const a = loop[(i + loop.length - 1) % loop.length], c = loop[(i + 1) % loop.length]; return [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4]; });
}

export const tramLine = () => loop;
/** Index of the loop point nearest to a place. */
export function tramNear(x: number, z: number) { let b = 0, d = Infinity; loop.forEach((p, i) => { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < d) { d = q; b = i; } }); return b; }

const SEATS: Seat[] = [];
[-2.35, -1.45, -0.55, 0.35].forEach((z, r) => [-0.52, 0, 0.52].forEach((x, i) => { if ((r * 3 + i * 5) % 7 !== 3) SEATS.push({ x, y: 0.44, z: z - 0.02, h: (((r + i) % 3) - 1) * 0.35, pose: { clip: 'm_sit', at: r * 0.7 + i, ...(i === 1 && r % 2 ? { R: [-0.08, 0.95, 0.36] } : {}) } }); }));
const DRIVER: Seat = { x: 0, y: 0.45, z: 1.52, h: 0, pose: { clip: 'm_sit', at: 0.5, wheel: { c: [0, 0.75, 0.66], r: 0.2, tilt: 0.7, at: [0.35, 0.45] } } };
let riders: ReturnType<typeof crowd> | null = null, driver: ReturnType<typeof crowd> | null = null, kit: { body: THREE.Material; metal: THREE.Material; glow: THREE.Material; signs: THREE.Mesh } | null = null, next = 0;
export function buildTram(cast: Promise<void>) {
  if (!kit) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 112; g.fillStyle = '#0d3a2c'; g.fillRect(0, 0, 512, 112); g.strokeStyle = '#d9a441'; g.lineWidth = 6; g.strokeRect(7, 7, 498, 98); g.fillStyle = '#ffe2a0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 62px "Kaiti SC", KaiTi, serif'; g.fillText('南京路 铛铛车', 256, 60, 470);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    kit = { body: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 1.4, side: THREE.DoubleSide, emissive: 0x2a1a0a, emissiveIntensity: 0.6 }), metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.45, envMapIntensity: 2, side: THREE.DoubleSide, emissive: 0x1a1006 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.9, 1.9) }), signs: new THREE.Mesh(mergeGeometries([new THREE.PlaneGeometry(0.88, 0.19).translate(0, 2.6, 3.4), new THREE.PlaneGeometry(0.88, 0.19).rotateY(Math.PI).translate(0, 2.6, -3.4)]), new THREE.MeshBasicMaterial({ map: t })) };
  }
  const k = kit, group = new THREE.Group(), n = next++, part = (p: string, m: THREE.Material) => new THREE.Mesh(vehiclePart(`dingding/${p}`), m);
  group.add(part('body', k.body), new THREE.LOD().addLevel(part('metal', k.metal), 0).addLevel(part('metal_far', k.metal), 30, 0.1), part('glow', k.glow), k.signs.clone());
  cast.then(async () => {
    const light = (y: number, up: number) => (0.34 + 0.34 * THREE.MathUtils.smoothstep(y, 0.6, 2)) * (0.75 + 0.35 * up);
    riders ??= crowd(['f01', 'm03', 'f04', 'm09', 'f06', 'm01', 'f08', 'm06'], SEATS, light, 0.82); driver ??= crowd(['m07'], [DRIVER], light, 0.82, [1.25, 0.5, 0.42]);
    group.add(await driver.lod(0)); group.add(await riders.lod(n % 3));
  });
  return { group };
}
