// Car bodies: one smooth lofted shell per type. Glass, lamps, shut lines and wheel
// openings are drawn analytically in the fragment shader, so edges stay sharp up close.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CarShape {
  len: number; w: number; roof: number; belt: number; r: number;
  front: number; rear: number;             // axle positions (z)
  cowl: number; header: number;            // windscreen base and top (z)
  tail: number; deck: number;              // rear glass top and base (z)
  hood: number; boot: number;              // heights of bonnet front edge and boot lid
}
export const SHAPES: Record<'sedan' | 'taxi' | 'suv' | 'police' | 'mpv' | 'ev' | 'm3' | 'my', CarShape> = {
  sedan: { len: 4.75, w: 1.84, roof: 1.45, belt: 0.95, r: 0.335, front: 1.42, rear: -1.38, cowl: 0.98, header: 0.2, tail: -1.1, deck: -1.85, hood: 0.83, boot: 1.0 },
  taxi: { len: 4.6, w: 1.8, roof: 1.5, belt: 0.95, r: 0.32, front: 1.38, rear: -1.3, cowl: 1.05, header: 0.3, tail: -1.0, deck: -1.68, hood: 0.84, boot: 1.0 },
  suv: { len: 4.75, w: 1.92, roof: 1.7, belt: 1.08, r: 0.37, front: 1.42, rear: -1.36, cowl: 1.02, header: 0.32, tail: -1.85, deck: -2.18, hood: 0.98, boot: 1.12 },
  mpv: { len: 5.1, w: 1.9, roof: 1.8, belt: 1.06, r: 0.345, front: 1.62, rear: -1.5, cowl: 1.42, header: 0.62, tail: -2.12, deck: -2.42, hood: 0.98, boot: 1.1 },
  ev: { len: 4.35, w: 1.84, roof: 1.58, belt: 0.99, r: 0.345, front: 1.38, rear: -1.38, cowl: 1.18, header: 0.3, tail: -1.45, deck: -2.02, hood: 0.88, boot: 1.08 },
  // cab-forward, short bonnet, one unbroken arc from windscreen to tail
  m3: { len: 4.72, w: 1.85, roof: 1.44, belt: 0.93, r: 0.342, front: 1.48, rear: -1.4, cowl: 1.32, header: 0.22, tail: -1.12, deck: -2.02, hood: 0.77, boot: 0.99 },
  my: { len: 4.79, w: 1.92, roof: 1.62, belt: 1.02, r: 0.349, front: 1.49, rear: -1.41, cowl: 1.36, header: 0.24, tail: -1.42, deck: -2.2, hood: 0.85, boot: 1.12 },
  police: { len: 4.8, w: 1.85, roof: 1.47, belt: 0.95, r: 0.335, front: 1.43, rear: -1.4, cowl: 1.0, header: 0.22, tail: -1.05, deck: -1.8, hood: 0.83, boot: 1.0 },
};

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Height of the body silhouette on the centreline. */
function topLine(s: CarShape, z: number) {
  const L = s.len / 2, cowlY = s.belt + 0.03;
  const nose = mix(s.hood - 0.11, s.hood, smooth(L, L - 0.2, z));
  let y = z > s.cowl ? mix(cowlY, nose, Math.pow((z - s.cowl) / (L - s.cowl), 2.1)) : cowlY;
  if (z <= s.cowl) {
    const up = smooth(s.cowl + 0.25, s.header - 0.35, z) * 0.35 + 0.65 * Math.min(1, Math.max(0, (s.cowl - z) / (s.cowl - s.header)));
    const down = smooth(s.deck - 0.2, s.tail + 0.4, z) * 0.35 + 0.65 * Math.min(1, Math.max(0, (z - s.deck) / (s.tail - s.deck)));
    const crown = s.roof - 0.045 * ((z - (s.header + s.tail) / 2) / 1.1) ** 2;
    const base = z < s.deck ? mix(s.boot - 0.1, s.boot, smooth(-L, -L + 0.18, z)) : mix(s.boot, cowlY, smooth(s.deck, s.cowl, z));
    y = base + (crown - base) * Math.min(up, down);
  }
  return y;
}

