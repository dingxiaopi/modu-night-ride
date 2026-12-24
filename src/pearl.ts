// The Oriental Pearl Tower, its plaza, and the lettering and globes on the buildings around it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowMaterial, GROUND_LAYER, time } from './city';
import type { CityMap, P2 } from './nav';

export const PEARL: P2 = [-165.5, -431.5];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SHAFTS: P2[] = [[-171, -439], [-156.5, -433.5], [-169, -423.5]];
/** Where the raking legs land. */
export const FEET: P2[] = SHAFTS.map(([x, z]) => { const d = V(x - PEARL[0], 0, z - PEARL[1]).normalize(); return [PEARL[0] + d.x * 52, PEARL[1] + d.z * 52]; });

/** Glowing Chinese lettering on a transparent ground, optionally on a dark frame. */
function lettering(text: string, height: number, color: string, vertical = false) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, n = [...text].length, S = 200;
  c.width = vertical ? S : S * n; c.height = vertical ? S * n : S;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${S * 0.8}px "PingFang SC", "Heiti SC", "Microsoft YaHei", sans-serif`;
  [...text].forEach((q, i) => {
    const x = vertical ? S / 2 : S * (i + 0.5), y = vertical ? S * (i + 0.5) : S / 2;
    g.shadowColor = color; g.shadowBlur = 20; g.fillStyle = color; g.fillText(q, x, y); g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `600 ${S * 0.8}px "PingFang SC", "Heiti SC", "Microsoft YaHei", sans-serif`; g.fillText(q, x, y); g.font = `800 ${S * 0.8}px "PingFang SC", "Heiti SC", "Microsoft YaHei", sans-serif`;
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(vertical ? height : height * n, vertical ? height * n : height),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
}

const NOISE = `float ph(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }`;

export function buildPearl(scene: THREE.Object3D) {
  const [px, pz] = PEARL, group = new THREE.Group();

  // spheres: faceted aluminium and glass, a node light at every joint, observation decks round the middle
  const ball = (R: number) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x7c2142, roughness: 0.28, metalness: 0.55 });
    m.customProgramCacheKey = () => 'pearl-ball';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.time = time; sh.uniforms.R = { value: R };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float time, R; varying vec3 vO; float gDeck; ${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 o = normalize(vO); float lat = asin(clamp(o.y, -1., 1.)), lon = atan(o.z, o.x), big = step(15., R);
          float rows = floor(R * 1.5708 / 2.1) , y = lat / 1.5708 * rows, row = floor(y);
          float cols = max(6., floor(6.2832 * R * cos((row + .5) / rows * 1.5708) / 2.4)), x = lon / 6.2832 * cols + .5 * mod(row, 2.);
          vec2 f = vec2(fract(x), fract(y)), fw = vec2(cols / 6.2832 / max(cos(lat), .05) / R, rows / 1.5708 / R) * fwidth(length(vViewPosition)) + vec2(length(fwidth(vO.xz)) * cols / (6.2832 * R * max(cos(lat), .05)), fwidth(y));
          float px = max(fw.x, fw.y), near = 1. - smoothstep(.25, .9, px);
          // triangular bracing: alternate panels split along opposite diagonals
          float dia = abs(f.y - (mod(floor(x), 2.) < .5 ? f.x : 1. - f.x)) * .7;
          float seam = min(min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)), dia), ln = 1. - smoothstep(.02, .035 + px, seam);
          vec2 nd = abs(f - .5) - .5; float node = exp(-dot(nd, nd) * 130.);
          float pane = ph(vec2(floor(x), row)), hy = o.y * R;
          gDeck = big * step(abs(hy), 5.2);
          diffuseColor.rgb = mix(diffuseColor.rgb * (.55 + .6 * pane), vec3(.32, .3, .34), ln * near * .8);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 c = mix(vec3(1., .10, .36), vec3(.62, .16, 1.), .5 + .5 * sin(time * .5 + o.y * 3. + lon));
          float tw = .75 + .25 * sin(time * 2. + pane * 40.);
          // floodlit from below, bright at the limb where the glass turns edge-on
          float limb = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5), vol = .5 + .55 * smoothstep(.5, -1., o.y) + .9 * limb;
          totalEmissiveRadiance += c * vol * (.12 + .10 * pane + mix(.42, 2.1 * node * tw + .16 * ln, near));
          if (gDeck > .5) { // three glazed floors with people-height mullions and slab edges
            float fy = fract((hy + 5.2) / 3.47), wx = lon / 6.2832 * floor(6.2832 * R / 1.7), w = fwidth(hy) / 3.47, gl = smoothstep(.16, .16 + w, fy) * (1. - smoothstep(.86, .86 + w, fy)), mx = fwidth(wx);
            float mull = mix(smoothstep(.04, .04 + mx, abs(fract(wx) - .5) * -1. + .5), .92, smoothstep(.3, 1., mx)), rm = ph(vec2(floor(wx / 4.), floor((hy + 5.2) / 3.47)));
            vec3 lampc = mix(vec3(1., .72, .42), vec3(1., .88, .72), rm) * (.22 + .5 * rm) * (.6 + .5 * fy);
            totalEmissiveRadiance = mix(vec3(1., .3, .62) * .85, lampc * mull, gl); diffuseColor.rgb = mix(vec3(.5), vec3(.03), gl);
          }`);
    };
    return m;
  };
  const steel = new THREE.MeshStandardMaterial({ color: 0xa9a9b6, roughness: 0.35, metalness: 0.6, emissive: 0x5a2a70, emissiveIntensity: 0.5 });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.55, 1.25) });
  const steels: THREE.BufferGeometry[] = [], lights: THREE.BufferGeometry[] = [];
  const hoop = (out: THREE.BufferGeometry[], r: number, tube: number, y: number, x = px, z = pz) => out.push(new THREE.TorusGeometry(r, tube, 8, 72).rotateX(Math.PI / 2).translate(x, y, z));
  const drum = (r0: number, r1: number, h: number, y: number, x = px, z = pz) => steels.push(new THREE.CylinderGeometry(r1, r0, h, 40).translate(x, y + h / 2, z));
  const sphere = (y: number, R: number) => {
    const o = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), ball(R));
    o.position.set(px, y, pz);
    group.add(o);
    if (R < 15) return;
    for (const dy of [-5.4, 5.4]) { const r = Math.sqrt(R * R - dy * dy); hoop(steels, r + 0.5, 0.55, y + dy); hoop(lights, r + 1.05, 0.14, y + dy); }
    for (const dy of [-0.5, 0.5]) hoop(steels, R * Math.cos(Math.asin((dy * 3.47) / R)) + 0.15, 0.12, y + dy * 3.47);
  };
  sphere(96.4, 25); sphere(275, 22);
  for (const y of [122.5, 145, 167.4, 189.8, 212.2, 234.7]) sphere(y, 6);
  sphere(347.7, 7);
  hoop(steels, 7.4, 0.3, 347.7);

  // shafts: ribbed concrete washed with colour, ring lights and vertical light lines
  const shaft = new THREE.MeshStandardMaterial({ color: 0xa3a3b0, roughness: 0.55 });
  shaft.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = vec4((modelMatrix * vec4(position, 1.)).xyz, uv.x);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float time; varying vec4 vQ; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ry = fract(vQ.y / 3.6), rw = fwidth(vQ.y / 3.6), jt = mix(1. - smoothstep(.0, .02 + rw, min(ry, 1. - ry)), .03, smoothstep(.2, .8, rw));
        float vx = fract(vQ.w * 12.), vw = max(fwidth(vQ.w * 12.), .0001); vw = min(vw, 1.);
        diffuseColor.rgb *= (1. - .5 * jt) * (.82 + .3 * pn(vec2(vQ.w * 40., vQ.y * .4)));`)
      .replace('#include <emissivemap_fragment>', `float py = vQ.y, wv = .5 + .5 * sin(py * .022 - time * .6), pw = fwidth(py);
        vec3 pc = mix(vec3(.85, .1, .5), vec3(.2, .2, 1.), wv);
        float ring = mix(1. - smoothstep(.16, .3 + pw, abs(mod(py, 11.) - 5.5)), .06, smoothstep(.5, 2.2, pw)), wash = .32 + .9 * exp(-mod(py + 5.5, 11.) / 4.2);
        float line = mix(1. - smoothstep(.035, .05 + vw, abs(vx - .5)), .09, smoothstep(.25, .8, vw)) * step(.35, fract(py / 5.5 - time * .25));
        totalEmissiveRadiance = pc * diffuseColor.rgb * wash * .95 + mix(pc, vec3(1., .8, 1.), .35) * (ring * 1.1 + line * .8);`);
  };
  const cyl = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 40, 1), shaft);
    o.position.copy(a).lerp(b, 0.5);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    group.add(o);
  };
  SHAFTS.forEach(([x, z], i) => {
    cyl(V(x, 0, z), V(x, 275, z), 4.5, 4.5);
    const [fx, fz] = FEET[i], ux = (fx - px) / 52, uz = (fz - pz) / 52;
    cyl(V(fx, 1.5, fz), V(px + ux * 12, 82, pz + uz * 12), 3.7, 3.3);
    // footing: stepped plinth with a lit reveal
    drum(9.6, 9.6, 0.35, 0, fx, fz); drum(8.4, 8.4, 0.35, 0.35, fx, fz); drum(6.6, 5.2, 2.1, 0.7, fx, fz); hoop(lights, 6.9, 0.1, 0.78, fx, fz); hoop(lights, 5.25, 0.08, 2.82, fx, fz);
    for (let y = 18; y < 262; y += 22.3) if (Math.abs(y - 96) > 26) { drum(4.95, 4.95, 1.1, y, x, z); hoop(lights, 5, 0.08, y + 0.2, x, z); }
  });
  // ties between the shafts beside every small sphere
  for (const y of [111, 133.8, 156.2, 178.6, 201, 223.5, 246]) for (let i = 0; i < 3; i++) {
    const a = SHAFTS[i], b = SHAFTS[(i + 1) % 3], A = V(a[0], y, a[1]), B = V(b[0], y, b[1]);
    steels.push(new THREE.CylinderGeometry(0.7, 0.7, A.distanceTo(B), 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize())).translate((A.x + B.x) / 2, y, (A.z + B.z) / 2));
  }
  cyl(V(px, 292, pz), V(px, 345, pz), 4.5, 3.5);
  cyl(V(px, 352, pz), V(px, 406, pz), 2.5, 1.8);
  cyl(V(px, 406, pz), V(px, 468, pz), 1.4, 0.4);
  for (const [y, r] of [[296, 6.4], [299, 5.6], [338, 4.8], [356, 3.6], [380, 2.8], [406, 2.7], [428, 1.7]]) { drum(r, r, 0.8, y); hoop(lights, r + 0.05, 0.1, y + 0.4); }
  // soffits under both big spheres: ribbed, with rings of downlights
  drum(16, 21, 4, 68); drum(13, 18.5, 3, 250.5);
  for (const [r, y, out, h] of [[16, 68, 5, 4], [13, 250.5, 5.5, 3]]) {
    for (const k of [0.33, 0.66, 0.98]) hoop(lights, r + out * k + 0.06, 0.08, y + h * k);
    for (const k of [0.97, 0.7, 0.42]) hoop(lights, r * k, 0.09, y - 0.06);
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      steels.push(new THREE.BoxGeometry(r * 0.95, 0.22, 0.16).translate(r * 0.5, 0, 0).rotateY(a).translate(px, y - 0.1, pz));
      lights.push(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 8).translate(r * 0.84, 0, 0).rotateY(a + Math.PI / 32).translate(px, y - 0.04, pz));
    }
  }

  // entrance hall: two drums under wide lit canopies
  for (const [r, y] of [[33, 7.6], [23.5, 12.4]]) { drum(r - 0.6, r, 0.7, y); drum(r, r, 0.5, y + 0.7); hoop(lights, r + 0.05, 0.13, y + 0.75); hoop(lights, r - 2.2, 0.07, y - 0.06); }
  drum(9, 9, 1, 13.6);
  group.add(new THREE.Mesh(mergeGeometries(steels), steel), new THREE.Mesh(mergeGeometries(lights), lit));

  // coloured spill on the plaza
  for (const [x, z, r, c] of [[px, pz, 74, 0xff4090], ...FEET.map((f) => [f[0], f[1], 20, 0x9a50ff])] as number[][]) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), glowMaterial(c, 0.2));
    o.position.set(x, 0, z); o.renderOrder = -13; o.layers.set(GROUND_LAYER); group.add(o);
  }
  // name in front of the hall, facing the ring footbridge
  const sign = lettering('东方明珠', 3.4, '#ff4a90'), face = Math.atan2(0.21, 0.98), at = V(px + Math.sin(face) * 39, 0, pz + Math.cos(face) * 39);
  sign.position.copy(at).setY(3.1); sign.rotation.y = face; group.add(sign);
  const base = new THREE.Mesh(new THREE.BoxGeometry(15, 1.1, 1.3), new THREE.MeshStandardMaterial({ color: 0x3a3436, roughness: 0.3, metalness: 0.2 }));
  base.position.copy(at).setY(0.55); base.rotation.y = face; group.add(base);
  scene.add(group);
}

/** A small hand-drawn world map (degrees east, north), white land on black. */
const LANDS = [
  [-168, 66, -156, 71, -125, 70, -95, 73, -82, 68, -94, 59, -80, 52, -78, 62, -64, 60, -56, 52, -66, 45, -75, 38, -81, 31, -80, 25, -84, 30, -97, 27, -97, 20, -88, 21, -84, 10, -78, 8, -86, 13, -105, 20, -112, 29, -124, 40, -124, 48, -135, 58, -152, 59, -165, 55],
  [-78, 8, -62, 10, -50, 0, -35, -7, -39, -17, -48, -27, -58, -36, -66, -46, -69, -54, -74, -50, -72, -30, -70, -18, -81, -5],
  [-46, 60, -22, 70, -20, 80, -45, 83, -68, 78, -54, 68],
  [-9, 37, -9, 43, -1, 44, 2, 51, 8, 54, 10, 59, 5, 61, 14, 68, 26, 71, 42, 67, 60, 69, 75, 73, 105, 77, 140, 73, 178, 68, 178, 63, 162, 58, 156, 51, 160, 60, 142, 59, 135, 54, 141, 50, 131, 43, 128, 39, 129, 35, 126, 35, 125, 39, 118, 39, 122, 37, 119, 35, 122, 31, 117, 23, 108, 21, 109, 12, 105, 9, 100, 13, 103, 2, 98, 9, 97, 17, 90, 22, 80, 15, 78, 8, 73, 18, 67, 25, 57, 26, 50, 30, 56, 25, 59, 22, 45, 13, 35, 28, 36, 36, 27, 37, 23, 40, 22, 37, 13, 45, 18, 40, 15, 38, 8, 44, 0, 39],
  [-6, 35, 10, 37, 20, 32, 33, 31, 43, 12, 51, 12, 40, -3, 40, -16, 33, -26, 26, -34, 18, -34, 12, -17, 9, 4, -8, 5, -17, 14, -16, 24],
  [114, -22, 130, -12, 136, -12, 137, -17, 142, -11, 153, -26, 150, -37, 140, -38, 131, -32, 116, -35],
  [130, 31, 136, 34, 141, 36, 142, 43, 145, 44, 140, 42, 139, 38, 132, 35], [95, 5, 105, -5, 114, -8, 106, -6, 104, -1], [109, 1, 117, 7, 118, 0, 114, -4], [131, -1, 141, -3, 150, -10, 138, -8], [-5, 50, 1, 51, -2, 57, -6, 58], [44, -25, 50, -15, 47, -25], [167, -46, 178, -38, 174, -41], [120, 18, 122, 18, 126, 7, 122, 11],
];
let world: THREE.Texture | null = null;
function worldMap() {
  if (world) return world;
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 512;
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512); g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 5;
  for (const l of LANDS) { g.beginPath(); for (let i = 0; i < l.length; i += 2) g.lineTo(((l[i] + 180) / 360) * 1024, ((90 - l[i + 1]) / 180) * 512); g.closePath(); g.fill(); g.stroke(); }
  g.fillRect(0, 490, 1024, 22); // Antarctica
  world = new THREE.CanvasTexture(c); world.wrapS = THREE.RepeatWrapping; world.anisotropy = 4;
  return world;
}

/** Convention-centre globes: a lit graticule with continents picked out in gold. */
export function globe(scene: THREE.Object3D, x: number, z: number, r: number) {
  const m = new THREE.MeshStandardMaterial({ color: 0x10182c, roughness: 0.12, metalness: 0.5 });
  m.customProgramCacheKey = () => 'globe';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = time; sh.uniforms.tWorld = { value: worldMap() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tWorld; uniform float time; varying vec3 vO; ${NOISE}`)
      .replace('#include <emissivemap_fragment>', `vec3 o = normalize(vO); float lat = asin(clamp(o.y, -1., 1.)), lon = atan(o.z, o.x);
        vec2 g = vec2(lon / 6.2832 * 48., lat / 3.1416 * 24.), f = abs(fract(g) - .5), w = vec2(min(length(fwidth(o)) * 7.6 / max(cos(lat), .08), 1.), fwidth(g.y)); vec2 id = floor(g);
        float ln = max(smoothstep(.47 - w.x, .48, f.x), smoothstep(.47 - w.y, .48, f.y)) * (1. - smoothstep(.3, 1., max(w.x, w.y)));
        // China faces the river
        vec2 mapAt = vec2(.5 + 105. / 360. - (o.x < 0. ? atan(-o.z, -o.x) : lon - 3.14159 * sign(o.z + 1e-6)) / 6.28318, .5 + lat / 3.14159); float land = smoothstep(.4, .6, texture2D(tWorld, mapAt, -1.).r);
        float cell = .82 + .3 * ph(id);
        vec3 c = mix(vec3(.03, .12, .42), vec3(1., .62, .2), land) * cell * mix(.5, .95, land);
        totalEmissiveRadiance += c * (1. - ln * .8) + vec3(.4, .7, 1.) * ln * .32 + vec3(.5, .8, 1.) * (1. - smoothstep(.0, .025, abs(lat))) * 1.2;`);
  };
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), m);
  o.position.set(x, r * 0.92, z);
  scene.add(o);
}

