// The city bus. Its body, saloon and wheels are modelled in Blender (scripts/vehicles/build-bus.py); livery, signs and people are added here.
// Front is +z; the doors are on the right (-x), towards the kerb.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowd, type Seat } from './figures';
import { fitPoles } from './trolley';
import { vehiclePart } from './vehicles';

export const BUS = { len: 10.5, w: 2.5, h: 3.15 };
const L = BUS.len / 2, W = BUS.w / 2, R = 0.48, FRONT = 2.75, REAR = -2.6;
/** Livery: skirt, sweep. */
const LIVERY = [[0x0f5fb4, 0x35a7e8], [0x11885a, 0x7cc84a], [0xb8141f, 0xf0752a]];
const ROUTES = ['20路  外滩', '37路  北京东路', '65路  外白渡桥', '71路  延安东路外滩', '33路  十六铺', '隧道六线  陆家嘴', '陆家嘴金融城1路', '81路  东方明珠'];
const ease = (a: number, b: number, x: number) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The nose of the model at (x, y); same curve as in build-bus.py. */
const nose = (x: number, y: number) => { const u = Math.min(1, Math.abs(x) / W); return L - 0.06 * u * u - 0.49 * (1 - (1 - u ** 5) ** (1 / 2.2)) - 0.17 * ease(0.95, 2.9, y) ** 1.2 - 0.035 * ease(0.5, 0.28, y) + 0.03 * ease(0.42, 0.5, y) * ease(0.72, 0.62, y); };

/** Double seats: side (+1 is the driver's side), z, floor height. */
const SEATS: [number, number, number][] = [];
for (const s of [-1, 1]) for (let z = -4.3; z < 2.6; z += 0.86) if (s > 0 || z < -1.3 || z > 1.1) SEATS.push([s, z, z < -1.2 ? 0.62 : 0.42]);
const CAST = ['m01', 'f03', 'm05', 'f07', 'm08', 'f02', 'm04', 'f04'];
/** Who is aboard, and what they are doing. */
function passengers(): Seat[] {
  const out: Seat[] = [];
  SEATS.forEach(([s, z, y], k) => [-0.2, 0.2].forEach((o, i) => {
    const n = (k * 7 + i * 5 + (s > 0 ? 3 : 0)) % 10;
    if (n < 6) out.push({ x: s * 0.76 + o, y, z: z - 0.02, h: o * s > 0 ? -s * 0.16 : (n % 3 - 1) * 0.1, pose: n % 3 ? { clip: 'm_sit', at: n * 0.5 } : { clip: 'm_sit', at: n * 0.5, R: [-0.08, 0.86, 0.34] } }); // some look at a phone
  }));
  out.push({ x: -0.66, y: 0.42, z: 0.5, h: 1.0, pose: { clip: '*_idle', at: 1, hold: { side: 1, at: [-0.36, 1.38, 0.82], K: [0, -1, 0], F: [0.3, 0, 1] } } }, { x: -0.72, y: 0.42, z: -0.55, h: 1.75, pose: { clip: '*_text', at: 2 } },
    { x: 0.12, y: 0.42, z: 1.62, h: 0.5, pose: { clip: '*_idle', at: 2, hold: { side: 0, at: [0.4, 1.912, 1.92], K: [0, 0, 1], F: [0.35, 1, 0] } } }, { x: -0.12, y: 0.62, z: -2.42, h: -0.7, pose: { clip: '*_look', at: 3, hold: { side: 1, at: [-0.4, 1.912, -2.24], K: [0, 0, 1], F: [-0.35, 1, 0] } } });
  return out;
}
/** Shirt, tie and white gloves; both hands on the wheel (C, R_ and T in build-bus.py). */
const DRIVER: Seat = { x: 0.68, y: 0.46, z: 3.9, h: 0, pose: { clip: 'm_sit', at: 0.5, wheel: { c: [0, 0.7, 0.46], r: 0.225, tilt: 0.489, at: [0.35, 0.5] } } };
const DRIVERS = ['m07'];
let aboard: ReturnType<typeof crowd> | null = null, atWheel: ReturnType<typeof crowd> | null = null;