function shell(s: CarShape, NZ = 150, NP = 40) {
  const L = s.len / 2, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NZ; i++) {
    const u = (i / NZ) * 2 - 1, z = L * (Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.7)));
    const end = Math.max(0, (Math.abs(z) - (L - 0.62)) / 0.62);           // plan-view rounding at the bumpers
    const half = (s.w / 2) * (1 - 0.24 * Math.pow(end, 2.6)) * (1 - 0.018 * (z / L) ** 2);
    const top = topLine(s, z), belt = Math.min(s.belt + 0.02 * (z < 0 ? -z / L : 0), top - 0.035);
    const floor = 0.2 + 0.14 * Math.pow(end, 2) + (z < 0 ? 0.05 * end : 0);
    const cabin = Math.max(0, top - belt - 0.08);
    // half profile from sill to roof centre
    const pts: [number, number][] = [
      [half * 0.9, floor], [half * 0.965, floor + 0.05], [half * 0.985, mix(floor, belt, 0.28)],
      [half, mix(floor, belt, 0.55)], [half * 0.992, mix(floor, belt, 0.76)], [half * 0.965, mix(floor, belt, 0.93)],
      [half * 0.925, belt + 0.01],
      [half * 0.925 - cabin * 0.17 - 0.02, belt + (top - belt) * 0.36], [half * 0.925 - cabin * 0.36 - 0.05, belt + (top - belt) * 0.72],
      [half * 0.86 - cabin * 0.5 - 0.09, belt + (top - belt) * 0.93], [half * 0.45, top - 0.008], [0, top],
    ];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
    const nose = z > 0 ? end : 0;
    for (let k = 0; k <= NP; k++) {
      const p = curve.getPoint(k / NP);
      // bumpers bulge forward at mid height
      const bulge = Math.pow(end, 3) * 0.1 * (1 - ((p.y - 0.5) / 0.45) ** 2);
      // roll the last few centimetres over, so bumpers end in a fillet and not a cut face
      const lip = Math.max(0, (Math.abs(z) - (L - 0.16)) / 0.16), turn = 1 - Math.sqrt(Math.max(0, 1 - lip * lip));
      p.x *= 1 - 0.16 * turn; p.y += (0.52 - p.y) * 0.34 * turn;
      pos.push(p.x, p.y, z + Math.sign(z) * (bulge - nose * 0.05 * (p.x / half) ** 2));
    }
  }
  const n = NP + 1;
  for (let i = 0; i < NZ; i++) for (let k = 0; k < NP; k++) { const a = i * n + k; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  // close both ends with a flat fan
  for (const [i, f] of [[0, 1], [NZ, 0]]) {
    const c = pos.length / 3, z = pos[i * n * 3 + 2], row = Array.from({ length: n }, (_, k) => i * n + k);
    pos.push(0, 0.5, z);
    const lead = row.map((q) => { pos.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]); return pos.length / 3 - 1; });
    for (let k = 0; k < NP; k++) idx.push(...(f ? [c, lead[k + 1], lead[k]] : [c, lead[k], lead[k + 1]]));
    pos.push(0, pos[row[0] * 3 + 1], z);
    idx.push(...(f ? [c, lead[0], pos.length / 3 - 1] : [c, pos.length / 3 - 1, lead[0]]));
  }
  const half = new THREE.BufferGeometry();
  half.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  half.setIndex(idx);
  half.computeVertexNormals();
  const N = half.attributes.normal, P = half.attributes.position;
  for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 1e-4) { // weld the centreline
    const v = new THREE.Vector3(0, N.getY(i), N.getZ(i)).normalize();
    N.setXYZ(i, v.x, v.y, v.z);
  }
  const other = half.clone().scale(-1, 1, 1), ix = other.index!.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  return mergeGeometries([half, other]);
}

let env: THREE.Texture | null = null;
export const setCarEnvironment = (t: THREE.Texture) => { env = t; paints.forEach((m) => { m.envMap = t; m.needsUpdate = true; }); };
const paints = new Map<string, THREE.MeshPhysicalMaterial>();

