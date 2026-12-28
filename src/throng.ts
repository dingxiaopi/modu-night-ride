// The evening crowd on Nanjing Road. Each avatar's walk is skinned once into a texture and replayed on the graphics card, so well over
// a hundred people cost a couple of dozen draw calls. They keep to one block, step round obstacles, and make way for trams and riders.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { sheet } from './figures';
import { GROUND_LAYER } from './layers';
import { lampLit } from './light';
import { avatars, bagShapes, boneOf, clips, reach, speeds } from './models';
import { brolly, CLOTH, rain } from './rain';

export interface Blocker { x: number; z: number; r: number; /** Metres per second; fast things are given a wider berth. */ v: number }
export interface Spine { x: number; z: number; ux: number; uz: number }
/** One block of the street: metres `a`..`b` along the spine, clear width to either side, and what stands in it. */
export interface Block { a: number; b: number; count: number }
export interface Obstacle { s: number; off: number; r: number }

const CAST = ['f04', 'm05', 'f01', 'm03', 'f05', 'm08', 'f07', 'm04', 'f03', 'm01', 'f02', 'm07', 'f06', 'm09', 'f08', 'm06', 'm02'];
const PARTS = ['body', 'head', 'opacity'], WALK = 16, STAND = 20, WET = 8, WIDE = 2048;
/** Where each cycle starts in the texture: walk, stand, walk under an umbrella, stand under one. */
const START = [0, WALK, WALK + STAND, WALK * 2 + STAND], FRAMES = WALK * 2 + STAND + WET;

interface Film { geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; /** One buffer for everything that changes, so that each film is one upload a frame. */ data: THREE.InstancedInterleavedBuffer; put: THREE.InterleavedBufferAttribute; play: THREE.InterleavedBufferAttribute; dye: THREE.InterleavedBufferAttribute; glow: THREE.InterleavedBufferAttribute; n: number }
interface Actor { near: Film; far: Film; speed: number; stride: number; hand: Float32Array }
interface Walker {
  who: number; s: number; off: number; lane: number; dir: number; v: number; face: number; phase: number; size: number; dye: number[]; /** Brightness of trousers or skirt. */ legs: number; block: Block;
  /** Fixed heading of someone standing in a group. */ still: number | null; mate: Walker | null; bag: number; /** Towards the nearer shop windows, and how strongly they light this person. */ gx: number; gz: number; glow: number; x: number; z: number; d: number; push: number; brolly: number;
}
const DYES = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [0.55, 0.6, 0.75], [1.05, 0.72, 0.66], [0.62, 0.74, 0.62], [0.9, 0.82, 0.62], [0.5, 0.5, 0.52], [1.1, 1.06, 1], [0.72, 0.56, 0.6]];
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));

