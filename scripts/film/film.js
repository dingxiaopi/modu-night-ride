// Trailer, rendered frame by frame inside the game. See README.md in this folder.
import * as THREE from 'three';
import { show } from '/src/city.ts';
import { actor, climb, smile, victory } from './acting.js';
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
/** Out of the picture; the game then finds it a new place. Trolleybuses and trams keep to their own lines. */
function away(o) { if (o.driver === 'film') o.driver = 'ai'; o.x += 300; o.stuck = 99; if (o.kind !== 'trolley' && o.kind !== 'ding') o.to = -1; }
function clear(ride, from, to, width = 2.2) { // nobody parked right on the rider's line
  for (let s = from; s < to; s += 3) { const p = ride.pose(s); for (const o of g.cars) if (o !== player.car && o.driver !== 'cop' && Math.hypot(o.x - p.x, o.z - p.z) < width + 1) away(o); }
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
  hero.pose = hero.act = null; g.show(false); show.value = 0; g.rainy(wet); g.beacon.visible = false; extras.length = 0;
  mount(...['x', 'z', 'h'].map((q) => path.pose(s0)[q]));
  settle(() => put(player.car, path.pose(s0), 0.01));
  clear(path, s0 + 2, s0 + dist(secs) + 30, 3.5);
  for (const p of g.peds) for (let s = s0 - 6; s < s0 + dist(secs) + 12; s += 2) { const q = path.pose(s); if (Math.hypot(p.x - q.x, p.z - q.z) < 2.6) { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; break; } }
  return (t) => { const p = path.pose(s0 + dist(t)); put(player.car, p, (dist(t + 0.01) - dist(t)) / 0.01); player.car.hp = 100; return p; };
}
function scene(lights = 0) { hero.pose = hero.act = null; extras.length = 0; g.rainy(false); g.show(lights > 0); show.value = lights; g.beacon.visible = false; mount(-1040, -180, 0); settle(null, 4); }

/** A bus rolls down the Bund; the rider comes up from behind between it and the camera. */
function busRide(secs) {
  const path = line(road([-1100, -697], [-1010, 160]), 1.5), s0 = 300, v = 7.5, go = ride(path, s0 - 7.5, (t) => 10.6 * t, secs), bus = g.cars.find((q) => q.kind === 'bus');
  clear(path, s0 - 30, s0 + 90, 7);
  const at = (t) => path.pose(s0 + v * t, 4.4);
  bus.driver = 'film'; put(bus, at(0), v); extras.push({ car: bus, v, at });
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

// ---- the tourist photo: rider at the balustrade, Lujiazui behind him, a passer-by with his phone
const hero = actor(player.m), SPOT = g.street.views.filter((w) => w.x < -900 && w.z > -330 && w.z < 120).map((w) => {
  const gap = (l, x, z) => Math.min(...l.map((q) => Math.hypot((q.x ?? q[0]) - x, (q.z ?? q[1]) - z)));
  return { ...w, room: Math.min(...[0, 2, 4, 6].map((k) => Math.min(gap(g.street.trunks, w.x - Math.sin(w.h) * k, w.z - Math.cos(w.h) * k), gap(g.street.lamps, w.x - Math.sin(w.h) * k, w.z - Math.cos(w.h) * k)))) - Math.abs(w.z + 130) / 90 };
}).sort((a, b) => b.room - a.room)[0];
const ME = { x: SPOT.x - Math.sin(SPOT.h) * 0.35, z: SPOT.z - Math.cos(SPOT.h) * 0.35, h: SPOT.h + Math.PI };
/** Point in front of the posing rider: right of the picture, up, towards the camera. */
const pic = (r, u, f) => [ME.x + Math.cos(ME.h) * r + Math.sin(ME.h) * f, u, ME.z - Math.sin(ME.h) * r + Math.cos(ME.h) * f];
const hand = (t, k = 1) => [Math.sin(t * 1.9) * 0.012 + Math.sin(t * 4.3) * 0.004, Math.sin(t * 2.3 + 1) * 0.01 + Math.sin(t * 5.1) * 0.003].map((q) => q * k); // hand-held sway
const BIKE = { ...(([x, , z]) => ({ x, z }))(pic(-1.75, 0, 0.75)), h: ME.h + 0.5 };
let guest = null;
function pose(lights = 0, taker = false) {
  scene(lights);
  if (player.car) { player.car.v = 0; g.toggleCar(); }
  Object.assign(mine, BIKE, { v: 0, driver: 'none' }); Object.assign(player, ME);
  guest = taker ? g.peds.find((p) => p.m.name === 'f03') ?? g.peds.find((p) => p.m.name[0] === 'f') : null;
  if (guest) { guest.m.carry(false); guest.paired = false; if (guest.mate) guest.mate.paired = false; }
  const [gx, , gz] = pic(0, 0, 2.3), keep = () => {
    Object.assign(mine, BIKE, { v: 0 }); Object.assign(player, ME);
    if (guest) Object.assign(guest, { x: gx, z: gz, h: SPOT.h, still: SPOT.h, act: 'photo', panic: 0, down: 0, cross: null });
  };
  keep(); const eye = [...pic(0, 1.5, 3), ME.x, 1.5, ME.z];
  for (let i = 0; i < 90; i++) { keep(); g.tick(1 / 30, eye); }
  for (const p of g.peds) if (p !== guest) { const dx = p.x - ME.x, dz = p.z - ME.z, f = dx * Math.sin(ME.h) + dz * Math.cos(ME.h), q = dx * Math.cos(ME.h) - dz * Math.sin(ME.h); if (f > -4 && f < 9 && Math.abs(q) < 4) { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; } }
  return keep;
}
const selfie = (t) => { const [a, b] = hand(t); lens(41); return [...pic(0.12 + a, 1.38 + b, 1.95), ...pic(0.1 + a * 2, 1.66 + b * 2, 0)]; };
/** Freezes what is on the canvas. */
const print = () => { const k = document.createElement('canvas'); k.width = W; k.height = H; k.getContext('2d').drawImage(canvas, 0, 0); return k; };
/** The burst of a phone's flash, `t` seconds after it went off. */
const burst = (t) => (t < 0 ? 0 : Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.03) * 7));
const EXPOSURE = g.renderer.toneMappingExposure;
let clock = 0, after = null, rate = null, undo = null; // drawn over the finished frame; how fast the world runs