function paintMaterial(kind: keyof typeof SHAPES, color: number, parked = false) {
  const key = kind + color + parked, hit = paints.get(key);
  if (hit) return hit;
  const s = SHAPES[kind], f = (v: number) => v.toFixed(4), L = s.len / 2, tesla = kind === 'm3' || kind === 'my';
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, envMap: env, envMapIntensity: 0.55 });
  m.customProgramCacheKey = () => 'car-' + kind + parked;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vNo = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP; varying vec3 vNo;
        float aa(float d){ float w = max(fwidth(d), 1e-4); return clamp(.5 - d / w, 0., 1.); }
        float rbox(vec2 p, vec2 c, vec2 b, float r){ vec2 q = abs(p - c) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
        float edge(vec2 p, vec2 a, vec2 b){ vec2 d = normalize(b - a); return dot(p - a, vec2(-d.y, d.x)); }
        float seam(float d){ return aa(abs(d) - .006); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lampGlow = vec3(0.); float glassM = 0., trimM = 0.;
        {
          float side = abs(vP.x), z = vP.z, y = vP.y; vec2 zy = vec2(z, y); vec3 n = normalize(vNo);
          float dF = length(zy - vec2(${f(s.front)}, ${f(s.r)})), dR = length(zy - vec2(${f(s.rear)}, ${f(s.r)}));
          float wd = min(dF, dR) - ${f(s.r + 0.055)};
          if (wd < 0. && side > ${f(s.w * 0.3)} && y < ${f(s.belt)}) discard;
          bool flank = abs(n.x) > .42;
          float bY = ${f(s.belt + 0.035)}, rY = ${f(s.roof - 0.075)};
          // side windows: a trapezoid between the pillars, split at the B and C pillars
          float g = max(bY - y, y - rY);
          g = max(g, edge(zy, vec2(${f(s.cowl - 0.2)}, bY), vec2(${f(s.header - 0.1)}, rY)) * -1.);
          g = max(g, edge(zy, vec2(${f(s.tail + 0.12)}, rY), vec2(${f(s.deck + 0.3)}, bY)) * -1.);
          float bp = ${f((s.front + s.rear) / 2 - 0.12)}, cp = ${f(s.rear + 0.32)};
          float sideG = flank ? aa(max(g, max(.035 - abs(z - bp), .022 - abs(z - cp)))) : 0.;
          float frame = flank ? aa(g - .03) : 0.;
          // windscreen and rear glass
          float wx = ${f(s.w * 0.43)} - (y - bY) * .36;
          float ws = !flank && z > ${f(s.header - 0.02)} && z < ${f(s.cowl)} && n.y < ${tesla ? '.985' : '.93'} ? aa(max(side - wx, max(bY - .01 - y, y - ${f(s.roof - 0.035)}))) : 0.;
          float rw = !flank && z < ${f(s.tail + 0.05)} && z > ${f(s.deck - 0.02)} && n.y < .95 ? aa(max(side - wx + .04, max(bY + .05 - y, y - ${f(s.roof - 0.06)}))) : 0.;
          glassM = max(sideG, max(ws, rw));
          trimM = max(frame, aa(y - ${f(s.r > 0.35 ? 0.36 : 0.255)}));
          if (${s.r > 0.35 ? 'true' : 'false'}) trimM = max(trimM, aa(wd - .06) * step(.3, side) * step(y, ${f(s.belt - 0.12)}));
          // shut lines and handles
          float lines = 0.;
          if (flank && y > .3) {
            float dy = step(y, bY);
            lines = max(seam(z - bp), max(seam(z - ${f(s.cowl - 0.12)}), seam(z - cp + .1 * smoothstep(.45, .9, y) - .06) * step(0., dR - ${f(s.r + 0.08)}))) * dy;
            lines = max(lines, seam(y - .32) * step(${f(s.rear + 0.4)}, z) * step(z, ${f(s.front - 0.4)}));
            float h = min(rbox(zy, vec2(bp + .2, ${f(s.belt - 0.13)}), vec2(.1, .014), .012), rbox(zy, vec2(cp + .24, ${f(s.belt - 0.12)}), vec2(.1, .014), .012));
            ${tesla ? 'lines = max(lines, aa(abs(h) - .003) * .8); // flush handles' : 'trimM = max(trimM, aa(h)); lines = max(lines, aa(abs(h - .012) - .003) * .6);'}
          }
          if (n.y > .5 && z > ${f(s.cowl - 0.05)}) lines = max(lines, seam(side - ${f(s.w * 0.4)} + (z - ${f(s.cowl)}) * .05));
          if (n.y > .3 && z < ${f(s.deck + 0.1)}) lines = max(lines, seam(z - ${f(s.deck - 0.03)}));
          vec2 xy = vec2(side, y);
          if (z > ${f(L - 0.62)}) {
            lines = max(lines, seam(z - ${f(L - 0.3)} + side * .12) * step(.5, y));
            float hl = rbox(vec2(side + (y - ${f(s.hood - 0.1)}) * .5, y${tesla ? ' - (side - ' + f(s.w * 0.36) + ') * .1' : ''}), vec2(${f(s.w * 0.36)}, ${f(s.hood - 0.115)}), vec2(${tesla ? '.225, .036), .03' : '.21, .062), .04'});
            float grille = ${kind === 'ev' || tesla ? '1.' : `rbox(xy, vec2(0., ${f(s.hood - 0.2)}), vec2(${f(s.w * 0.215)}, ${kind === 'mpv' ? '.14' : '.095'}), .05)`}, low = rbox(xy, vec2(0., ${tesla ? '.41' : '.34'}), vec2(${f(s.w * (tesla ? 0.36 : 0.33))}, ${tesla ? '.05' : '.06'}), .04);
            float gm = aa(min(grille, low));
            trimM = max(trimM, gm);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5), aa(abs(grille) - .008));
            lines = max(lines, gm * step(.5, fract(y * 38.)) * .8);
            float hm = aa(hl);
            trimM = max(trimM, hm);
            float lens = min(length(vec2((side - ${f(s.w * 0.33)}), y - ${f(s.hood - 0.11)})), length(vec2(side - ${f(s.w * 0.42)}, y - ${f(s.hood - 0.115)})));
            float drl = aa(abs(rbox(vec2(side, y), vec2(${f(s.w * 0.37)}, ${f(s.hood - 0.155)}), vec2(.17, .001), .0)) - .009);
            ${kind === 'ev' || kind === 'my' ? `lampGlow += vec3(.85, .93, 1.) * aa(rbox(xy, vec2(0., ${f(s.hood - 0.075)}), vec2(${f(s.w * 0.36)}, .009), .005)) * 1.6;` : ''}
            lampGlow += hm * (vec3(1., .96, .88) * (smoothstep(.05, .03, lens) * 3.2 + .12) + vec3(.9, .95, 1.) * drl * 1.6);
          }
          if (z < ${f(-L + 0.55)}) {
            float t = rbox(${tesla ? `vec2(side, y - (side - ${f(s.w * 0.37)}) * .12)` : 'xy'}, vec2(${f(s.w * 0.37)}, ${f(s.boot - 0.17)}), vec2(${tesla ? '.21, .048' : '.2, .062'}), .035);
            float bar = ${kind === 'm3' ? '1.' : `rbox(xy, vec2(0., ${f(s.boot - 0.16)}), vec2(${f(s.w * 0.4)}, .012), .01)`};
            float tm = max(aa(t), aa(bar));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22, .0, .005), tm);
            lampGlow += vec3(1., .035, .015) * (aa(t) * .35 + aa(abs(t + .022) - .008) * 3. + aa(bar) * 1.2);
            trimM = max(trimM, aa(rbox(xy, vec2(0., .36), vec2(${f(s.w * 0.36)}, .075), .05)));
            float seamB = seam(y - ${f(s.boot - 0.36)}) * step(side, ${f(s.w * 0.36)});
            lines = max(lines, seamB);
          }
          ${kind === 'police' ? `float band = aa(max(abs(y - .66 - .04 * z) - .085, .0 - (side - .7))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01, .05, .32), band * float(flank));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01, .05, .32), aa(abs(y - .54 - .04 * z) - .012) * float(flank));` : ''}
          ${kind === 'taxi' ? `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75), aa(y - .47) * float(flank) * step(.26, y));` : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .013, .015), max(trimM, lines * .9));
          ${tesla ? `// one-piece glass roof with a single cross-brace
          { float gr = max(side - ${f(s.w * 0.33)}, max(z - ${f(s.header + 0.02)}, ${f(s.tail - 0.02)} - z)), br = abs(z - bp) - .035; float rg = n.y > .82 && y > ${f(s.belt + 0.3)} ? aa(gr) : 0.;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), rg); trimM = max(trimM, rg * aa(br)); glassM = max(glassM, rg * (1. - aa(br))); }` : ''}
          // bright window surround, then seats and heads faintly visible through the glass
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${tesla ? '.02' : '.55'}), flank && y > bY - .03 ? aa(abs(g - .035) - .009) : 0.);
          float seat = min(rbox(zy, vec2(bp + .02, bY + .02), vec2(.13, .2), .08), rbox(zy, vec2(bp - .02, bY + .27), vec2(.065, .075), .04));
          seat = min(seat, min(rbox(zy, vec2(cp + .12, bY), vec2(.15, .18), .08), rbox(zy, vec2(cp + .1, bY + .24), vec2(.065, .07), .04)));
          if (vP.x > 0.) seat = min(seat, min(length((zy - vec2(bp + .2, bY + .24)) * vec2(1.1, .9)) - .1, rbox(zy, vec2(bp + .17, bY - .02), vec2(.15, .15), .1)));
          float dash = !flank ? smoothstep(bY + .22, bY, y) : 0.;
          vec3 cabin = mix(vec3(.05, .056, .066), vec3(.004), max(flank ? aa(seat) : 0., dash));
          diffuseColor.rgb = mix(diffuseColor.rgb, cabin, glassM); lampGlow += cabin * glassM * .28;
          diffuseColor.rgb *= mix(.45, 1., smoothstep(.18, .5, y)); // grime and underbody occlusion
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .5, trimM), .05, glassM);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - max(trimM, glassM);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lampGlow' + (parked ? ' * .02;' : ';'));
  };
  paints.set(key, m);
  return m;
}