/** Lit names on the parapets of the landmarks around the tower. */
export function rooftopNames(map: CityMap, scene: THREE.Object3D) {
  const NAMES: [number, string, string, number, P2[]][] = [ // id, text, colour, letter height, directions it should face
    [40779113, '正大广场', '#ff3424', 6, [[-0.9, 0.4], [0.5, -0.85], [0.9, 0.1]]], [404676268, '上海海洋水族馆', '#38b8ff', 3.4, [[-0.6, 0.78], [0.8, 0.6]]],
    [40778072, '国际会议中心', '#ffcf80', 4.6, [[-0.7, -0.7], [0.5, 0.86]]], [40778736, '港务大厦', '#ffffff', 3, [[0.2, 1], [-0.6, -0.7]]],
    [965004738, '中国金融信息中心', '#ff5a40', 2.7, [[0.7, 0.7], [0.6, -0.78]]], [165985305, '富士康大厦', '#ffffff', 4.6, [[-0.7, 0.7], [-0.6, -0.78]]],
    [165166879, '浦东海关', '#ffd890', 3, [[0.7, -0.7], [-0.9, 0.3]]], [164957811, '中银大厦', '#ff4438', 2.6, [[-0.9, 0.3], [0, 1]]]];
  const frame = new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 0.6 });
  for (const [id, text, color, size, dirs] of NAMES) {
    const b = map.buildings.find((q) => q.id === id);
    if (!b) continue;
    const ring = b.p, sgn = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
    for (const d of dirs) {
      let best = 0, e: { x: number; z: number; o: P2 } | null = null;
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, o: P2 = [(sgn * (q[1] - p[1])) / l, (-sgn * (q[0] - p[0])) / l], k = (o[0] * d[0] + o[1] * d[1]) * Math.min(l, size * text.length * 1.2);
        if (k > best) { best = k; e = { x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, o }; }
      });
      if (!e) continue;
      const { x, z, o } = e as { x: number; z: number; o: P2 }, s = lettering(text, size, color), w = size * [...text].length, y = b.h + 1.4 + size / 2, a = Math.atan2(o[0], o[1]);
      s.position.set(x - o[0] * 0.6, y, z - o[1] * 0.6); s.rotation.y = a; scene.add(s);
      const bars = [-0.32, 0.32].map((v) => new THREE.BoxGeometry(w, 0.12, 0.12).translate(0, v * size, 0));
      for (let k = 0; k <= 6; k++) bars.push(new THREE.BoxGeometry(0.1, size + 1.6, 0.1).translate((k / 6 - 0.5) * w * 0.96, -0.6, 0));
      const f = new THREE.Mesh(mergeGeometries(bars), frame); f.position.set(x - o[0] * 0.9, y, z - o[1] * 0.9); f.rotation.y = a; scene.add(f);
    }
  }
}