/** One recording serves every crowd; each crowd then adds its own list of people. */
let picture: THREE.Texture | null = null;
let reel: Promise<((max: number) => Actor)[]> | null = null;
/** Skins every frame of every cycle on the CPU, a few milliseconds at a time. */
async function record(name: string, index: number, of: number, map: THREE.Texture, fine: boolean): Promise<(max: number) => Actor> {
  const sex = name[0], o = cloneSkinned(avatars.get(name)!), mixer = new THREE.AnimationMixer(o), walk = `${sex}_${['walk', 'walk2', 'stroll'][index % 3]}`, stand = `${sex}_${index % 4 < 2 ? 'talk' : 'listen'}`;
  const cycles = [[walk, WALK, 0], [stand, STAND, 0], [walk, WALK, 1], [`${sex}_idle`, WET, 1]] as const;
  const films = ['near', 'far'].map((lod) => {
    const sharp = lod === 'near', skins: THREE.SkinnedMesh[] = []; o.getObjectByName(lod)!.traverse((m) => { if (m instanceof THREE.SkinnedMesh) skins.push(m); });
    const total = skins.reduce((n, m) => n + m.geometry.attributes.position.count, 0), rows = Math.ceil((total * FRAMES) / WIDE);
    return { sharp, skins, total, rows, P: new Uint16Array(WIDE * rows * 4), N: new Uint8Array(WIDE * rows * 4) };
  }).filter((_, i) => fine || i);
  const hand = new Float32Array(FRAMES * 3), M = new THREE.Matrix4(), A = new THREE.Matrix4(), v = new THREE.Vector3(), half = THREE.DataUtils.toHalfFloat;
  let row = 0, act: THREE.AnimationAction | null = null, spent = performance.now();
  for (const [clip, n, wet] of cycles) {
    act?.stop(); const c = clips.get(clip)!; act = mixer.clipAction(c); act.play();
    for (let f = 0; f < n; f++, row++) {
      // walking loops; standing runs there and back over the first few seconds
      mixer.setTime(clip === walk ? (c.duration * f) / n : (Math.min(5, c.duration) * f) / (n - 1) * 0.98);
      o.updateMatrixWorld(true);
      if (wet) reach(boneOf(o, 'R UpperArm'), boneOf(o, 'R Forearm'), boneOf(o, 'R Hand'), new THREE.Vector3(-0.15, 1.3, 0.24), new THREE.Vector3(-0.6, -1, -0.2));
      boneOf(o, 'L Finger21').getWorldPosition(v).toArray(hand, row * 3);
      for (const q of films) {
        let at = row * q.total;
        for (const m of q.skins) {
          const { position: p, normal: nn, skinIndex: si, skinWeight: sw } = m.geometry.attributes, bones = m.skeleton.bones, inv = m.skeleton.boneInverses;
          const mats = bones.map((b, i) => A.multiplyMatrices(b.matrixWorld, inv[i]).multiply(m.bindMatrix).elements.slice());
          for (let i = 0; i < p.count; i++, at++) {
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = nn.getX(i), b = nn.getY(i), d = nn.getZ(i); let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0;
            for (let k = 0; k < 4; k++) {
              const w = sw.getComponent(i, k); if (!w) continue; const e = mats[si.getComponent(i, k)];
              X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
              U += w * (e[0] * a + e[4] * b + e[8] * d); V += w * (e[1] * a + e[5] * b + e[9] * d); W += w * (e[2] * a + e[6] * b + e[10] * d);
            }
            const l = Math.hypot(U, V, W) || 1, t = at * 4;
            q.P[t] = half(X); q.P[t + 1] = half(Y); q.P[t + 2] = half(Z); q.P[t + 3] = half(1);
            q.N[t] = (U / l) * 127 + 128; q.N[t + 1] = (V / l) * 127 + 128; q.N[t + 2] = (W / l) * 127 + 128; q.N[t + 3] = 255;
          }
        }
        if (performance.now() - spent > 5) { await pause(); spent = performance.now(); }
      }
    }
  }
  const tex = (d: Uint16Array | Uint8Array, rows: number, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d as never, WIDE, rows, THREE.RGBAFormat, type); t.needsUpdate = true; return t; }, moves = films.map((q) => [tex(q.P, q.rows, THREE.HalfFloatType), tex(q.N, q.rows, THREE.UnsignedByteType)]);
  return (max) => {
  const made = films.map((q, which) => {
    const id: number[] = [], uv: number[] = [], part: number[] = [], leg: number[] = [], index_: number[] = []; let base = 0; const spans: [number, number][] = [];
    for (const m of q.skins) {
      const g = m.geometry, k = Math.max(0, PARTS.findIndex((s) => (m.material as THREE.Material).name.startsWith(s))), wrap = (t: number) => THREE.MathUtils.clamp(t - Math.floor(t), 0.004, 0.996);
      for (let i = 0; i < g.attributes.position.count; i++) { id.push(base + i); part.push(k); { let w = 0; const { skinIndex: si, skinWeight: sw } = g.attributes; for (let q = 0; q < 4; q++) if (/Thigh|Calf|Foot|Toe/.test(m.skeleton.bones[si.getComponent(i, q)].name)) w += sw.getComponent(i, q); leg.push(w > 0.5 ? 1 : 0); }
        if (q.sharp) uv.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i)); else uv.push((index + wrap(g.attributes.uv.getX(i))) / of, (k + wrap(g.attributes.uv.getY(i))) / 3); }
      spans.push([index_.length, g.index!.count]); for (const i of g.index!.array) index_.push(base + i);
      base += g.attributes.position.count;
    }
    const geo = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 14), 14), attr = (size: number, at: number) => new THREE.InterleavedBufferAttribute(data, size, at); data.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q.total * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(q.total * 3), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('vid', new THREE.Float32BufferAttribute(id, 1)); geo.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); geo.setAttribute('leg', new THREE.Float32BufferAttribute(leg, 1)); geo.setIndex(index_); if (q.sharp) spans.forEach(([a, n], i) => geo.addGroup(a, n, i));
    const put = attr(4, 0), play = attr(4, 4), dye = attr(3, 8), glow = attr(3, 11); geo.setAttribute('glow', glow); geo.setAttribute('put', put); geo.setAttribute('play', play); geo.setAttribute('dye', dye); geo.instanceCount = 0;
    const u = { tMove: { value: moves[which][0] }, tTurn: { value: moves[which][1] }, count: { value: q.total } };
    // Up close everyone wears the full-size pictures the other passers-by already keep on the card; further off, one small shared sheet.
    const dress = (mat: THREE.MeshStandardMaterial) => { mat.customProgramCacheKey = () => 'throng'; mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute float vid, part, leg; attribute vec4 put, play; attribute vec3 dye, glow; varying vec3 vGlow; uniform highp sampler2D tMove; uniform sampler2D tTurn; uniform float count; varying vec3 vDye;
        ivec2 cellOf(float f) { int i = int(f * count + vid + .5); return ivec2(i % ${WIDE}, i / ${WIDE}); }
        vec3 turned(vec3 p) { float s = sin(put.z), c = cos(put.z); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = turned(normalize(mix(texelFetch(tTurn, cellOf(play.x), 0).xyz, texelFetch(tTurn, cellOf(play.y), 0).xyz, play.z) * 255. - 128.));')
        .replace('#include <begin_vertex>', 'vec3 transformed = turned(mix(texelFetch(tMove, cellOf(play.x), 0).xyz, texelFetch(tMove, cellOf(play.y), 0).xyz, play.z) * put.w) + vec3(put.x, 0., put.y); vDye = mix(mix(dye, vec3(play.w), leg), vec3(1.), step(.5, part)); vGlow = glow;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDye, vGlow;').replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 c = diffuseColor.rgb; float skin = step(c.b * 1.5, c.r) * step(c.g * 1.12, c.r) * step(.12, c.r); diffuseColor.rgb = c * mix(vDye, vec3(1.), skin); }`); // clothes are dyed, hands are not
      // light from the shop windows on the near side, and a thin edge of it round the outline
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 wN = normal * mat3(viewMatrix), to = normalize(vec3(vGlow.x, .12, vGlow.y)); float side = dot(wN, to), edge = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);
          reflectedLight.directDiffuse += material.diffuseColor * vec3(1., .88, .74) * vGlow.z * (.85 * smoothstep(-.25, 1., side) + .06); reflectedLight.directSpecular += vec3(1., .86, .7) * edge * vGlow.z * smoothstep(-.3, .6, side) * .16; }`);
    }; return mat; };
    const mat = q.sharp ? q.skins.map((m) => { const from = m.material as THREE.MeshStandardMaterial; return dress(new THREE.MeshStandardMaterial({ map: from.map, normalMap: from.normalMap, normalScale: from.normalScale.clone(), roughness: from.name.startsWith('head') ? 0.62 : 0.84, alphaTest: from.name.startsWith('opacity') ? 0.4 : 0, side: from.name.startsWith('opacity') ? THREE.DoubleSide : from.side })); })
      : dress(new THREE.MeshStandardMaterial({ map, roughness: 0.82, alphaTest: 0.4, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = `throng ${name}`; lampLit(mesh);
    return { geo, mesh, data, put, play, dye, glow, n: 0 };
  });
  const speed = speeds.get(walk)!;
  return { near: made[0], far: made[made.length - 1], speed, stride: speed * clips.get(walk)!.duration, hand };
  };
}