// ---- wheels, wells, plates and mirrors share one vertex-coloured mesh per type
const paint = (g: THREE.BufferGeometry, c: number, k = 1) => {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const col = new THREE.Color(c).multiplyScalar(k), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const partsMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5, envMapIntensity: 1.2 });
partsMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= step(.0022, vColor.r); // wheel wells and underbody stay black\n#include <opaque_fragment>'); };

export function wheelGeometry(r: number, w: number, aero = false) {
  const out: THREE.BufferGeometry[] = [], h = w / 2;
  // tyre section with rounded shoulders, revolved about the axle
  const tyre = [[r * 0.7, -h], [r * 0.9, -h * 1.04], [r * 0.985, -h * 0.82], [r, -h * 0.5], [r, h * 0.5], [r * 0.985, h * 0.82], [r * 0.9, h * 1.04], [r * 0.7, h]];
  out.push(paint(new THREE.LatheGeometry(tyre.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateZ(Math.PI / 2), 0x0b0b0c));
  const rim = [[r * 0.72, -h], [r * 0.72, h * 0.96], [r * 0.68, h * 0.98], [r * 0.64, h * 0.6], [r * 0.63, -h]];
  out.push(paint(new THREE.LatheGeometry(rim.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateZ(Math.PI / 2), 0x8d9299));
  out.push(paint(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.02, 28).rotateZ(Math.PI / 2), 0x3a3a3c)); // brake disc
  if (aero) { // turbine cover: broad raked blades over a dark dish
    out.push(paint(new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.012, 32).rotateZ(Math.PI / 2).translate(-h * 0.42, 0, 0), 0x101114));
    for (let i = 0; i < 10; i++) out.push(paint(new THREE.BoxGeometry(0.014, r * 0.44, r * 0.2).rotateX(0.32).translate(-h * 0.66, r * 0.42, 0).rotateX((i * Math.PI) / 5), i % 2 ? 0x555a61 : 0x7d838b));
    out.push(paint(new THREE.TorusGeometry(r * 0.655, 0.008, 6, 36).rotateY(Math.PI / 2).translate(-h * 0.7, 0, 0), 0xa8adb4));
  } else for (let i = 0; i < 10; i++) { // paired spokes
    const a = Math.floor(i / 2) * ((Math.PI * 2) / 5) + (i % 2 ? 0.17 : -0.17);
    out.push(paint(new THREE.BoxGeometry(0.03, r * 0.55, r * 0.085).translate(-h * 0.62, r * 0.4, 0).rotateX(a), 0xa8adb4));
  }
  out.push(paint(new THREE.CylinderGeometry(r * 0.13, r * 0.15, 0.05, 16).rotateZ(Math.PI / 2).translate(-h * 0.62, 0, 0), 0x6a6e74));
  return mergeGeometries(out); // outer face towards -x
}

