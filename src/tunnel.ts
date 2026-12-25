// The Renmin Road tunnel under the river: one bore, kept well away from the city and shown only while driving through it.
// Everything is laid out in tunnel coordinates: `s` metres from the way in, `u` metres to the right of the centre line.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time } from './city';
import { tex } from './load';
import { LIGHT_PARS, LIGHT_UNIFORMS } from './light';
import type { Walls } from './nav';

export const TUNNEL = { len: 400, half: 4.9, from: 3000, z: 2000 };
const bend = (s: number) => 24 * Math.sin((s / TUNNEL.len) * Math.PI * 2);
/** World position and heading at `s`, `u`. */
export function inTunnel(s: number, u: number) {
  const k = ((24 * Math.PI * 2) / TUNNEL.len) * Math.cos((s / TUNNEL.len) * Math.PI * 2), l = Math.hypot(1, k);
  return { x: TUNNEL.from + s - (k / l) * u, z: TUNNEL.z + bend(s) + u / l, h: Math.atan2(1, k) };
}
/** Distance along the tunnel of a world point, close enough for driving. */
export const along = (p: { x: number }) => p.x - TUNNEL.from;

export function buildTunnel(scene: THREE.Scene, walls: Walls) {
  const group = new THREE.Group(), A = -40, B = TUNNEL.len + 45, STEP = 4;
  group.visible = false; scene.add(group);
  const pos: number[] = [], at: number[] = [], nor: number[] = [];
  const strip = (u0: number, y0: number, u1: number, y1: number, part: number) => {
    const l = Math.hypot(u1 - u0, y1 - y0), nu = -(y1 - y0) / l, ny = (u1 - u0) / l; // faces inwards for a profile drawn anticlockwise
    for (let s = A; s < B; s += STEP) {
      const v = [[s, u0, y0], [s + STEP, u0, y0], [s + STEP, u1, y1], [s, u1, y1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { const [a, u, y] = v[i], p = inTunnel(a, u); pos.push(p.x, y, p.z); at.push(a, u, part); nor.push(nu, ny); }
    }
  };
  const W = 5.1;
  strip(-4.6, 0, 4.6, 0, 0);
  strip(4.6, 0, 4.6, 0.32, 1); strip(4.6, 0.32, W, 0.32, 1); strip(W, 0.32, W, 3.7, 2); strip(W, 3.7, 3.7, 5, 3);
  strip(3.7, 5, -3.7, 5, 3);
  strip(-3.7, 5, -W, 3.7, 3); strip(-W, 3.7, -W, 0.32, 2); strip(-W, 0.32, -4.6, 0.32, 1); strip(-4.6, 0.32, -4.6, 0, 1);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('at', new THREE.Float32BufferAttribute(at, 3)).setAttribute('nor', new THREE.Float32BufferAttribute(nor, 2));
  const bore = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...LIGHT_UNIFORMS, time, tRoad: { value: tex('asphalt_02_diff') } },
    vertexShader: 'attribute vec3 at; attribute vec2 nor; varying vec3 vA, vW; varying vec2 vN; void main(){ vA = at; vN = nor; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tRoad; uniform float time; varying vec3 vA, vW; varying vec2 vN; ${LIGHT_PARS}
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      const vec3 TUBE = vec3(1., .97, .88);
      // two rows of fittings in the ceiling, 2.6 m long every 6 m; 'e' softens their edges
      float fitting(vec2 q, float e) { float a = abs(fract(q.x / 6.) - .5) * 6., b = abs(abs(q.y) - 2.3); return smoothstep(1.3 + e, 1.3 - e, a) * smoothstep(.14 + e * .6, .14 - e * .6, b) * min(1., .14 / (.14 + e * .5)); }
      float line(float x, float w) { float f = fwidth(x); return smoothstep(w + f, w - f, abs(x)); }
      void main(){
        float s = vA.x, u = vA.y, y = vW.y; vec3 V = normalize(vW - cameraPosition), c; float far = distance(vW, cameraPosition);
        vec2 T = normalize(vec2(1., ${((24 * Math.PI * 2) / TUNNEL.len).toFixed(5)} * cos(s / ${TUNNEL.len}. * 6.28318))), R = vec2(-T.y, T.x);
        vec3 d = vec3(dot(V.xz, T), dot(V.xz, R), V.y), n = vec3(0., vN); // (s, u, y)
        float row = .84 + .16 * cos((s / 6. - .5) * 6.28318), under = 0.;
        for (int i = -1; i <= 1; i += 2) { vec2 q = vec2(float(i) * 2.3 - u, 4.95 - y); under += max(dot(n.yz, q / (length(q) + .001)), 0.) / (1. + dot(q, q) * .055); }
        vec3 light = TUBE * (.16 + under * .62 * mix(1., row, .8)); float gloss = 0., rough = .3;
        if (vA.z < .5) {
          c = texture2D(tRoad, vW.xz / 4.).rgb * .42; c *= 1. - .25 * exp(-pow(abs(abs(u) - 2.3) - .8, 2.) * 6.); // wheel tracks
          float paint = max(line(abs(u) - 4.3, .07), line(u, .07) * step(fract(s / 9.), .45)); c = mix(c, vec3(.62), paint * (.7 + .3 * h(floor(vW.xz * 14.)))); gloss = .16; rough = .55;
        } else if (vA.z < 1.5) { c = vec3(.42); c = mix(c, step(.5, fract(s / 3.)) > .5 ? vec3(.75, .56, .06) : vec3(.05), step(y, .3)); }
        else if (vA.z < 2.5) { // enamel panels, a blue band, and a grubby skirting
          vec2 q = vec2(s / 2.4, (y - .32) / 1.13), e = abs(fract(q) - .5), f = fwidth(q); float seam = max(smoothstep(.494 - f.x, .5, e.x), smoothstep(.488 - f.y, .5, e.y));
          c = vec3(.66, .68, .67) * (.93 + .1 * h(floor(q))); c = mix(c, vec3(.08, .25, .5), step(abs(y - 2.75), .13)); c *= 1. - .6 * seam; c *= .72 + .28 * smoothstep(.3, 1.3, y); gloss = .3; rough = .22;
        } else { c = vec3(.085, .09, .1); c *= .8 + .4 * h(vec2(floor(s / 2.), 3.)); c *= 1. - .4 * line(abs(u) - 4.2, .22); }
        c *= light;
        vec3 r = reflect(d, n); // glossy images of the ceiling lights
        if (gloss > 0. && r.z > .01) { float t = (4.95 - y) / r.z; vec2 q = vec2(s, u) + r.xy * t; if (abs(q.y) < 4.2) c += TUBE * fitting(q, rough * (1. + t * .05)) * (gloss + (1. - gloss) * pow(1. - abs(dot(d, n)), 5.) * .6) * exp(-t * .02) * 1.5; }
        c += carLight(vW) * (vA.z < .5 ? .11 : vA.z < 2.5 ? .16 : .03);
        if (vA.z > 2.5 && y > 4.9) c = mix(c, TUBE * 2.6, fitting(vec2(s, u), .02 + far * .0006));
        c = mix(c, vec3(.36, .37, .36), 1. - exp(-far * .0032)); // haze
        gl_FragColor = vec4(c, 1.); }` }));
  bore.frustumCulled = false; group.add(bore);
  for (const s of [A, B - 1]) { const p = inTunnel(s, 0), m = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshBasicMaterial({ color: 0x5c5e5c, side: THREE.DoubleSide })); m.position.set(p.x, 2.5, p.z); m.rotation.y = p.h; group.add(m); }

  // ---- jet fans, signs over the road, and green running-man signs along the walls
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.4, metalness: 0.6, emissive: 0x141516 }), dark = new THREE.MeshBasicMaterial({ color: 0x0a0b0c });
  const fan = mergeGeometries([-0.62, 0.62].map((x) => new THREE.CylinderGeometry(0.42, 0.42, 3, 20, 1, true).rotateX(Math.PI / 2).translate(x, 4.35, 0))), hub = mergeGeometries([-0.62, 0.62].map((x) => new THREE.CylinderGeometry(0.36, 0.36, 2.7, 16).rotateX(Math.PI / 2).translate(x, 4.35, 0)));
  const put = (o: THREE.Object3D, s: number, u: number, turn = 0) => { const p = inTunnel(s, u); o.position.set(p.x, 0, p.z); o.rotation.y = p.h + turn; group.add(o); return o; };
  for (let s = 45; s < TUNNEL.len; s += 84) { put(new THREE.Mesh(fan, steel), s, 0); put(new THREE.Mesh(hub, dark), s, 0); }
  const board = (w: number, h: number, back: string, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => {
    const c = document.createElement('canvas'), q = c.getContext('2d')!; c.width = 1024; c.height = Math.round((1024 * h) / w); q.fillStyle = back; q.fillRect(0, 0, c.width, c.height); q.textAlign = 'center'; q.textBaseline = 'middle'; draw(q, c.width, c.height);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.72, 0.72, 0.72) }));
  };
  const font = (g: CanvasRenderingContext2D, px: number) => { g.font = `700 ${px}px "PingFang SC", "Microsoft YaHei", sans-serif`; };
  const heads: Record<string, THREE.Mesh> = {};
  for (const bank of ['浦东', '浦西']) {
    const m = board(4.6, 0.9, '#0c4fa0', (g, w, h) => { g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 7; g.strokeRect(12, 12, w - 24, h - 24); font(g, 88); g.fillText(bank === '浦东' ? '陆家嘴  浦东南路' : '外滩  中山东二路', w / 2, h / 2 + 4); });
    m.geometry.translate(0, 4.25, 0); heads[bank] = put(m, 105, 0) as THREE.Mesh;
    heads[bank + '2'] = put(m.clone(), 322, 0) as THREE.Mesh;
  }
  const led = board(3.6, 0.55, '#050505', (g, w, h) => { font(g, 92); g.fillStyle = '#ff5a28'; g.fillText('隧道内 禁止变道 限速60', w / 2, h / 2 + 4); });
  led.geometry.translate(0, 4.4, 0); put(led, 200, 0);
  const exit = board(1, 0.36, '#0a8a4a', (g, w, h) => { font(g, 190); g.fillStyle = '#fff'; g.fillText('安全出口 →', w / 2, h / 2 + 8); });
  exit.geometry.translate(0, 1.55, 0);
  for (let s = 12; s < TUNNEL.len; s += 36) for (const e of [-1, 1]) put(exit.clone(), s, e * (W - 0.03), (-e * Math.PI) / 2);

  for (let s = A; s < B; s += 8) for (const e of [-1, 1]) { const a = inTunnel(s, e * TUNNEL.half), b = inTunnel(s + 8, e * TUNNEL.half); walls.add([a.x, a.z], [b.x, b.z]); }
  { const a = inTunnel(-20, -5), b = inTunnel(-20, 5); walls.add([a.x, a.z], [b.x, b.z]); }
  return { group, sign(bank: string) { for (const k in heads) heads[k].visible = k.startsWith(bank); } };
}