export class Throng {
  private walkers: Walker[] = []; private actors: Actor[] = []; private ready = false;
  private bags: THREE.InstancedMesh[] = []; private blobs!: THREE.InstancedMesh; private covers!: THREE.InstancedMesh; private D = new THREE.Object3D();
  /** Where everyone stands, for the lamp shadows. */
  readonly near: { x: number; z: number }[] = [];
  constructor(private spine: Spine[], private room: (s: number, side: number) => number, blocks: Block[], private fixed: Obstacle[], private light: boolean, private o: { name: string; /** People leaning on the rail: where, how far out, facing which side. */ gaze?: { s: number; off: number; side: number }[]; /** Light from one side only, instead of from the nearer wall. */ sun?: { side: number; k: number } } = { name: 'throng' }) {
    const rnd = Math.random, size = light ? 6 : CAST.length; let deck: number[] = [];
    const deal = () => { if (!deck.length) { deck = Array.from({ length: size }, (_, i) => i); for (let i = size - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } } return deck.pop()!; }; // everybody has a turn before anyone comes round again
    for (const block of blocks) {
      const add = (s: number, off: number, over: Partial<Walker> = {}) => { const w: Walker = { who: deal(), s, off, lane: off, dir: rnd() < 0.5 ? 1 : -1, v: 0.88 + rnd() * 0.24, face: 0, phase: rnd() * 40, size: 0.94 + rnd() * 0.11, dye: DYES[Math.floor(rnd() * DYES.length)], legs: [1, 1, 0.62, 0.8, 1.15][Math.floor(rnd() * 5)], gx: 0, gz: 0, glow: 0, block, still: null, mate: null, bag: rnd() < 0.36 ? Math.floor(rnd() * 4) : -1, x: 0, z: 0, d: 0, push: 0, brolly: Math.floor(rnd() * CLOTH.length), ...over }; this.walkers.push(w); return w; };
      for (const g of o.gaze ?? []) if (g.s >= block.a && g.s < block.b) add(g.s, g.off, { still: g.side * (Math.PI / 2) + (rnd() - 0.5) * 0.7, bag: -1 });
      let left = block.count;
      while (left > 0) {
        const s = block.a + rnd() * (block.b - block.a), side = rnd() < 0.5 ? 1 : -1, wide = this.room(s, side), kind = rnd();
        if (kind < 0.2 && left > 2) { // a knot of people talking, near the edge of the walk
          const n = rnd() < 0.6 ? 2 : 3, off = side * Math.max(4.6, wide - 1.5 - rnd() * 1.6), turn = rnd() * 6.28; if (this.taken(s, off, 1.3)) continue;
          for (let k = 0; k < n; k++) { const a = turn + (k * 6.283) / n, r = n > 2 ? 0.62 : 0.5; add(s + Math.cos(a) * r, off + Math.sin(a) * r, { still: a + Math.PI }); }
          left -= n;
        } else {
          const lane = side * (0.4 + (rnd() ** 0.65) * Math.max(0.5, wide - 1.1)), w = add(s, lane); left--;
          if (kind < 0.55 && left > 0) { const e = Math.abs(lane) > wide - 1.6 ? -Math.sign(lane) : 1; add(s, lane + e * 0.66, { mate: w, dir: w.dir, v: w.v, lane: e * 0.66 }); left--; }
        }
      }
    }
  }
  /** Everyone, for tests. */ get people() { return this.walkers; }
  private taken(s: number, off: number, r: number) { return this.fixed.some((o) => Math.hypot(o.s - s, o.off - off) < o.r + r) || this.walkers.some((o) => o.still !== null && Math.hypot(o.s - s, o.off - off) < r + 1.2); }
  async load(scene: THREE.Scene) {
    const names = CAST.slice(0, this.light ? 6 : CAST.length).map((n, i) => (avatars.has(n) ? n : n[0] === 'f' ? 'f02' : 'm07') + (i < 0 ? '' : '')), map = (picture ??= sheet(names)), max = this.walkers.length;
    reel ??= (async () => { const all: ((max: number) => Actor)[] = []; for (const [i, n] of names.entries()) all.push(await record(n, i, names.length, map, !this.light)); return all; })();
    this.actors = (await reel).map((make) => make(max));
    const group = new THREE.Group(); group.name = this.o.name; group.userData.crowd = this; group.matrixAutoUpdate = false;
    for (const a of this.actors) { group.add(a.near.mesh); if (a.far !== a.near) group.add(a.far.mesh); }
    const [shapes, paper] = bagShapes();
    this.bags = shapes.map((g) => { const m = new THREE.InstancedMesh(g, paper, max); m.count = 0; m.frustumCulled = false; m.layers.set(GROUND_LAYER); group.add(m); return m; });
    this.covers = new THREE.InstancedMesh(...brolly(), max); this.covers.frustumCulled = false; this.covers.count = 0; this.walkers.forEach((w, i) => this.covers.setColorAt(i, new THREE.Color(CLOTH[w.brolly]))); group.add(this.covers);
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.66, 0.66).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ gl_FragColor = vec4(vec3(mix(.16, 1., smoothstep(.1, 1., length(u)))), 1.); }' }), max);
    this.blobs.frustumCulled = false; this.blobs.renderOrder = -11; this.blobs.layers.set(GROUND_LAYER); group.add(this.blobs);
    scene.add(group); this.group = group; this.ready = true;
  }
  group: THREE.Group | null = null; private view = new THREE.Frustum(); private PV = new THREE.Matrix4();
  update(dt: number, camera: THREE.PerspectiveCamera, movers: Blocker[]) {
    if (!this.ready) return;
    const eye = camera.position, sides = this.view.setFromProjectionMatrix(this.PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).planes;
    const S = this.spine, mid = S[Math.floor(S.length / 2)], seen = Math.hypot(eye.x - mid.x, eye.z - mid.z) < S.length / 2 + 260;
    this.group!.visible = seen; this.near.length = 0; if (!seen) return;
    // things that move, in street coordinates
    const about = movers.map((m) => { let k = 0, best = 1e9; for (let i = 0; i < S.length; i += 6) { const d = (S[i].x - m.x) ** 2 + (S[i].z - m.z) ** 2; if (d < best) { best = d; k = i; } } if (best > 900) return null; const q = S[k], dx = m.x - q.x, dz = m.z - q.z; return { s: k + dx * q.ux + dz * q.uz, off: -dx * q.uz + dz * q.ux, r: m.r, v: Math.abs(m.v) }; }).filter((m) => m !== null).sort((a, b) => a.r + a.v - b.r - b.v); // the last word goes to whatever is biggest and fastest
    for (const w of this.walkers) {
      if (w.mate) { const o = w.mate.off + w.lane; if (Math.abs(o) > this.room(w.s, Math.sign(o)) - 0.35 && Math.sign(o) === Math.sign(w.lane)) w.lane = -w.lane; } // no room by the wall: change sides
      let want = w.mate ? w.mate.off + w.lane : w.lane, hurry = 1;
      if (w.still === null) {
        const ahead = w.s + w.dir * 1.6;
        for (const o of this.fixed) { const ds = Math.abs(o.s - ahead); if (ds > o.r + 1.9) continue; const e = w.off - o.off, m = w.mate, gap = o.r + 0.42 + (m && Math.sign(e) === Math.sign(m.off - o.off) && Math.abs(e) > Math.abs(m.off - o.off) ? 0.62 : 0); if (Math.abs(e) < gap + 0.1) { const side = Math.sign(e || 1), over = o.off + side * gap; want = Math.abs(over) > this.room(w.s, Math.sign(over)) - 0.35 ? o.off - side * gap : over; } }
        for (const o of this.walkers) { if (o === w || o.mate === w || w.mate === o || o.block !== w.block) continue; const ds = (o.s - w.s) * w.dir; if (ds < -0.4 || ds > 2.4) continue; const e = w.off - o.off; if (Math.abs(e) < 0.68) { want += Math.sign(e || (w.phase > 20 ? 1 : -1)) * (0.7 - Math.abs(e)) * 2.2; if (o.dir === w.dir && ds < 1 && o.still === null) hurry = 0.7; } }
      }
      for (const m of about) { const reach = 1.5 + m.r + m.v * 0.9, ds = Math.abs(m.s - w.s), gap = m.r + 0.5; if (ds > reach + 1) continue; const e = w.off - m.off; if (Math.abs(e) < gap + 0.35) want = m.off + Math.sign(e || 1) * (gap + 0.4); }
      const lim = (k: number) => this.room(w.s, k) - 0.35; want = THREE.MathUtils.clamp(want, -lim(-1), lim(1));
      const danger = about.some((m) => Math.abs(m.s - w.s) < 2.5 + m.v * 0.6 && Math.abs(m.off - w.off) < m.r + 0.8), top = danger ? 2.8 : w.still === null ? 0.7 : 0, side = THREE.MathUtils.clamp((want - w.off) * 1.8, -top, top);
      w.push += (side - w.push) * Math.min(1, dt * (danger ? 9 : 4)); w.off += w.push * dt;
      const a = this.actors[w.who], pace = w.still === null ? a.speed * w.v * hurry : 0;
      if (w.still === null) {
        if (w.mate) { w.dir = w.mate.dir; { const lead = this.actors[w.mate.who].speed * w.mate.v; w.s += w.dir * lead * dt + THREE.MathUtils.clamp((w.mate.s - w.s) * 3, -0.6, 0.6) * dt; } }
        else { w.s += w.dir * pace * dt; if (w.s > w.block.b && w.dir > 0) w.dir = -1; else if (w.s < w.block.a && w.dir < 0) w.dir = 1; }
      }
      const i = THREE.MathUtils.clamp(Math.floor(w.s), 0, S.length - 2), t = THREE.MathUtils.clamp(w.s - i, 0, 1), p = S[i], q = S[i + 1], cx = p.x + (q.x - p.x) * t, cz = p.z + (q.z - p.z) * t, ux = p.ux + (q.ux - p.ux) * t, uz = p.uz + (q.uz - p.uz) * t; // the heading turns smoothly between metres, or everyone would hop at the bends
      { const k = Math.sign(w.off) || 1, gap = this.room(w.s, k) + 1.1 - Math.abs(w.off); w.gx = -uz * k; w.gz = ux * k; w.glow = THREE.MathUtils.clamp(1.15 - gap / 8, 0.12, 1); const sun = this.o.sun; if (sun) { w.gx = -uz * sun.side; w.gz = ux * sun.side; w.glow = sun.k; } }
      const ox = w.x, oz = w.z; w.x = cx - uz * w.off; w.z = cz + ux * w.off;
      const vs = w.dir * (w.mate ? this.actors[w.mate.who].speed * w.mate.v : pace), hx = p.ux * vs - p.uz * w.push, hz = p.uz * vs + p.ux * w.push;
      const aim = w.still !== null ? Math.atan2(p.ux * Math.cos(w.still) - p.uz * Math.sin(w.still), p.uz * Math.cos(w.still) + p.ux * Math.sin(w.still)) : Math.atan2(hx, hz);
      if (ox === 0 && oz === 0) w.face = aim; else w.face += THREE.MathUtils.clamp(Math.atan2(Math.sin(aim - w.face), Math.cos(aim - w.face)) * Math.min(1, dt * 5), -5 * dt, 5 * dt);
      // the stride follows the ground actually covered
      w.phase += w.still === null ? Math.min(3, Math.hypot(w.x - ox, w.z - oz) / Math.max(dt, 1e-3)) * dt / a.stride : dt;
      w.d = Math.hypot(w.x - eye.x, w.z - eye.z);
    }
    // nobody walks through anybody: whoever overlaps drifts apart
    for (let i = 0; i < this.walkers.length; i++) for (let j = 0; j < i; j++) {
      const a = this.walkers[i], b = this.walkers[j], ds = a.s - b.s; if (Math.abs(ds) > 0.5 || (a.still !== null && b.still !== null)) continue;
      const e = a.off - b.off, d = Math.hypot(ds, e); if (d > 0.5 || Math.abs(e) > 0.5) continue;
      const move = Math.sign(e || 1) * Math.min(0.5 - d, 0.3) * Math.min(1, dt * 4), k = a.still !== null ? 0 : b.still !== null ? 1 : 0.5; a.off += move * k; b.off -= move * (1 - k);
    }
    for (const a of this.actors) a.near.n = a.far.n = 0;
    const carried = this.bags.map(() => 0), wet = rain.value > 0.15 ? 1 : 0, open = THREE.MathUtils.smoothstep(rain.value, 0.12, 0.3); let covers = 0, blobs = 0;
    for (const w of this.walkers) {
      if (w.d > 240) continue;
      if (w.d < 60) this.near.push(w);
      { let out = false; for (let i = 0; i < 4; i++) { const { normal: q, constant: c } = sides[i]; if (q.x * w.x + q.z * w.z + c < -2.4) { out = true; break; } } if (out) continue; } // beside or behind the camera; the margin covers the reflection underfoot
      const a = this.actors[w.who], f = w.d < 24 ? a.near : a.far, n = f.n++, still = w.still !== null, span = still ? (wet ? WET : STAND) : WALK, first = START[(still ? 1 : 0) + (wet ? 2 : 0)];
      let u = still ? (w.phase / 5) % 2 : ((w.phase % 1) + 1) % 1; if (still) u = (u > 1 ? 2 - u : u) * (span - 1); else u *= span;
      const k = Math.min(span - 1, Math.floor(u)), next = still ? Math.min(span - 1, k + 1) : (k + 1) % span, mix = u - k;
      f.put.setXYZW(n, w.x, w.z, w.face, w.size); f.play.setXYZW(n, first + k, first + next, mix, w.legs); f.glow.setXYZ(n, w.gx, w.gz, w.glow); f.dye.setXYZ(n, w.dye[0], w.dye[1], w.dye[2]);
      const D = this.D, s = Math.sin(w.face), c = Math.cos(w.face);
      D.scale.setScalar(1); D.rotation.set(0, 0, 0); D.position.set(w.x, 0, w.z); D.updateMatrix(); this.blobs.setMatrixAt(blobs++, D.matrix);
      if (w.bag >= 0 && w.d < 45 && !still) { const h = a.hand, i = (first + k) * 3, j = (first + next) * 3, x = (h[i] + (h[j] - h[i]) * mix) * w.size, y = (h[i + 1] + (h[j + 1] - h[i + 1]) * mix) * w.size, z = (h[i + 2] + (h[j + 2] - h[i + 2]) * mix) * w.size;
        D.position.set(w.x + x * c + z * s, y, w.z - x * s + z * c); D.rotation.set(THREE.MathUtils.clamp(-z * 0.5, -0.3, 0.3), w.face, 0, 'YXZ'); D.updateMatrix(); this.bags[w.bag].setMatrixAt(carried[w.bag]++, D.matrix); }
      if (open) { D.position.set(w.x - c * 0.13 + s * 0.2, 1.93, w.z + s * 0.13 + c * 0.2); D.rotation.set(0.1, w.face, 0, 'YXZ'); D.scale.set(open, 1, open); D.updateMatrix(); this.covers.setMatrixAt(covers++, D.matrix); }
    }
    for (const a of this.actors) for (const f of a.near === a.far ? [a.far] : [a.near, a.far]) { f.geo.instanceCount = f.n; f.mesh.visible = f.n > 0; if (f.n) { f.data.clearUpdateRanges(); f.data.addUpdateRange(0, f.n * 14); f.data.needsUpdate = true; } }
    this.bags.forEach((b, i) => { b.count = carried[i]; b.instanceMatrix.needsUpdate = true; }); this.covers.count = covers; this.covers.instanceMatrix.needsUpdate = true; this.blobs.count = blobs; this.blobs.instanceMatrix.needsUpdate = true;
  }
}