function signs() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 1024; c.height = 64 * ROUTES.length; // left half: destinations; right half: advertisements, with number plates in the gaps between them
  g.fillStyle = '#050403'; g.fillRect(0, 0, c.width, c.height);
  g.font = '600 44px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffb020';
  ROUTES.forEach((t, i) => g.fillText(t, 256, i * 64 + 34, 490));
  g.fillStyle = '#050403'; // LED dots
  for (let x = 0; x < 512; x += 4) g.fillRect(x, 0, 1, c.height);
  for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, 512, 1);
  // right half: advertisements for the driver's side, 4 x 0.62 m
  ([['鲜肉月饼 现烤现卖', '老字号 · 趁热吃', '#e8b020', '#a8201a', '#fff4d8'], ['浦江夜游', '每晚七点 十六铺码头', '#1a2f80', '#6a3aa0', '#ffffff'], ['周末 去江边走走', '全程亲水步道 免费开放', '#0f6a58', '#6ab87a', '#ffffff'], ['点外卖 上魔都外卖', '热食速递 准时送到', '#f2b400', '#ffd860', '#17140a']] as const).forEach(([a, b, c0, c1, ink], i) => {
    const y = i * 128, q = g.createLinearGradient(512, y, 1024, y + 80); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(512, y, 512, 80);
    g.fillStyle = 'rgba(255,255,255,.14)'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(860 + k * 38, y + 60 - k * 9, 44, 0, 7); g.fill(); }
    g.fillStyle = ink; g.textAlign = 'left'; g.font = '800 42px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(a, 528, y + 31, 350); g.font = '500 19px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(b, 530, y + 65, 300);
  });
  g.textAlign = 'center';
  ['沪B·O3817', '沪A·O6625', '沪D·O1194', '沪B·O7050'].forEach((p, i) => { const y = i * 128 + 82; g.fillStyle = '#0a3aa8'; g.fillRect(512, y, 150, 44); g.strokeStyle = g.fillStyle = '#f4f7fb'; g.lineWidth = 2; g.strokeRect(515, y + 3, 144, 38); g.font = '700 27px "DIN Alternate", "Arial Narrow", "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(p, 587, y + 24, 132); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t, vertexColors: true });
}

/** Paint: white above, a coloured skirt sweeping up to the tail, panel joints. The wheel arches are cut out here. */
function coat([skirt, sweep]: number[]) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.6 });
  m.customProgramCacheKey = () => 'bus-coat';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.skirt = { value: new THREE.Color(skirt) }; sh.uniforms.sweep = { value: new THREE.Color(sweep) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; uniform vec3 skirt, sweep;
      float aa(float d){ return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q = vP.zy; float flank = step(1.1, abs(vP.x));
        float hub = min(length(q - vec2(${FRONT}, ${R})), length(q - vec2(${REAR}, ${R}))); if (hub < .57 && flank > .5) discard;
        float tail = smoothstep(-1.2, -5.2, q.x), nose = smoothstep(3.6, 5.2, q.x), top = .62 + 2.3 * tail * tail - .06 * nose;
        diffuseColor.rgb = mix(vec3(.86, .875, .89), sweep, aa(q.y - top - .11 - .16 * tail) * step(q.y, 2.88));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9), aa(abs(q.y - top - .02) - .012) * step(q.y, 2.88));
        diffuseColor.rgb = mix(diffuseColor.rgb, skirt, aa(q.y - top) * step(q.y, 2.88));
        float px = length(fwidth(vP)), j = 1.;
        if (flank > .5 && q.y < .98) { j = min(abs(q.y - .74), 1.); ${[4.55, 3.42, 2.08, 1.4, 0.68, -0.82, -1.6, -3.4, -4.2, -4.95].map((z) => `j = min(j, abs(q.x - (${z.toFixed(2)})));`).join(' ')} }
        if (abs(vP.z) > 5. && flank < .5) j = min(abs(q.y - .54), vP.z > 0. ? abs(abs(vP.x) - .52) + step(.54, q.y) : abs(abs(vP.x) - .93));
        if (q.y > 2.8) j = min(j, abs(mod(q.x, 1.75) - .4) + step(2.95, q.y));
        diffuseColor.rgb *= 1. - .82 * clamp(.5 - (j - .0035) / max(px, .001), 0., 1.) * min(1., .012 / max(px, 1e-4));
        diffuseColor.rgb *= mix(.45, 1., smoothstep(.24, .62, q.y)); }`);
  };
  return m;
}
const trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.4, side: THREE.DoubleSide });
const lit = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const pane = new THREE.MeshPhysicalMaterial({ color: 0x0a0f13, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 2.2 });
const lamp = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3, 3, 3) }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 0.12, 0.06) });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.45, 1.42, 1.32) });

// ---- the old trolleybus: cream over red, wooden seats, tungsten light
const oldCoat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.5, side: THREE.DoubleSide });
oldCoat.customProgramCacheKey = () => 'trolley-coat';
oldCoat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; float aa(float d){ return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }').replace('#include <color_fragment>', `#include <color_fragment>
    { float hub = min(length(vP.zy - vec2(${FRONT}, ${R})), length(vP.zy - vec2(${REAR}, ${R}))), flank = step(1.05, abs(vP.x)); if (hub < .566 && flank > .5 && abs(vP.x) < 1.249) discard;
      float belt = vP.z > 4.6 ? 1. - .36 * (1. - smoothstep(0., 1., abs(vP.x))) : 1.;
      diffuseColor.rgb = mix(vec3(.8, .7, .5), vec3(.4, .018, .022), aa(vP.y - belt));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.4, .018, .022), aa(abs(vP.y - 2.44) - .02) * step(vP.y, 2.6));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .56, .43), step(2.8, vP.y));
      float px = length(fwidth(vP)), j = 1.; if (flank > .5 && vP.y < .98) { ${[4.55, 3.4, 2.05, 1.4, 0.7, -0.84, -1.6, -3.4, -4.3].map((z) => `j = min(j, abs(vP.z - (${z.toFixed(2)})));`).join(' ')} }
      diffuseColor.rgb *= 1. - .7 * clamp(.5 - (j - .003) / max(px, .001), 0., 1.) * min(1., .012 / max(px, 1e-4)); diffuseColor.rgb *= mix(.45, 1., smoothstep(.24, .6, vP.y)); }`);
};
const oldSaloon = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), oldGlow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.35, 1.1) });
oldSaloon.customProgramCacheKey = () => 'trolley-saloon';
oldSaloon.onBeforeCompile = (sh) => { // the saloon is the modern bus's: whatever would stick out of the rounder ends is trimmed off
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <color_fragment>', '#include <color_fragment>\n{ float u = min(abs(vP.x) / 1.235, 1.), up = vP.z > 0. ? .1 * smoothstep(.95, .3, vP.y) + .3 * pow(smoothstep(1.05, 2.95, vP.y), 1.25) : .12 * smoothstep(.95, .3, vP.y) + .34 * pow(smoothstep(1., 2.95, vP.y), 1.2); if (abs(vP.z) > 5.21 - up - .62 * (1. - pow(max(0., 1. - pow(u, 3.7)), .4545))) discard; vec3 c = diffuseColor.rgb; float l = max(c.b, c.g); if (c.b > c.r * 1.7) c = vec3(.62, .3, .11) * l * 1.5; diffuseColor.rgb = c * vec3(1.08, .9, .68); } // blue shells become varnished slats'); };
let plates: THREE.Mesh | null = null;
function oldSigns() {
  if (plates) return plates.clone();
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 512; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2e6c4'; g.fillRect(0, 0, 1024, 192); g.fillStyle = '#8c1218'; g.font = '800 128px "Songti SC", "PingFang SC", serif'; g.fillText('20', 120, 100); g.fillStyle = '#1c1612'; g.font = '700 92px "Songti SC", "PingFang SC", serif'; g.fillText('外 滩 环 线', 600, 100, 740);
  g.fillStyle = '#6e0a10'; g.fillRect(0, 192, 1024, 160); g.fillStyle = '#f0d48c'; g.font = '700 104px "Songti SC", "PingFang SC", serif'; g.fillText('上 海 电 车', 512, 274, 960);
  g.fillStyle = '#0a3aa8'; g.fillRect(0, 352, 512, 160); g.fillStyle = '#f4f7fb'; g.font = '700 104px "DIN Alternate", "Arial Narrow", "PingFang SC", sans-serif'; g.fillText('沪D·O0020', 256, 434, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const put = (w: number, h: number, y0: number, y1: number, k: number, wide = 1) => { const q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * wide, 1 - (y1 + (y0 - y1) * uv.getY(i)) / 512); return q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(k), 3)); };
  plates = new THREE.Mesh(mergeGeometries([put(1.14, 0.2, 0, 192, 0.72).translate(0, 2.52, 5.062), put(1.1, 0.19, 0, 192, 0.7).rotateY(-Math.PI / 2).translate(-1.185, 2.06, 2.74), put(0.44, 0.125, 352, 512, 0.5, 0.5).translate(0, 0.42, 5.292),
    put(0.44, 0.135, 352, 512, 0.5, 0.5).rotateY(Math.PI).translate(0, 0.62, -5.225), ...[-1, 1].map((s) => put(1.7, 0.27, 192, 352, 0.5).rotateY((s * Math.PI) / 2).translate(s * 1.256, 0.68, s > 0 ? 0.1 : 1.36))]), new THREE.MeshBasicMaterial({ map: t, vertexColors: true }));
  return plates;
}

let kit: { signs: THREE.BufferGeometry[]; sign: THREE.Material; coats: THREE.Material[] } | null = null;
function lettering(i: number) {
  const tone = (q: THREE.BufferGeometry, v: number) => q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(v), 3));
  const cut = (g: THREE.BufferGeometry, x: number, y: number, w: number, h: number) => { const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + uv.getX(k) * w) / 1024, 1 - (y + (1 - uv.getY(k)) * h) / (64 * ROUTES.length)); return g; };
  const bent = (w: number, h: number, y: number, o: number) => { const g = new THREE.PlaneGeometry(w, h, 12, 2).translate(0, y, 0), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, nose(p.getX(k), p.getY(k)) + o); return g; };
  const route = (g: THREE.BufferGeometry) => tone(cut(g, 0, i * 64, 512, 64), 1.9), plate = (g: THREE.BufferGeometry) => tone(cut(g, 512, (i % 4) * 128 + 82, 150, 44), 0.55);
  return mergeGeometries([route(bent(1.86, 0.24, 2.555, 0.012)), route(new THREE.PlaneGeometry(1.1, 0.16).rotateY(-Math.PI / 2).translate(-1.19, 2.3, 2.73)), route(new THREE.PlaneGeometry(1.1, 0.145).rotateY(Math.PI).translate(0, 2.525, -L + 0.033)),
    plate(bent(0.44, 0.13, 0.64, 0.016)), plate(new THREE.PlaneGeometry(0.44, 0.13).rotateY(Math.PI).translate(0, 1.1625, -L - 0.014)),
    tone(cut(new THREE.PlaneGeometry(3.7, 0.55).rotateY(Math.PI / 2).translate(W + 0.006, 0.665, 0.08), 512, (i % 4) * 128, 512, 80), 0.42)]);
}
let next = 0;
/** The passengers get on once `cast` is here. */
export function buildBus(cast: Promise<void>, old = false) {
  kit ??= { signs: ROUTES.map((_, i) => lettering(i)), sign: signs(), coats: LIVERY.map(coat) };
  const k = kit, group = new THREE.Group(), n = next++, wheels: THREE.Object3D[] = [], part = (p: string, m: THREE.Material) => new THREE.Mesh(vehiclePart(`${old && !/saloon|wheel/.test(p) ? 'trolley' : 'bus'}/${p}`), m);
  const pair = (p: string, m: THREE.Material, d: number) => new THREE.LOD().addLevel(part(p, m), 0).addLevel(part(`${p}_far`, m), d, 0.1);
  const glass = part('glass', pane), brake = part('brake', red);
  glass.renderOrder = 3; brake.visible = false;
  group.add(part('paint', old ? oldCoat : k.coats[n % k.coats.length]), pair('trim', trim, 34), pair('saloon', old ? oldSaloon : lit, 26), part('lamp', lamp), part('glow', old ? oldGlow : glow), old ? oldSigns() : new THREE.Mesh(k.signs[n % ROUTES.length], k.sign), glass, brake);
  cast.then(async () => {
    const light = (y: number, up: number) => (0.26 + 0.5 * THREE.MathUtils.smoothstep(y, 0.5, 2.3)) * (0.68 + 0.45 * up);
    aboard ??= crowd(CAST, passengers(), light);
    atWheel ??= crowd(DRIVERS, [DRIVER], light, 0.93, [0.92, 1.06, 1.32]);
    group.add(await atWheel.lod(0)); group.add(await aboard.lod(n % 3));
  });
  for (const z of [FRONT, REAR]) for (const x of [-1, 1]) {
    const pivot = new THREE.Group(), w = pair(z > 0 ? 'wheel' : 'wheel_rear', trim, 26);
    if (x > 0) w.rotation.y = Math.PI;
    const spin = new THREE.Group(); spin.add(w);
    pivot.position.set(x * (W - 0.175), R, z); pivot.add(spin); group.add(pivot); wheels.push(pivot);
  }
  if (old) fitPoles(group);
  return { group, wheels, brake };
}