// In cutting order. `secs` long; setup() returns the camera for (seconds, 0..1).
export const SHOTS = {
  // the tourist photo
  greet: { secs: 3, setup() { const keep = pose(); hero.pose = (a) => victory(a, 1, clock); return (t) => { clock = t; keep(); return selfie(t); }; } },
  photo: { secs: 2.6, setup() {
    const keep = pose(0, true), screen = document.createElement('canvas'); screen.width = 268; screen.height = 584;
    hero.pose = (a) => victory(a, 1, clock);
    // the picture on her phone is what the phone would see
    clock = 0; keep(); lens(48); guest.m.group.visible = false; const see = [...pic(0, 1.55, 2), ...pic(0, 1.5, 0)]; for (let i = 0; i < 3; i++) { guest.x += 50; g.tick(1e-4, see); keep(); }
    const R = g.renderer.domElement, h = R.height * 0.9, w = h * 268 / 584; screen.getContext('2d').drawImage(R, (R.width - w) / 2, (R.height - h) / 2, w, h, 0, 0, 268, 584);
    for (let i = 0; i < 30; i++) { keep(); g.tick(1 / 30, [...pic(0, 1.5, 5), ...pic(0, 1.5, 0)]); }
    let phone; guest.m.group.traverse((o) => { if (o.name === 'phone') phone = o; });
    { const x = screen.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(0, 0, 268, 40); x.fillRect(0, 474, 268, 110); x.fillStyle = '#fff'; x.beginPath(); x.arc(134, 534, 27, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 4; x.beginPath(); x.arc(134, 534, 35, 0, 7); x.stroke(); }
    const map = new THREE.CanvasTexture(screen); map.colorSpace = THREE.SRGBColorSpace;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.069, 0.15).translate(0, 0, 0.0054), new THREE.MeshBasicMaterial({ map })); phone.add(pane);
    after = (x, t) => { const b = burst(t - 1.75); g.renderer.toneMappingExposure = EXPOSURE * (1 + b * 1.4); if (!b) return; const p = phone.getWorldPosition(new THREE.Vector3()).project(camera), X = (p.x + 1) / 2 * W, Y = (1 - p.y) / 2 * H, q = x.createRadialGradient(X, Y - 60, 0, X, Y - 60, 1100); q.addColorStop(0, `rgba(255,255,255,${b})`); q.addColorStop(0.12, `rgba(240,246,255,${b * 0.75})`); q.addColorStop(1, 'rgba(220,232,255,0)'); x.fillStyle = q; x.fillRect(0, 0, W, H); };
    return (t, k) => { clock = 3 + t; keep(); const e = soft(k), [m, n] = hand(t); lens(mix(36, 33, e)); return [...pic(mix(0.68, 0.56, e) + m, 1.68 + n, mix(3.25, 3.0, e)), ...pic(0.14 + m, 1.52 + n, 0.6)]; };
  } },
  order: { secs: 4, setup() {
    const keep = pose(), F = 1.15; let still = null; // the picture is on screen until F
    hero.pose = (a) => { victory(a, 1 - (clock - F - 0.15) / 0.55, 5); if (clock > F + 0.3) smile(a, 1 - clamp((clock - F - 0.9) / 0.6)); };
    rate = (t) => (t < F ? 0.001 : 1);
    after = (x, t) => {
      still ??= print(); if (t > F + 0.28) return;
      const out = ease((t - F) / 0.28), e = ease(t / 0.22) * (1 - out), z = mix(1, 0.8, e) - 0.012 * Math.min(t, F) * e, b = 26 * e;
      if (out < 1) { x.globalAlpha = 1 - out; x.save(); x.filter = 'blur(26px) brightness(.42)'; x.drawImage(still, -60, -34, W + 120, H + 68); x.restore(); x.globalAlpha = out ? 1 - out * out : 1; x.save(); x.translate(W / 2, H / 2 - 8 * e); x.rotate(-0.028 * e); x.scale(z, z);
        x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 60 * e; x.fillStyle = '#f7f5f0'; x.fillRect(-W / 2 - b, -H / 2 - b, W + 2 * b, H + 2 * b + 70 * e); x.shadowBlur = 0; x.drawImage(still, -W / 2, -H / 2); x.restore(); x.globalAlpha = 1; }
      const w = burst(t + 0.04); if (w > 0.01) { x.fillStyle = `rgba(255,255,255,${w})`; x.fillRect(0, 0, W, H); }
    };
    return (t) => { clock = t; keep(); hero.act = t > F + 0.35 ? 'text' : null; if (t < F) return selfie(3); const e = ease((t - F) / 2.8), A = selfie(3 + t - F), [m, n] = hand(t), B = [...pic(-0.3 + m, 1.22 + n, 1.3), ...pic(-0.02 + m, 1.5 + n, 0)]; lens(mix(41, 38, e)); return V(A, B, e); };
  } },
  start: { secs: 2.8, setup() {
    const keep = pose(), stood = hero.read(), at0 = { ...BIKE, h: ME.h - 0.3 }, off = 1.55, fwd = (t) => (t < off ? 0 : 3.1 * (t - off) ** 2), at = (t) => { const s = fwd(t); return { x: at0.x + Math.sin(at0.h) * s, z: at0.z + Math.cos(at0.h) * s, h: at0.h }; };
    Object.assign(mine, at0); player.x = mine.x + 1; player.z = mine.z; g.toggleCar(); void keep;
    hero.pose = (a, how) => { if (how === 'ride') climb(a, 0.12 + clock / 1.15, stood); };
    const p0 = at(0); for (let i = 0; i < 20; i++) { clock = 0; put(mine, p0, 0); g.tick(1 / 30, [...by(p0, 1, 1, 4), p0.x, 0.8, p0.z]); }
    return (t, k) => { clock = t; const p = at(t); put(mine, p, 6.2 * Math.max(0, t - off)); mine.driver = t > 1.1 ? 'player' : 'none'; mine.hp = 100; const e = soft(k), f = Math.min(fwd(t), 3.2); lens(mix(46, 52, e)); return [...by(p0, -1.3, mix(0.42, 0.34, e), mix(3.1, 3.7, e)), ...by(p0, mix(-0.15, 0.1, e), mix(0.85, 0.95, e), f * 0.55)]; };
  } },
  around: { secs: 4.5, setup() { const go = ride(bundS(), 235, 9.5, 4.5); return follow(go, [[1.4, 1.1, 4.6], [-3, 1.3, 3.2], [-4.2, 1.7, -0.8], [-1.6, 2.1, -5]], [[0, 1.2, 0], [0, 1.2, 0], [0, 1.3, 0.6], [0, 1.6, 5]], [44, 52]); } },
  crane: { secs: 5.5, setup() { const go = ride(bundS(), 492, 9.5, 5.5); clear(bundS(), 440, 560, 9); return follow(go, [[-0.8, 1.2, -4.2], [-0.5, 3.4, -7], [1, 15, -12], [3, 34, -14]], [[0, 1.5, 6], [-1.5, 2.4, 9], [-26, 12, 18], [-130, 48, 6]], [50, 56], 0.8); } },
  clock: { secs: 4.5, setup() { scene(); return fly([[-1058, 9, 34], [-1056, 17, 2], [-1060, 38, -44]], [[-1098, 17, 10], [-1100, 33, -34], [-1101, 57, -71]], [50, 42], 0.7); } },
  bus: { secs: 4, setup() { const { go, at } = busRide(4); return (t, k) => { go(t); const p = at(t), e = soft(k); lens(mix(40, 46, e)); return [...by(p, ...curve([[-7.4, 1.75, -3.5], [-7, 1.7, 1.5], [-6.4, 1.6, 8]], e)), ...by(p, ...curve([[0, 1.6, -1.5], [0, 1.6, 1.5], [0, 1.6, 2.5]], e))]; }; } },
  market: { secs: 4.5, setup() { // he waits at the counter, bag in hand
    const cam = market(5, [[-9, 2.7, 1.7], [-3.4, 2.6, 1.62], [2.2, 3.1, 1.55]], [[-5, 0, 1.35], [0.4, 0.2, 1.3], [1.3, 0.7, 1.3]], [54, 44]), s = g.street.stalls[5], S = Math.sin(s.r), K = Math.cos(s.r), w = (x, z) => ({ x: s.x + x * K + z * S, z: s.z - x * S + z * K });
    if (player.car) { player.car.v = 0; g.toggleCar(); } Object.assign(mine, w(-30, 9)); const me = { ...w(0.55, 1.55), h: s.r + Math.PI - 0.25 };
    for (const p of g.peds) { const d = Math.hypot(p.x - me.x, p.z - me.z), front = (p.x - s.x) * S + (p.z - s.z) * K; if (front > 0.9 && d < 3.5) { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; } }
    const crowd = g.peds.filter((p) => Math.hypot(p.x - me.x, p.z - me.z) < 2.2 && (p.x - s.x) * S + (p.z - s.z) * K > 0.9); // he has the counter to himself
    for (const p of crowd) { g.peds.splice(g.peds.indexOf(p), 1); p.m.group.visible = false; } undo = () => g.peds.push(...crowd);
    player.m.carry(true); player.m.lod(2); hero.pose = (a) => smile(a, ease((clock - 2.8) / 0.6));
    return (t, k) => { clock = t; const turn = ease((t - 2.1) / 1.2); Object.assign(player, me, { h: me.h - turn * 2.0 }); return cam(t, k); };
  } },
  rain: { secs: 4.5, setup() { const go = ride(bundN(), 520, 8.5, 4.5, true); return follow(go, [[2.2, 0.5, 6.5], [1.8, 0.9, 4.4], [1.2, 1.5, 3.2]], [[0, 1, 0], [0, 1.1, 0], [0, 1.3, 0]], [40, 44]); } },
  tunnel: { secs: 4, setup() { const go = tunnelRide(4); return follow(go, [[-1.2, 0.6, -3.4], [-1.6, 1.5, -4.6], [-1.8, 2.6, -6.4]], [[0.2, 1.1, 8], [0, 1.3, 9], [-0.6, 1.4, 12]], [62, 70]); } },
  century: { secs: 4.5, setup() { const go = ride(century(), 272, 11, 4.5); return follow(go, [[-1.6, 0.7, -3.8], [-0.4, 1.3, -5], [1, 2.6, -7]], [[0.6, 3.4, 14], [0.8, 5, 14], [0.4, 4.6, 14]], [58, 60]); } },
  tower: { secs: 5, setup() { scene(1); return orbit([412, 273], 205, 100, 330, 250, 190, 520, [[412, 270, 240], [412, 420, 240], [412, 520, 255]], [54, 62]); } },
  last: { secs: 9.5, setup() { // the same place again; then the whole city
    const keep = pose(1); hero.pose = (a) => victory(a, (clock - 0.25) / 0.5, clock);
    after = (x, t) => { const b = burst(t - 1.7); g.renderer.toneMappingExposure = EXPOSURE * (1 + b * 1.1); if (b > 0.01) { x.fillStyle = `rgba(255,255,255,${b * 0.8})`; x.fillRect(0, 0, W, H); } };
    const eye = [pic(0.12, 1.38, 1.95), pic(0.2, 1.6, 3.4), pic(0.4, 2.6, 7), pic(1, 6, 15), pic(1.8, 12, 26)], to = [pic(0.1, 1.66, 0), pic(0.1, 1.85, -2), pic(0.4, 4, -20), pic(1, 9, -60), pic(1.8, 14, -110)];
    return (t) => { clock = t; keep(); const [m, n] = hand(t, 1 - clamp((t - 2) / 2)), q = clamp((t - 1.9) / 7.6), e = q * q * (3 - 2 * q) * 0.85 + q * q * 0.15; lens(mix(41, 56, e)); const E = curve(eye, e), T = curve(to, e); return [E[0], E[1] + n, E[2] + m, T[0], T[1] + n * 2, T[2] + m * 2]; };
  } },
};

