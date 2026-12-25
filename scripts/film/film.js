// Trailer, rendered frame by frame inside the game. See README.md in this folder.
import { show } from '/src/city.ts';
import { inTunnel } from '/src/tunnel.ts';

const W = 1920, H = 1080, FPS = 60, HOST = '/film-out';
const g = window.game, { player, camera, graph } = g;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const V = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

g.hold();
await new Promise((r) => setTimeout(r, 100));
const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
canvas.width = W; canvas.height = H;
function size(k) {
  g.renderer.setPixelRatio(k); g.renderer.setSize(W, H, false);
  g.composer.setPixelRatio(k); g.composer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}

// ---- riding: the bike follows a smoothed line instead of the keyboard
function road(a, b) {
  const near = (p) => graph.nearest(p[0], p[1], (n) => n.e.length > 0), f = graph.field(near(b), false), r = [];
  for (let i = near(a), k = 0; i >= 0 && k < 400; k++) { r.push([graph.nodes[i].x, graph.nodes[i].z]); i = graph.next(i, f); }
  return r;
}
function line(pts, side) {
  let p = [];
  for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let k = 0; k < n; k++) p.push(V(a, b, k / n)); }
  p.push(pts.at(-1));
  for (let k = 0; k < 40; k++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q));
  const at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const spot = (s) => { let i = at.findIndex((v) => v > s); if (i < 1) i = s <= 0 ? 1 : p.length - 1; return V(p[i - 1], p[i], (s - at[i - 1]) / (at[i] - at[i - 1] || 1)); };
  return {
    len: at.at(-1),
    pose(s, off = side) {
      const a = spot(s - 1.5), b = spot(s + 1.5), q = spot(s), h = Math.atan2(b[0] - a[0], b[1] - a[1]);
      return { x: q[0] - Math.cos(h) * off, z: q[1] + Math.sin(h) * off, h };
    },
  };
}
const put = (car, pose, v) => Object.assign(car, pose, { v });
/** Point given in the rider's frame: right, up, forward. */
const by = (p, r, u, f) => [p.x - Math.cos(p.h) * r + Math.sin(p.h) * f, u, p.z + Math.sin(p.h) * r + Math.cos(p.h) * f];

const mine = g.cars.find((q) => q.kind === 'ebike' && !q.mate && (q === player.car || q.driver === 'none')); // the yellow one
function mount(x, z, h) {
  for (const o of g.cars.filter((q) => q.driver === 'cop')) { o.group.parent?.remove(o.group); g.cars.splice(g.cars.indexOf(o), 1); }
  g.calm(); g.keys.clear(); player.hp = 100;
  if (!player.car || player.car !== mine) {
    if (player.car) { player.car.v = 0; g.toggleCar(); }
    const b = mine;
    Object.assign(b, { x, z, h, v: 0 }); Object.assign(player, { x, z });
    for (const o of g.cars) if (o !== b && Math.hypot(o.x - x, o.z - z) < 8) o.x += 300;
    g.toggleCar();
  }
  put(player.car, { x, z, h }, 0); player.x = x; player.z = z;
}
/** Let traffic and people settle around a new place before the camera rolls. */
function settle(keep, secs = 8) { for (let i = 0; i < secs * 30; i++) { keep?.(); g.step(1 / 30); } keep?.(); g.calm(); }
function clear(ride, from, to, width = 2.2) { // nobody parked right on the rider's line
  for (let s = from; s < to; s += 3) { const p = ride.pose(s); for (const o of g.cars) if (o !== player.car && o.driver !== 'cop' && Math.hypot(o.x - p.x, o.z - p.z) < width + 1) { o.x += 260; o.to = -1; } }
}
const lens = (fov) => { if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } };

// ---- camera moves
/** Point on a smooth curve through `pts`, k = 0..1. */
function curve(pts, k) {
  const n = pts.length - 1, i = Math.min(n - 1, Math.floor(k * n)), t = k * n - i, at = (q) => pts[clamp(q, 0, n)];
  const [a, b, c1, d] = [i > 0 ? at(i - 1) : at(0).map((v, q) => 2 * v - at(1)[q]), at(i), at(i + 1), i + 2 <= n ? at(i + 2) : at(n).map((v, q) => 2 * v - at(n - 1)[q])];
  return b.map((v, q) => 0.5 * (2 * v + (c1[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * c1[q] - d[q]) * t * t + (3 * v - a[q] - 3 * c1[q] + d[q]) * t ** 3));
}
const soft = (k, a = 0.5) => mix(k, ease(k), a); // still moving at the cut, but not mechanical
/** Free camera: position curve, target curve, lens from-to. */
const fly = (P, T, [f0, f1], a) => (t, k) => { const e = soft(k, a); lens(mix(f0, f1, e)); return [...curve(P, e), ...curve(T, e)]; };
/** Camera curves in the rider's frame: right, up, forward. */
const follow = (go, P, T, [f0, f1], a) => (t, k) => { const p = go(t), e = soft(k, a); lens(mix(f0, f1, e)); return [...by(p, ...curve(P, e)), ...by(p, ...curve(T, e))]; };
const orbit = ([x, z], a0, a1, r0, r1, y0, y1, T, L) => { const P = Array.from({ length: 9 }, (_, i) => { const k = i / 8, a = mix(a0, a1, k) * Math.PI / 180, r = mix(r0, r1, k); return [x + Math.cos(a) * r, mix(y0, y1, k), z + Math.sin(a) * r]; }); return fly(P, T, L); };

const extras = []; // other vehicles on a set line: { car, at(t) -> pose, v }
const bundN = () => line(road([-1010, 160], [-1092, -731]), 3), bundS = () => line(road([-1100, -697], [-1010, 160]), 3), century = () => line(road([484, -54], [4, -245]), 3.5);
function ride(path, s0, v, secs, wet = false) {
  const dist = typeof v === 'function' ? v : (t) => v * t;
  g.show(false); g.rainy(wet); g.beacon.visible = false; extras.length = 0;
  mount(...['x', 'z', 'h'].map((q) => path.pose(s0)[q]));
  settle(() => put(player.car, path.pose(s0), 0.01));
  clear(path, s0 + 2, s0 + dist(secs) + 30, 3.5);
  for (const p of g.peds) for (let s = s0 - 6; s < s0 + dist(secs) + 12; s += 2) { const q = path.pose(s); if (Math.hypot(p.x - q.x, p.z - q.z) < 2.6) { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; break; } }
  return (t) => { const p = path.pose(s0 + dist(t)); put(player.car, p, (dist(t + 0.01) - dist(t)) / 0.01); player.car.hp = 100; return p; };
}
function scene(lights = 0) { extras.length = 0; g.rainy(false); g.show(lights > 0); show.value = lights; g.beacon.visible = false; mount(-1040, -180, 0); settle(null, 4); }

/** A bus rolls down the Bund; the rider comes up from behind between it and the camera. */
function busRide(secs) {
  const path = line(road([-1100, -697], [-1010, 160]), 1.5), s0 = 300, v = 7.5, go = ride(path, s0 - 11, (t) => 10.6 * t, secs), bus = g.cars.find((q) => q.kind === 'bus');
  clear(path, s0 - 30, s0 + 90, 7);
  const at = (t) => path.pose(s0 + v * t, 4.4);
  bus.driver = 'none'; put(bus, at(0), v); extras.push({ car: bus, v, at });
  return { go, at };
}
/** Under the river. The mouth is where the game itself puts it: arrive, then ask to go in. */
function tunnelRide(secs) {
  const s0 = 34, v = 14.5;
  extras.length = 0; g.rainy(false); g.show(false); g.beacon.visible = false; mount(-1143, 723.5, 0);
  for (let i = 0; i < 400; i++) { put(player.car, { x: -1143, z: 723.5 }, 0); g.step(1 / 60); }
  g.keys.add('KeyH'); g.step(1 / 60); g.step(1 / 60); g.keys.clear();
  if (!g.tunnel) throw new Error('not in the tunnel');
  return (t) => { const p = inTunnel(s0 + v * t, 2.0); put(player.car, p, v); player.car.hp = 100; return p; };
}
/** Slide along a row of night-market stalls: from and to are [along, out from the counters, height]. */
function market(n, P, T, L, a) {
  scene(); const s = g.street.stalls[n], S = Math.sin(s.r), K = Math.cos(s.r), w = ([x, z, y]) => [s.x + x * K + z * S, y, s.z - x * S + z * K];
  Object.assign(player.car, { x: s.x + S * 40, z: s.z + K * 40 }); const eye = w(P[0]);
  for (let i = 0; i < 90; i++) g.tick(1 / 30, [...eye, s.x, 1.3, s.z]);
  return fly(P.map(w), T.map(w), L, a);
}

// In cutting order. `secs` long; setup() returns the camera for (seconds, 0..1).
export const SHOTS = {
  river: { secs: 5.5, setup() { scene(); return fly([[-960, 2.5, -40], [-770, 7, -110], [-590, 48, -170]], [[-150, 95, -210], [-90, 120, -170], [-20, 165, -120]], [40, 50]); } },
  rider: { secs: 4, setup() { const go = ride(bundN(), 300, (t) => 0.6 * t + 0.8 * t * t, 4); return follow(go, [[1.6, 0.35, 3.5], [2.1, 0.8, 2.4], [2, 1.55, 1.5]], [[0, 0.75, 0.4], [0, 1, 0.3], [0, 1.4, 0]], [38, 38]); } },
  around: { secs: 4.5, setup() { const go = ride(bundS(), 235, 9.5, 4.5); return follow(go, [[1.4, 1.1, 4.6], [-3, 1.3, 3.2], [-4.2, 1.7, -0.8], [-1.6, 2.1, -5]], [[0, 1.2, 0], [0, 1.2, 0], [0, 1.3, 0.6], [0, 1.6, 5]], [44, 52]); } },
  clock: { secs: 3.5, setup() { scene(); return fly([[-1215, 58, -48], [-1206, 78, -62], [-1196, 100, -78]], [[-1100, 74, -96], [-1080, 80, -108], [-1040, 86, -124]], [46, 46]); } },
  bus: { secs: 4.5, setup() { const { go, at } = busRide(4.5); return (t, k) => { go(t); const p = at(t), e = soft(k); lens(mix(40, 46, e)); return [...by(p, ...curve([[-7.4, 1.75, -3.5], [-7, 1.7, 1.5], [-6.4, 1.6, 8]], e)), ...by(p, ...curve([[0, 1.6, -1.5], [0, 1.6, 1.5], [0, 1.6, 2.5]], e))]; }; } },
  crane: { secs: 4.5, setup() { const go = ride(bundS(), 492, 9.5, 4.5); clear(bundS(), 440, 550, 9); return follow(go, [[-0.8, 1.2, -4.2], [-2, 5, -8], [-6, 27, -17]], [[0, 1.5, 6], [0, 2.4, 9], [-8, 9, 42]], [50, 58], 0.8); } },
  bridge: { secs: 4.5, setup() { const go = ride(line([[-1092, -731], [-1086.4, -759.2], [-1057.7, -863.7]], 2.2), 24, 9.5, 4.5); return follow(go, [[-2.4, 0.8, 5], [0.4, 1.6, 7], [2.2, 4.6, 10]], [[0, 1.4, 0], [0, 2.4, -3], [0, 3.6, -8]], [52, 58]); } },
  market: { secs: 5, setup() { return market(5, [[-11.5, 2.9, 1.7], [-3.5, 2.55, 1.62], [4.5, 2.5, 1.58]], [[-7, 0, 1.35], [2, -0.3, 1.3], [10.5, -0.4, 1.3]], [54, 50]); } },
  rain: { secs: 5, setup() { const go = ride(bundN(), 520, 8.5, 5, true); return follow(go, [[2.2, 0.5, 6.5], [1.8, 0.9, 4.4], [1.2, 1.5, 3.2]], [[0, 1, 0], [0, 1.1, 0], [0, 1.3, 0]], [40, 44]); } },
  tunnel: { secs: 4.5, setup() { const go = tunnelRide(4.5); return follow(go, [[-1.2, 0.6, -3.4], [-1.6, 1.5, -4.6], [-1.8, 2.6, -6.4]], [[0.2, 1.1, 8], [0, 1.3, 9], [-0.6, 1.4, 12]], [62, 70]); } },
  pearl: { secs: 4, setup() { scene(); return orbit([-165, -432], 172, 118, 400, 300, 60, 150, [[-165, 175, -432], [-165, 215, -432]], [54, 54]); } },
  century: { secs: 4.5, setup() { const go = ride(century(), 272, 11, 4.5); return follow(go, [[-1.6, 0.7, -3.8], [-0.4, 1.3, -5], [1, 2.6, -7]], [[0.6, 3.4, 14], [0.8, 5, 14], [0.4, 4.6, 14]], [58, 60]); } },
  tower: { secs: 5, setup() { scene(1); return orbit([412, 273], 205, 100, 330, 250, 190, 520, [[412, 270, 240], [412, 420, 240], [412, 520, 255]], [54, 62]); } },
  last: { secs: 7, setup() { scene(1); return fly([[-560, 80, -190], [-790, 40, -165], [-990, 7, -150]], [[-40, 150, -100], [-40, 155, -90], [-50, 165, -80]], [56, 46], 0.7); } },
};

const post = (path, name, body) => fetch(`${HOST}/${path}?name=${name}`, { method: 'POST', body }).then((r) => r.text());
const jpeg = (q) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
const BLUR = 5, SHUTTER = 0.45; // sub-frames blended per frame, and the part of the frame they span
function draw(view, t, secs, dt, a = 1) {
  const eye = view(t, clamp(t / secs)), b = player.car;
  b.x -= Math.sin(b.h) * b.v * dt; b.z -= Math.cos(b.h) * b.v * dt; // the tick rolls it forward again, onto its mark
  for (const o of extras) { const p = o.at(t); put(o.car, { x: p.x - Math.sin(p.h) * o.v * dt, z: p.z - Math.cos(p.h) * o.v * dt, h: p.h }, o.v); }
  g.tick(dt, eye); c.globalAlpha = a; c.drawImage(g.renderer.domElement, 0, 0, W, H); c.globalAlpha = 1;
}
export async function stills(name, n = 3) {
  size(1); const { secs, setup } = SHOTS[name], view = setup(), all = Math.round(secs * 20);
  const want = Array.from({ length: n }, (_, i) => Math.round((all - 1) * i / (n - 1)));
  for (let i = 0; i < 4; i++) draw(view, 0, secs, 1e-4);
  for (let i = 0; i < all; i++) { draw(view, i / 20, secs, 1 / 20); if (want.includes(i)) await post('still', `${name}-${want.indexOf(i)}`, await jpeg(0.85)); }
}
export async function render(name, k = 1.5) {
  size(k); const { secs, setup } = SHOTS[name], view = setup(), all = Math.round(secs * FPS);
  for (let i = 0; i < 4; i++) draw(view, 0, secs, 1e-4); // reflections lag a frame behind a cut
  for (let i = 0; i < all; i++) {
    for (let b = 0; b < BLUR; b++) draw(view, (i + (b / BLUR) * SHUTTER) / FPS, secs, (b ? SHUTTER / BLUR : 1 - SHUTTER * (BLUR - 1) / BLUR) / FPS, 1 / (b + 1));
    await post('frame', name, await jpeg(0.97)); window.filmState = `${name} ${i + 1}/${all}`;
  }
  return post('end', name);
}