const bodies = new Map<string, { shell: THREE.BufferGeometry; far: THREE.BufferGeometry; parts: THREE.BufferGeometry; wheel: THREE.BufferGeometry }>();
function geometry(kind: keyof typeof SHAPES) {
  const hit = bodies.get(kind);
  if (hit) return hit;
  const s = SHAPES[kind], L = s.len / 2, parts: THREE.BufferGeometry[] = [];
  for (const x of [-1, 1]) {
    for (const z of [s.front, s.rear]) // dark wheel wells
      parts.push(paint(new THREE.CylinderGeometry(s.r + 0.09, s.r + 0.09, 0.42, 28, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(x * (s.w / 2 - 0.27), s.r, z).scale(1, 1, 1), 0x050505),
        paint(new THREE.CircleGeometry(s.r + 0.09, 28, 0, Math.PI).rotateY((x * Math.PI) / 2).translate(x * (s.w / 2 - 0.46), s.r, z), 0x050505));
    parts.push(paint(new RoundedBoxGeometry(0.2, 0.13, 0.13, 4, 0.055).translate(x * (s.w / 2 + 0.08), s.belt + 0.1, s.cowl - 0.38), 0x0c0d10));
    parts.push(paint(new THREE.BoxGeometry(0.12, 0.025, 0.05).translate(x * (s.w / 2 - 0.02), s.belt + 0.05, s.cowl - 0.38), 0x0c0d10));
  }
  for (const z of [s.front, s.rear]) parts.push(paint(new THREE.BoxGeometry(s.w - 0.86, s.r * 2 - 0.16, s.r * 2 + 0.36).translate(0, s.r + 0.1, z), 0x030303)); // blocks the view through the arches
  const plate = kind === 'police' ? 0xdddddd : kind === 'ev' || kind === 'm3' || kind === 'my' ? 0x58c08a : 0x0a3aa8;
  parts.push(paint(new THREE.BoxGeometry(0.44, 0.13, 0.02).translate(0, 0.47, L + 0.09), plate), paint(new THREE.BoxGeometry(0.44, 0.13, 0.02).translate(0, s.boot - 0.36, -L - 0.095), plate));
  parts.push(paint(new THREE.BoxGeometry(s.w * 0.8, 0.02, s.len * 0.86).translate(0, 0.23, 0), 0x040404));
  if (kind === 'suv') for (const x of [-1, 1]) parts.push(paint(new THREE.CapsuleGeometry(0.018, 1.7, 4, 8).rotateX(Math.PI / 2).translate(x * 0.56, s.roof + 0.03, -0.75), 0x9a9ea5));
  const out = { shell: shell(s), far: shell(s, 54, 16), parts: mergeGeometries(parts), wheel: wheelGeometry(s.r, 0.23, kind === 'm3' || kind === 'my') };
  bodies.set(kind, out);
  return out;
}

/** Returns the car body plus its four spinning wheels (front pair first). */
export function buildCar(kind: keyof typeof SHAPES, color: number) {
  const s = SHAPES[kind], g = geometry(kind), group = new THREE.Group(), wheels: THREE.Object3D[] = [];
  partsMat.envMap = env;
  partsMat.side = THREE.DoubleSide;
  const body = new THREE.LOD(), skin = paintMaterial(kind, color);
  body.addLevel(new THREE.Mesh(g.shell, skin), 0).addLevel(new THREE.Mesh(g.far, skin), 26, 0.1);
  group.add(body, new THREE.Mesh(g.parts, partsMat));
  for (const z of [s.front, s.rear]) for (const x of [-1, 1]) {
    const pivot = new THREE.Group(), w = new THREE.Mesh(g.wheel, partsMat);
    if (x > 0) w.scale.x = -1;
    pivot.position.set(x * (s.w / 2 - 0.13), s.r, z);
    pivot.add(w);
    group.add(pivot);
    wheels.push(pivot);
  }
  if (kind === 'taxi') {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.16), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x30ff70, emissiveIntensity: 1.6 }));
    sign.position.set(0, s.roof + 0.07, -0.25);
    group.add(sign);
  }
  return { group, wheels };
}