export { away, bundN, bundS, century, by, clear, curve, extras, fly, follow, g, lens, line, mix, orbit, player, put, ride, road, scene, soft };

const post = (path, name, body) => fetch(`${HOST}/${path}?name=${name}`, { method: 'POST', body }).then((r) => r.text());
const jpeg = (q) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
const BLUR = 5, SHUTTER = 0.45; // sub-frames blended per frame, and the part of the frame they span
function draw(view, t, secs, dt, a = 1) {
  const eye = view(t, clamp(t / secs)), b = player.car; dt *= rate?.(t) ?? 1;
  if (b) { b.x -= Math.sin(b.h) * b.v * dt; b.z -= Math.cos(b.h) * b.v * dt; } // the tick rolls it forward again, onto its mark
  for (const o of extras) { const p = o.at(t); if (o.car.driver === 'film') put(o.car, p, o.v); else put(o.car, { x: p.x - Math.sin(p.h) * o.v * dt, z: p.z - Math.cos(p.h) * o.v * dt, h: p.h }, o.v); }
  g.tick(dt, eye); c.globalAlpha = a; c.drawImage(g.renderer.domElement, 0, 0, W, H); c.globalAlpha = 1;
}
/** Undoes what one shot set up for itself. */
function clean() { for (const q of g.cars) if (q.driver === 'film') away(q); undo?.(); undo = after = rate = null; hero.pose = hero.act = null; g.renderer.toneMappingExposure = EXPOSURE; player.m.carry(false); player.m.lod(2); }
export async function stills(name, n = 6) {
  size(1); const { secs, setup } = SHOTS[name]; clean(); const view = setup(), all = Math.round(secs * 20);
  const want = Array.from({ length: n }, (_, i) => Math.round((all - 1) * i / (n - 1)));
  for (let i = 0; i < 4; i++) draw(view, 0, secs, 1e-4);
  for (let i = 0; i < all; i++) { draw(view, i / 20, secs, 1 / 20); after?.(c, i / 20); if (want.includes(i)) await post('still', `${name}-${want.indexOf(i)}`, await jpeg(0.85)); }
}
export async function render(name, k = 1.5) {
  size(k); const { secs, setup } = SHOTS[name]; clean(); const view = setup(), all = Math.round(secs * FPS);
  for (let i = 0; i < 4; i++) draw(view, 0, secs, 1e-4); // reflections lag a frame behind a cut
  for (let i = 0; i < all; i++) {
    for (let b = 0; b < BLUR; b++) draw(view, (i + (b / BLUR) * SHUTTER) / FPS, secs, (b ? SHUTTER / BLUR : 1 - SHUTTER * (BLUR - 1) / BLUR) / FPS, 1 / (b + 1));
    after?.(c, i / FPS);
    await post('frame', name, await jpeg(0.97)); window.filmState = `${name} ${i + 1}/${all}`;
  }
  return post('end', name);
}
