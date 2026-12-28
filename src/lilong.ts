// He'an Li: a block of shikumen lane houses off Huqiu Road, standing where the map has real ones. Rows of stone gates face the
// back doors of the next row; the lanes between are hung with washing. Shapes come from scripts/bund/build-lilong.py; the name is invented.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time } from './city';
import { crowd, type Seat } from './figures';
import { GROUND_LAYER } from './layers';
import { fullCast } from './models';
import type { CityMap, P2, Walls, Way } from './nav';
import { aircons, weathered } from './stonework';
import { vehiclePart } from './vehicles';

export const LILONG = '和安里';
const BAY = 4.2, DEPTH = 16.4;
interface Row { id: number; x0: number; x1: number; z0: number; z1: number; west?: boolean; n: number }
/** Building ids in the map, and the plain rectangles that take their place. `west`: the gates look west, with shops along the street behind. */
const ROWS: Row[] = [
  { id: 446934763, x0: -1410.6, x1: -1375.4, z0: -673.4, z1: -657.2, n: 8 }, { id: 446934747, x0: -1404.4, x1: -1375, z0: -652.6, z1: -636.9, n: 7 },
  { id: 446934759, x0: -1398.4, x1: -1374.6, z0: -631.8, z1: -615.8, n: 6 }, { id: 446934737, x0: -1391.6, x1: -1373.6, z0: -610.9, z1: -596.6, n: 4 },
  { id: 1198023179, x0: -1370.4, x1: -1351.2, z0: -674, z1: -638.6, west: true, n: 9 }, { id: 1197246865, x0: -1369.5, x1: -1351.2, z0: -632.6, z1: -597, west: true, n: 9 },
];
export const inLilong = (x: number, z: number) => x > -1418 && x < -1358 && z > -678 && z < -596;
let lanes: Way[] = [];
export const lilongLanes = () => lanes;
/** Before the city is built: square up the footprints, take them out of the ordinary facades, name the lanes. */
export function claimLilong(map: CityMap) {
  for (const r of ROWS) { const b = map.buildings.find((q) => q.id === r.id); if (b) Object.assign(b, { s: 'lilong', h: 9, p: [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]] }); }
  lanes = map.roads.filter((r) => r.k === 'service' && r.w === 5 && r.p.every((p) => p[0] > -1420 && p[0] < -1340 && p[1] > -702 && p[1] < -596));
  for (const w of lanes) w.n = LILONG;
}