/** A parked car as two geometries for instancing: painted shell (with a light version) and everything else. */
export function parkedCar(kind: keyof typeof SHAPES, color: number) {
  const s = SHAPES[kind], g = geometry(kind);
  partsMat.envMap = env; partsMat.side = THREE.DoubleSide;
  const wheels = [s.front, s.rear].flatMap((z) => [-1, 1].map((x) => g.wheel.clone().rotateY(x > 0 ? Math.PI : 0).translate(x * (s.w / 2 - 0.13), s.r, z)));
  return { shell: g.shell, far: g.far, skin: paintMaterial(kind, color, true), parts: mergeGeometries([g.parts, ...wheels]), partsMat, w: s.w, len: s.len };
}

// ---- number plates: one shared atlas, drawn as a separate mesh only while close enough to read
const PLATES = { blue: 24, green: 12, police: 4 }, COLS = 4, ROWS = 10;
let plateMat: THREE.Material | null = null;
function plateMaterial() {
  if (plateMat) return plateMat;
  const c = document.createElement('canvas'), g = c.getContext('2d')!, W = 256, H = 76, pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  c.width = W * COLS; c.height = H * ROWS;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < COLS * ROWS; i++) {
    const kind = i < PLATES.blue ? 'blue' : i < PLATES.blue + PLATES.green ? 'green' : 'police', serial = Array.from({ length: kind === 'police' ? 4 : 5 }, (_, k) => pick(k === 1 && kind !== 'police' ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '0123456789')).join('');
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, { blue: '#0b46b8', green: '#f2fbf5', police: '#f4f4f4' }[kind]); sky.addColorStop(1, { blue: '#0a3a9c', green: '#4cc488', police: '#e2e2e2' }[kind]);
    g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const ink = kind === 'blue' ? '#ffffff' : '#101214';
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(5, 5, W - 10, H - 10);
    g.fillStyle = ink; g.font = '700 48px "PingFang SC", "Microsoft YaHei", "Arial Narrow", sans-serif';
    const text = kind === 'green' ? `沪${pick('AB')}${pick('DF')}${serial}` : `沪${pick('ABCDEFGJ')}·${serial}`;
    g.fillText(text, kind === 'police' ? W / 2 - 22 : W / 2, H / 2 + 3, kind === 'police' ? W - 78 : W - 26);
    if (kind === 'police') { g.fillStyle = '#d01818'; g.fillText('警', W - 36, H / 2 + 3); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (plateMat = new THREE.MeshBasicMaterial({ map: t, color: 0x9a9a94 })); // lit by the plate lamp
}
const plateGeo = new Map<string, THREE.BufferGeometry>();
export function platesFor(kind: keyof typeof SHAPES) {
  const s = SHAPES[kind], L = s.len / 2, set = kind === 'police' ? 'police' : kind === 'ev' || kind === 'm3' || kind === 'my' ? 'green' : 'blue';
  const i = Math.floor(Math.random() * PLATES[set]) + (set === 'blue' ? 0 : set === 'green' ? PLATES.blue : PLATES.blue + PLATES.green), key = kind + i;
  let g = plateGeo.get(key);
  if (!g) {
    g = mergeGeometries([new THREE.PlaneGeometry(0.44, 0.13).translate(0, 0.47, L + 0.102), new THREE.PlaneGeometry(0.44, 0.13).rotateY(Math.PI).translate(0, s.boot - 0.36, -L - 0.107)]);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLS) + uv.getX(k)) / COLS, 1 - (Math.floor(i / COLS) + 1 - uv.getY(k)) / ROWS);
    plateGeo.set(key, g);
  }
  return new THREE.LOD().addLevel(new THREE.Mesh(g, plateMaterial()), 0).addLevel(new THREE.Object3D(), 38, 0.1);
}

// ---- brake lights: a bloom of red over both tail lamps, the high-level lamp, and a wash on the road behind
const brakeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 u; void main(){ float r = length(u); gl_FragColor = vec4(vec3(2.6, .09, .04) * (pow(max(0., 1. - r), 2.) + .9 * smoothstep(.42, .2, length(u * vec2(1., 1.6)))), 1.); }' });
export function brakeGlow(kind: keyof typeof SHAPES) {
  const s = SHAPES[kind], L = s.len / 2, key = 'brake' + kind;
  let g = plateGeo.get(key);
  if (!g) {
    g = mergeGeometries([...[-1, 1].map((x) => new THREE.PlaneGeometry(0.52, 0.3).rotateY(Math.PI - x * 0.35).translate(x * s.w * 0.37, s.boot - 0.17, -L - 0.09)),
      new THREE.PlaneGeometry(0.5, 0.07).rotateY(Math.PI).translate(0, s.roof - 0.1, s.tail - 0.2)]);
    plateGeo.set(key, g);
  }
  const m = new THREE.Mesh(g, brakeMat);
  m.visible = false;
  return m;
}