function materials() {
  const local = (m: THREE.Material, key: string, body: string, pars = '') => { m.customProgramCacheKey = () => key; m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vM; varying float vH;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvS = position; vM = normal; vH = 0.;
      #ifdef USE_INSTANCING\n vH = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 4375.8);\n #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vS, vM; varying float vH; float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1., 0.)), f.x), mix(hs(i + vec2(0., 1.)), hs(i + 1.), f.x), f.y); } float relief = 0.; ${pars}`).replace('#include <color_fragment>', `#include <color_fragment>\n${body}`)
      // `relief` is a height in metres that the finish leaves behind; it tilts the light a little
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n#ifdef STANDARD\n{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, normal), b = cross(normal, dx); float d = dot(dx, a); vec3 g = sign(d) * (dFdx(relief) * a + dFdy(relief) * b); normal = normalize(abs(d) * normal - g + normal * 1e-9); }\n#endif`); }; return m; };
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
  const age = 'float damp = ns(vec2(vS.x + vS.z + vH * 40., vS.y * .35) * 1.6); diffuseColor.rgb *= mix(.55, 1.08, smoothstep(0., 1.3, vS.y + damp * .8)) * (.78 + .34 * damp);';
  return {
    // Flemish-looking courses, pale pointing, no two bricks alike; damp creeping up from the ground
    brick: local(std({ roughness: 0.9 }), 'll-brick', `{ vec3 n = abs(vM); vec2 q = vec2(n.x > n.z ? vS.z : vS.x, vS.y), c = vec2(.25, .072), id = vec2(0., floor(q.y / c.y)); q.x += .125 * mod(id.y, 2.); id.x = floor(q.x / c.x); vec2 f = fract(q / c) * c, w = fwidth(q) + 1e-4, e = min(f, c - f);
      float fade = 1. - smoothstep(.02, .07, max(w.x, w.y)), m = max(clamp(.5 - (e.x - .006) / w.x, 0., 1.), clamp(.5 - (e.y - .006) / w.y, 0., 1.)); float r = hs(id + floor(vH * 90.));
      vec2 at = id * c + f; float rough = ns(at * vec2(38., 60.)) * .6 + ns(at * 140.) * .4, wall = ns(q * .55 + vH * 31.), chip = smoothstep(.7, .85, ns(at * vec2(16., 30.) + r * 9.)) * fade;
      bool grey = diffuseColor.r < diffuseColor.b * 2.2; if (grey) diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.33)) * vec3(.74, .9, 1.1), .85); /* blue-grey stock brick */
      diffuseColor.rgb *= mix(1., (.5 + .72 * r) * (.8 + .38 * rough), fade); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (grey ? vec3(1.25, .92, .78) : vec3(1.2, .8, .66)), step(.86, r) * .5 * fade); diffuseColor.rgb *= 1. - .35 * chip;
      float lip = clamp((f.y - c.y + .02) / .014, 0., 1.) * fade; /* shade under each course */
      vec3 lime = mix(vec3(.2, .19, .17), vec3(.36, .34, .3), wall) * (.7 + .5 * ns(q * 23.)); diffuseColor.rgb = mix(diffuseColor.rgb, lime, m * .62 * fade); diffuseColor.rgb *= 1. - .22 * lip * (1. - m);
      relief = (-.004 * m - .0025 * chip + .0012 * rough) * fade;
      diffuseColor.rgb *= .74 + .5 * wall; float salt = smoothstep(.6, .82, ns(q * vec2(1.1, 1.9) + vH * 13.)) * smoothstep(2.6, .5, q.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .33, .3), salt * .32 * (.5 + rough)); /* salts bloom where the damp dries out */
      float drip = smoothstep(.55, .85, ns(vec2(q.x * 3.1 + vH * 50., q.y * .22))); diffuseColor.rgb *= 1. - .34 * drip * smoothstep(.8, 3., q.y); ${age}
      float seep = ns(vec2(q.x * 5. + 90. * vH, q.y * .65)) * .45 + .55 * damp;
      float moss = smoothstep(.4, .78, seep - max(0.,q.y-.25) * .42);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.34,.48,.25), moss) * (.86 + .23 * vH);
      diffuseColor.rgb *= 1. - .3 * smoothstep(.62,.92,seep) * fade; }`),
    tile: local(std({ roughness: 0.75 }), 'll-tile', `{ float s = length(vec2(vS.z, vS.y)), u = vS.x / .2, wu = fwidth(u), rib = mix(.5 + .5 * cos(u * 6.2832), .5, smoothstep(.3, 1., wu)), v = s / .15, wv = fwidth(v), lap = mix(smoothstep(0., .25, fract(v)), .85, smoothstep(.3, 1., wv));
      diffuseColor.rgb *= (.45 + 1.05 * rib) * (.55 + .5 * lap) * (.75 + .5 * hs(floor(vec2(u, v)))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .07, .035), smoothstep(.62, .85, ns(vS.xz * .9 + vH * 20.)) * .6); }`),
    // render, paint and iron: rain streaks below ledges, hairline cracks, knocked corners low down. Only pale render takes the full treatment.
    solid: local(std({ roughness: 0.7 }), 'll-solid', `{ ${age} vec3 n = abs(vM); vec2 q = vec2(n.x > n.z ? vS.z : vS.x, vS.y); vec3 c0 = diffuseColor.rgb; float hi = max(c0.r, max(c0.g, c0.b)), pale = smoothstep(.1, .24, dot(c0, vec3(.33))) * smoothstep(.86, .76, (hi - min(c0.r, c0.b)) / hi), near = 1. - smoothstep(.01, .05, max(fwidth(q.x), fwidth(q.y)));
      float grain = ns(q * 55.) * .5 + ns(q * 130.) * .5, cloud = ns(q * 1.3 + vH * 17.) * .6 + ns(q * 4.1) * .4, run = smoothstep(.45, .85, ns(vec2(q.x * 9. + vH * 30., q.y * .5))) * step(n.y, .5);
      vec3 c = mix(c0, dot(c0, vec3(.33)) * vec3(1.0, .98, .92), .7) * (.62 + .5 * cloud) * (.9 + .2 * grain * near); c *= 1. - .38 * run; c *= mix(1., .62, smoothstep(.55, 0., vS.y));
      float crack = (1. - smoothstep(.0, .035, abs(ns(q * 2.3 + 5.) - .5))) * smoothstep(.55, .7, ns(q * .9 + vH * 9.)) * near, gone = smoothstep(.73, .77, ns(q * vec2(5., 6.) + vH * 21.)) * smoothstep(1.5, .3, vS.y) * step(n.y, .5);
      c *= 1. - .4 * crack; c = mix(c, vec3(.13, .115, .1) * (.7 + .6 * grain), gone * .8); diffuseColor.rgb = mix(c0 * (.88 + .24 * cloud), c, pale); relief = pale * (.0012 * grain * near - .003 * gone - .001 * crack); }`),
    pane: local(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'll-pane', `{ vec3 n = abs(vM); float u = n.x > n.z ? vS.z : vS.x; bool shop = vColor.g < .75; vec2 room = vec2(floor(vS.y / 3.) + (vM.z > 0. ? 7. : 0.) + (shop ? 0. : step(0., u) * step(vM.z, .5) * 3.), vH * 61.); float r = hs(room), lit = step(.42, r), y = fract(vS.y / 3.);
      vec3 tone = r > .93 ? vec3(.5, .72, 1.) : mix(vec3(1., .55, .22), vec3(1., .76, .46), hs(room + 4.)); float cloth = step(fract(u * .55 + r), .3 + .3 * hs(room + 2.)), fold = .8 + .2 * sin(u * 70.);
      vec3 c = mix(vec3(.012, .014, .018), tone * (.34 + .3 * hs(room + 8.)) * mix(1.15, .6, y), lit); c = mix(c, c * vec3(.9, .55, .42) * fold, cloth * lit);
      if (shop) { vec2 g = vec2(u / .17, vS.y / .36); float hq = hs(floor(g) + vH * 30.); vec3 good = hq < .3 ? vec3(.62, .5, .34) : hq < .5 ? vec3(.5, .14, .09) : hq < .66 ? vec3(.16, .26, .2) : hq < .82 ? vec3(.68, .62, .5) : vec3(.14, .2, .32); good *= .6 + .6 * hs(floor(g) + 9.) ; good *= .7 + .5 * smoothstep(.12, .4, fract(g.x)) * smoothstep(1., .6, fract(g.x)); /* tins, jars and packets */ float can = step(.12, fract(g.x)) * step(fract(g.y), .74), sh = smoothstep(.0, .06, abs(fract(g.y) - .88) - .04); c = mix(vec3(.16, .095, .05), good, can) * (.35 + .65 * sh) * smoothstep(3.4, 1.6, vS.y + .4 * abs(u)) * .95 * vec3(1., .8, .54); if (hs(vec2(vH, 3.)) > .86) c *= .06; }
      diffuseColor.rgb = c; }`),
  };
}
const flipped = (g: THREE.BufferGeometry) => { const o = g.clone().scale(-1, 1, 1), ix = o.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } return o; };
const rnd = (k: number) => { const v = Math.sin(k * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };

/** Washing, by model name: width it takes on the pole, and how often it turns up. */
const WASH = [['shirt', 0.62, 3], ['tee', 0.6, 3], ['trousers', 0.52, 3], ['dress', 0.46, 1.5], ['towel', 0.5, 2], ['sheet', 1.42, 0.8], ['small', 0.6, 1]] as const;
/** Dyed cloth, printed with stripes, checks or flowers, stirring in the draught. Pegs and hangers keep their own colours. */
function washing() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vS, vDye, vRaw; varying float vH;').replace('#include <color_vertex>', 'vRaw = color; vDye = vec3(1.);\n#ifdef USE_INSTANCING_COLOR\n vDye = instanceColor;\n#endif\n vColor.xyz = vec3(1.);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvS = position; vH = 0.;
        #ifdef USE_INSTANCING
        { vec2 at = instanceMatrix[3].xz; vH = fract(sin(dot(at, vec2(12.99, 78.23))) * 4375.8); float q = at.x * 1.3 + at.y * 1.7, h = max(0., -position.y), a = sin(time * 1.25 + q) * .5 + sin(time * 2.7 + q * 2.3) * .2 + .12;
          transformed.z += a * h * h * .2 + sin(position.x * 7. + time * 2.1 + q) * .02 * h; transformed.x += sin(time * .9 + q) * .03 * h * h; transformed.y += abs(a) * h * h * .04; }
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vDye, vRaw; varying float vH; float hq(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }').replace('#include <color_fragment>', `
      { vec3 raw = vRaw; float grey = max(raw.r, max(raw.g, raw.b)) - min(raw.r, min(raw.g, raw.b)); if (grey > .035 || raw.g < .45) diffuseColor.rgb = raw; else {
          vec3 dye = vDye, other = mix(vec3(.75, .73, .68), dye * .3, step(.42, dot(dye, vec3(.33)))); float px = max(fwidth(vS.x), fwidth(vS.y)), sharp = 1. - smoothstep(.006, .02, px), mode = fract(vH * 7.31);
          if (mode > .78) dye = mix(dye, other, mix(.4, step(.6, fract(vS.y / .045)), sharp)); else if (mode > .6) { vec2 g = fract(vS.xy / .07); dye = mix(dye, other, mix(.45, .45 * step(.62, g.x) + .45 * step(.62, g.y), sharp)); }
          else if (mode > .46) { vec2 c = floor(vS.xy / .085), f = fract(vS.xy / .085) - .5 - (vec2(hq(c), hq(c + 3.)) - .5) * .45; float r = length(f), a = atan(f.y, f.x), petal = step(r, .2 + .07 * cos(a * 5.)) * sharp; dye = mix(dye, mix(vec3(.6, .1, .14), vec3(.7, .45, .1), hq(c + 7.)), petal); dye = mix(dye, vec3(.75, .6, .2), step(r, .07) * sharp); }
          diffuseColor.rgb = dye * raw * (.9 + .1 * sin(vS.x * 900.) * sharp); } }`);
  };
  return m;
}

/** Enamel door numbers and hand-lettered red paper share one sheet. */
function gateDetails() {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = 1536; canvas.height = 1152;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const planes: THREE.BufferGeometry[] = [];
  let number = 0;
  function panel(matrix: THREE.Matrix4, x:number, y:number, z:number, w:number, h:number, u:number, v:number, du:number, dv:number, roll=0) {
    const g = new THREE.PlaneGeometry(w,h).rotateZ(roll).translate(x,y,z).applyMatrix4(matrix), uv=g.attributes.uv;
    for(let j=0;j<4;j++) uv.setXY(j,(u+uv.getX(j)*du)/canvas.width,1-(v+(1-uv.getY(j))*dv)/canvas.height);
    planes.push(g);
  }
  c.fillStyle='#ae2019'; c.fillRect(1152,0,384,1152);
  c.fillStyle='#ffdb79'; c.font='bold 83px "Kaiti SC",serif';
  ['春到人间添百福','喜临门第纳千祥'].forEach((line,i)=>[...line].forEach((ch,j)=>c.fillText(ch,1216+i*128,90+j*141)));
  c.save(); c.translate(1472,64); c.rotate(Math.PI/4); c.fillText('福',0,0); c.restore();
  return {
    at(m: THREE.Matrix4) {
      const u = number%6*192, v = Math.floor(number/6)*144;
      number++;
      c.fillStyle='#104586'; c.fillRect(u,v,192,144);
      c.strokeStyle='#f7efdc'; c.lineWidth=4; c.strokeRect(u+6,v+6,180,132); c.fillStyle='#fff9e8';
      c.font='bold 32px sans-serif'; c.fillText('和 安 里',u+96,v+32);
      c.font='bold 86px sans-serif'; c.fillText(String(number),u+96,v+90);
      panel(m,-1.65,2.15,8.24,.42,.30,u+1,v+1,190,142);
      if (number%3===0 || number===1) {
        for (const side of [-1,1]) panel(m,side*.94,1.75,8.34,.19,1.92,side===1?1154:1282,2,124,998);
      }
      if (number%4!==0) panel(m,.40,1.99,8.12,.33,.33,1410,2,124,124,Math.PI/4);
    },
    add(group: THREE.Group) {
      const map = new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=8;
      const obj = new THREE.Mesh(mergeGeometries(planes),new THREE.MeshBasicMaterial({map,color:0xeadbc9}));
      obj.name = '和安里门牌与春联'; obj.layers.set(GROUND_LAYER); group.add(obj);
    }
  };
}

export function buildLilong(scene: THREE.Scene, walls: Walls, lamps: P2[]) {
  const details = gateDetails();
  const mat = materials(), group = new THREE.Group(), FAR = 95; group.name = 'lilong'; scene.add(group);
  type Fin = 'brick' | 'tile' | 'solid' | 'pane';
  const get = (n: string) => { try { return vehiclePart(`lilong/${n}`); } catch { return null; } }, UP = new THREE.Vector3(0, 1, 0);
  /** One model part at many places, with its light version further off. */
  const lay = (name: string, at: THREE.Matrix4[], mirror = false) => {
    if (!at.length) return;
    for (const fin of ['brick', 'tile', 'solid', 'pane'] as Fin[]) {
      const g = get(`${name}_${fin}`); if (!g) continue;
      const far = get(`${name}_${fin}_far`), make = (q: THREE.BufferGeometry) => { const o = new THREE.InstancedMesh(mirror ? flipped(q) : q, mat[fin], at.length); at.forEach((m, i) => o.setMatrixAt(i, m.clone().premultiply(back))); o.computeBoundingSphere(); return o; };
      const mid = new THREE.Vector3(), t = new THREE.Vector3(); for (const m of at) mid.add(t.setFromMatrixPosition(m)); mid.divideScalar(at.length).setY(0); const back = new THREE.Matrix4().makeTranslation(-mid.x, 0, -mid.z);
      const lod = new THREE.LOD(); lod.position.copy(mid); lod.addLevel(make(g), 0); if (far) lod.addLevel(make(far), FAR, 0.05); group.add(lod);
    }
  };
  const cool: { m: THREE.Matrix4; c: THREE.Color }[] = [], signs: THREE.BufferGeometry[] = [], cloth: { kind: string; m: THREE.Matrix4; c: THREE.Color }[] = [], sticks: THREE.BufferGeometry[] = [], bamboo: THREE.BufferGeometry[] = [], lampAt: THREE.Matrix4[] = [], pots: THREE.Matrix4[] = [], stoves: THREE.Matrix4[] = [], bikes: THREE.Matrix4[] = [];
  const pick = (k: number, l: readonly number[]) => l[Math.floor(rnd(k) * l.length)], DYE = [0xe8e6e0, 0xdfe6ec, 0x8fb0cc, 0x24365a, 0xb0403c, 0xd8a0a8, 0x5a6a50, 0xe0c890, 0x30343a];
  /** A bamboo pole from `a` to `b` hung with a few clothes. */
  const pole = (a: THREE.Vector3, b: THREE.Vector3, k: number, full: number) => {
    const d = b.clone().sub(a), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()); bamboo.push(new THREE.CylinderGeometry(0.015, 0.021, l, 7).applyQuaternion(q).translate(...a.clone().lerp(b, 0.5).toArray()));
    const turn = Math.atan2(-d.z, d.x), total = WASH.reduce((t, w) => t + w[2], 0);
    for (let s = 0.35, i = 0; i < 12; i++) {
      let r = rnd(k * 7 + i) * total, n = 0; while ((r -= WASH[n][2]) > 0) n++;
      const [kind, w] = WASH[n]; if (s + w > l - 0.2) { if (w < 0.7) break; continue; }
      if (rnd(k * 3.3 + i) < full) { const p = a.clone().lerp(b, (s + w / 2) / l), m = new THREE.Matrix4().makeRotationY(turn + (rnd(k + i * 5) < 0.5 ? Math.PI : 0) + (kind === 'towel' || kind === 'sheet' ? 0 : (rnd(k * 2 + i) - 0.5) * 0.7)).setPosition(p.x, p.y - 0.012, p.z);
        cloth.push({ kind, m, c: new THREE.Color(pick(k * 5 + i, DYE)) }); }
      s += w + 0.08;
    }
  };
  ROWS.forEach((r, ri) => {
    const w = r.west ? r.z1 - r.z0 : r.x1 - r.x0, d = r.west ? r.x1 - r.x0 : r.z1 - r.z0, turn = r.west ? -Math.PI / 2 : 0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, sx = w / r.n / BAY, sz = d / DEPTH;
    const R = new THREE.Matrix4().makeRotationY(turn), bay = (i: number) => new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-w / 2 + (i + 0.5) * (w / r.n), 0, 0)).multiply(new THREE.Matrix4().makeScale(sx, 1, sz));
    const all = Array.from({ length: r.n }, (_, i) => bay(i)), to = (i: number, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(all[i]), out = (z: number) => new THREE.Vector3(0, 0, z).applyMatrix4(R);
    lay('core', all); lay('gate_a', all.filter((_, i) => (i + ri) % 3 !== 1)); lay('gate_b', all.filter((_, i) => (i + ri) % 3 === 1)); lay(r.west ? 'back_b' : 'back_a', all);
    const end = (s: number) => new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(R).multiply(new THREE.Matrix4().makeTranslation((s * w) / 2, 0, 0)).multiply(new THREE.Matrix4().makeScale(1, 1, sz));
    lay('end', [end(1)]); lay('end', [end(-1)], true);
    for (let i = 0; i < r.n; i++) {
      details.at(all[i]);
      const k = ri * 20 + i;
      if (!r.west) { const x = i % 2 ? 0.3 : -0.9, a = to(i, x, 5.75, -8.2), b = a.clone().add(out(-3.1)).setY(6.15); if (rnd(k) < 0.8 && ri) pole(a, b, k, 0.85); if (rnd(k + 0.3) < 0.55) stoves.push(new THREE.Matrix4().makeRotationY(turn + Math.PI).setPosition(...to(i, -0.25, 0, -8.55).toArray())); }
      if (!r.west && rnd(k + 1.7) < 0.7) cool.push({ m: new THREE.Matrix4().makeRotationY(turn + Math.PI).setPosition(...to(i, 0.05 + rnd(k) * 0.12, 3.18 + rnd(k + 2.2) * 0.12, -8.2).toArray()), c: weathered(k) });
      if (rnd(k + 0.6) < 0.75) pole(to(i, -2.0, 8.42, -6.4), to(i, 2.0, 8.42, -6.4), k + 0.5, 0.75);
      if (rnd(k + 0.8) < 0.5) pots.push(new THREE.Matrix4().makeRotationY(turn).setPosition(...to(i, -1.6, 0, 8.45).toArray()));
      if (rnd(k + 0.9) < 0.34) bikes.push(new THREE.Matrix4().makeRotationY(turn + Math.PI / 2 + 0.12).setPosition(...to(i, 1.75, 0, 8.72).toArray()));
      if (i % 3 === (ri % 3)) { const p = to(i, 2.1, 0, 8.24); lampAt.push(new THREE.Matrix4().makeRotationY(turn).setPosition(p)); const q = p.add(out(0.74)); lamps.push([q.x, q.z]); }
      if (r.west) signs.push(shopSign((ri * 5 + i) % SHOPS.length).rotateY(Math.PI).translate(0, 3.42, -8.2 - 0.13).applyMatrix4(all[i]));
    }
    // wires looped from house to house, under the eaves and along the back
    for (const [y, z, n] of [[6.6, 5.95, 2], [6.2, -8.34, 3]] as const) for (let c = 0; c < n; c++) { const pts: THREE.Vector3[] = []; for (let i = 0; i <= r.n; i++) for (const t of i < r.n ? [0, 0.5] : [0]) { const p = to(Math.min(i, r.n - 1), (i < r.n ? -2.1 : 2.1) + t * BAY, y - c * 0.09 - (t ? 0.12 + 0.2 * rnd(i * 3 + c + ri) : 0), z); pts.push(p); } sticks.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, 0.012, 4).toNonIndexed()); }
  });
  details.add(group);
  // the gateway on Huqiu Road
  { const x = -1352.8, z = -635.6; lay('arch', [new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0, z).multiply(new THREE.Matrix4().makeScale(1.155, 1, 1))]);
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 768; c.height = 160; g.fillStyle = '#3a3028'; g.fillRect(0, 0, 768, 160); g.strokeStyle = '#c8a860'; g.lineWidth = 5; g.strokeRect(9, 9, 750, 142); g.fillStyle = '#f0d898'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 112px "Kaiti SC", "STKaiti", KaiTi, serif'; g.letterSpacing = '40px'; g.fillText('和安里', 404, 80); g.letterSpacing = '0px'; g.font = '700 34px Georgia, serif'; g.fillText('19', 62, 80); g.fillText('28', 706, 80);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(mergeGeometries([1, -1].map((s) => new THREE.PlaneGeometry(3.1, 0.65).translate(0, 5.13, 1.87).rotateY((s * Math.PI) / 2).translate(x, 0, z))), new THREE.MeshBasicMaterial({ map: t, color: 0xc8c0b0 })); m.name = 'lane name'; group.add(m);
    for (const s of [-1, 1]) for (const e of [-1.6, 1.6]) walls.add([x + e, z + s * 2.25], [x + e, z + s * 3.1]); for (const s of [-1, 1]) walls.add([x - 1.6, z + s * 2.25], [x + 1.6, z + s * 2.25]); lamps.push([x, z]); }
  for (let i = 0; i < 3; i++) lampAt.push(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(-1403 + i * 12, 0, -673.6)); // along the back of the first row
  lay('lamp', lampAt); lay('pots', pots); lay('stove', stoves);
  { const g = vehiclePart('lilong/lampglow_solid'), o = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.95) }), lampAt.length); lampAt.forEach((m, i) => o.setMatrixAt(i, m)); o.computeBoundingSphere(); group.add(o); }
  { const g = vehiclePart('bike/near').clone(), c = g.attributes.color = g.attributes.color.clone(); for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.97) c.setXYZ(i, 0.012, 0.02, 0.016); const far = vehiclePart('bike/far'), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide }), make = (q: THREE.BufferGeometry) => { const o = new THREE.InstancedMesh(q, m, bikes.length); bikes.forEach((b, i) => o.setMatrixAt(i, b.clone().premultiply(new THREE.Matrix4().makeTranslation(1385, 0, 635)))); o.computeBoundingSphere(); return o; }; if (bikes.length) { const l = new THREE.LOD(); l.position.set(-1385, 0, -635); l.addLevel(make(g), 0); l.addLevel(make(far), 60); group.add(l); } }
  aircons(group, cool);
  const wash = washing();
  for (const [kind] of WASH) { // small groups, so that only what is near is drawn in full
    const groups = new Map<string, typeof cloth>(); for (const q of cloth) if (q.kind === kind) { const k = `${Math.floor(q.m.elements[12] / 22)},${Math.floor(q.m.elements[14] / 22)}`; groups.set(k, [...(groups.get(k) ?? []), q]); }
    for (const l of groups.values()) { const c = new THREE.Vector3(l[0].m.elements[12], 0, l[0].m.elements[14]), back = new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z), lod = new THREE.LOD(); lod.position.copy(c);
      const make = (n: string) => { const o = new THREE.InstancedMesh(vehiclePart(`washing/${n}`), wash, l.length); l.forEach((q, i) => { o.setMatrixAt(i, q.m.clone().premultiply(back)); o.setColorAt(i, q.c); }); o.computeBoundingSphere(); o.boundingSphere!.radius += 0.5; return o; };
      lod.addLevel(make(`${kind}_solid`), 0).addLevel(make(`${kind}_solid_far`), 32, 0.05).addLevel(new THREE.Object3D(), 190); group.add(lod); }
  }
  if (bamboo.length) { const o = new THREE.Mesh(mergeGeometries(bamboo), new THREE.MeshStandardMaterial({ color: 0xa88650, roughness: 0.55 })); o.name = 'bamboo'; o.layers.set(GROUND_LAYER); group.add(o); }
  { const o = new THREE.Mesh(mergeGeometries(sticks.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; })), new THREE.MeshStandardMaterial({ color: 0x2c2218, roughness: 0.8 })); o.name = 'poles and wires'; o.layers.set(GROUND_LAYER); group.add(o); }
  { const o = new THREE.Mesh(mergeGeometries(signs), new THREE.MeshBasicMaterial({ map: signSheet(), color: 0xc8bca8 })); o.name = 'lane shop signs'; group.add(o); }
  // neighbours over a game of chess in the open corner at the end of the second lane, and someone minding her doorstep
  const table = new THREE.Matrix4().makeRotationY(0.4).setPosition(-1408.2, 0, -652.6); lay('things', [table]); lamps.push([-1408.2, -652.6]);
  const at = (x: number, z: number, h: number, pose: Seat['pose'], y = 0): Seat => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(table); return { x: p.x + 1385, y, z: p.z + 635, h: h + 0.4, pose }; };
  fullCast.then(async () => {
    const c = crowd(['m08', 'm03', 'm05', 'f03', 'm01', 'f08'], [at(0, 0.66, Math.PI, { clip: 'm_sit', at: 0.4, R: [-0.1, 0.8, 0.5] }), at(0, -0.66, 0, { clip: 'm_sit', at: 1.6 }), at(0.9, 0.1, -Math.PI / 2, { clip: 'm_sit', at: 2.8 }), at(-1.0, 0.35, 1.9, { clip: 'm_sit', at: 3.5 }), at(0.75, 1.15, -2.5, { clip: '*_look', at: 2 }), at(-0.7, 1.35, 2.7, { clip: '*_idle', at: 1 })], (y, up) => (0.3 + 0.16 * Math.min(1, y)) * (0.7 + 0.5 * up), 0.68);
    const o = await c.lod(0); o.position.set(-1385, 0, -635); group.add(o);
  });
  const W: P2[] = [[-1408.7, -653.1], [-1407.7, -653.1], [-1407.7, -652.1], [-1408.7, -652.1]]; W.forEach((v, i) => walls.add(v, W[(i + 1) % 4], true));
}

const SHOPS = ['阿兴烟纸店', '荣记裁缝铺', '老虎灶 热水', '小毛理发', '弄口大饼油条', '德兴酱园', '公用电话', '绍兴酒家', '新书报亭'];
function shopSign(k: number) { const g = new THREE.PlaneGeometry(3.4, 0.56), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, 1 - (k + 1 - uv.getY(i)) / SHOPS.length); return g; }
function signSheet() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 168 * SHOPS.length; g.textAlign = 'center'; g.textBaseline = 'middle';
  SHOPS.forEach((t, i) => { const y = i * 168; g.fillStyle = ['#4a1410', '#1c2c24', '#e6d8b0', '#20304c', '#5a3416', '#141210', '#e9e3d2', '#6a1812', '#22343a'][i]; g.fillRect(0, y, 1024, 168); for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(0,0,0,${0.05 + 0.08 * rnd(k + i * 60)})`; g.fillRect(rnd(k * 1.3 + i) * 1024, y, 1 + rnd(k) * 5, 168); }
    const ink = ['#f0c860', '#e8dcb8', '#8a1c14', '#f4f0e4', '#ffd890', '#d8a840', '#1c4a8a', '#f4d8a0', '#f0e4c0'][i]; g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(12, y + 12, 1000, 144); g.fillStyle = ink; g.font = `900 102px ${i % 3 === 1 ? '"Songti SC", SimSun' : '"Kaiti SC", "STKaiti", KaiTi'}, serif`; g.letterSpacing = '22px'; g.fillText(t, 522, y + 88, 940); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
