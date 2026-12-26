// "One night in Shanghai", 45 seconds in four chapters: the shikumen lanes, Nanjing Road, the Bund, Lujiazui. Streets full of riders, traffic and people.
import { show } from '/src/city.ts';
import { tramLine } from '/src/nanjing.ts';
import { SHOTS, away, bundN, bundS, by, century, clear, curve, extras, fly, follow, g, lens, line, mix, orbit, player, put, ride, road, scene, soft } from './film.js';

const none = (p) => { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; };
const along = (path, x, z) => { let b = 0, d = 1e9; for (let s = 0; s < path.len; s += 1) { const p = path.pose(s, 0), q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; b = s; } } return b; };

/** Vehicles on set lines: [kind, metres along the path, metres right of its middle, speed]. */
function convoy(path, list) {
  for (const [kind, s, off, v] of list) {
    const car = g.cars.find((c) => c !== player.car && c.driver === 'ai' && c.kind === kind); if (!car) continue;
    const at = (t) => path.pose(s + v * t, off); car.driver = 'film'; car.dodge = 0; put(car, at(0), v); extras.push({ car, v, at });
  }
}
/** Sends away everybody else who would drive through the picture. */
const empty = (x, z, r) => { for (const c of g.cars) if (c.driver === 'ai' && Math.hypot(c.x - x, c.z - z) < r) away(c); };

let from = 0; // people already placed in this shot
/** `n` people walking along `way`, `sides` metres to the right (+) or left (-) of it, within `r` of (x, z). */
function people(way, sides, x, z, r, n) {
  const spots = [];
  way.slice(1).forEach((b, k) => { const a = way[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0.5; s < l; s += 1.3) { const q = [mix(a[0], b[0], s / l), mix(a[1], b[1], s / l)]; if (Math.hypot(q[0] - x, q[1] - z) < r) spots.push([k, ...q, -(b[1] - a[1]) / l, (b[0] - a[0]) / l]); } });
  if (!spots.length) return;
  for (let i = 0; i < n && from < g.peds.length; i++) {
    const p = g.peds[from++], [k, sx, sz, nx, nz] = spots[Math.floor((i * 0.618034 % 1) * spots.length)], dir = i % 5 < 3 ? 1 : -1, [lo, hi] = sides[i % sides.length], side = mix(lo, hi, i * 0.377 % 1);
    const q = { x: sx + nx * side, z: sz + nz * side }; if (g.walls.resolve(q, 0.3)) { none(p); continue; }
    if (p.mate) p.paired = p.mate.paired = false;
    Object.assign(p, q, { way, i: dir > 0 ? k + 1 : k, dir, side, h: Math.atan2(nz * dir, -nx * dir), cross: null, still: null, tourist: false, panic: 0, down: 0, jam: 0, act: ['idle', 'idle', 'text', 'idle', 'call'][i % 5] });
  }
}
/** Nobody within reach of a wheel or right against the lens. */
function safe(secs, view) {
  for (const p of g.peds) for (let t = 0; t <= secs; t += 0.15) {
    const e = view?.(t, t / secs); if ((e && Math.hypot(p.x - e[0], p.z - e[2]) < 1.7) || [player.car, ...extras.map((o) => ({ ...o.at(t), kind: o.car.kind }))].some((c) => c && Math.hypot(p.x - c.x, p.z - c.z) < (c.kind === 'ebike' ? 1.7 : 3.2))) { none(p); break; }
  }
}
/** A few seconds for everyone to fall into step, with the vehicles held at their marks. */
function warm(view, secs = 1) { const me = player.car && { x: player.car.x, z: player.car.z, h: player.car.h }, eye = view(0, 0); for (let i = 0; i < secs * 30; i++) { for (const o of extras) put(o.car, o.at(0), o.v); if (me) put(player.car, me, 0.01); g.tick(1 / 30, eye); } }
function roll(secs, view) { safe(secs, view); warm(view); safe(secs, view); return view; }
const begin = () => { from = 0; };

const walks = (await fetch('/map.json').then((r) => r.json())).walks.filter((w) => w.n === '南京东路').map((w) => w.p);
const nanjing = () => line([...walks[0], ...walks[1].slice(1)], 0);
/** A sightseeing tram heading for the Bund, `back` metres short of (x, z). */
function tram(x, z, back, v) {
  const l = tramLine(), path = line([...l, l[0]], 0); let s0 = 0, best = 1e9;
  for (let s = 5; s < path.len - 30; s++) { const p = path.pose(s), d = Math.hypot(p.x - x, p.z - z) + (Math.sin(p.h) < 0.5 ? 1e4 : 0); if (d < best) { best = d; s0 = s; } }
  for (const c of g.cars.filter((q) => q.kind === 'ding').slice(1)) put(c, path.pose((s0 + path.len / 2) % path.len), 0);
  convoy(path, [['ding', s0 - back, 0, v]]); return (t) => path.pose(s0 - back + v * t);
}
/** Puts the rider out of the picture, but near enough for people to stay about. */
const aside = (x, z) => { scene(); Object.assign(player.car, { x, z, v: 0 }); player.x = x; player.z = z; begin(); };
function liner() {
  const long = []; g.scene.traverse((o) => { if (o.isGroup && o.children[0]?.isLOD && o.children[0].levels[1]?.distance === 750) long.push(o); });
  const was = long.map((o) => o.position.clone()); for (let i = 0; i < 10; i++) g.tick(1 / 30, [-1000, 5, -150, -800, 5, -150]);
  return long.find((o, i) => o.position.distanceTo(was[i]) > 0.3);
}
const lane1 = [[-1405, -634.9], [-1372, -635.4], [-1353, -635.6], [-1341, -635.6]], lane2 = [[-1412, -654.8], [-1372, -655.2]], huqiu = [[-1344, -596], [-1344, -676]];
const bund = road([-1100, -697], [-1010, 160]);

Object.assign(SHOTS, {
  // ---- shikumen
  washing: { setup(secs) { const go = ride(line(lane1, 0.35), 5, 5.4, secs); begin(); people(lane1, [[1.5, 1.9], [-1.5, -1.8]], -1375, -635, 26, 9); return roll(secs, follow(go, [[0.5, 5.6, -5.5], [0.2, 3.9, -4.6], [-0.5, 1.7, -4]], [[0, 4.7, 6], [0, 3.2, 8], [0.1, 2.1, 12]], [54, 50])); } },
  chess: { setup(secs) { const go = ride(line([...lane2].reverse(), -0.5), 17, 8.4, secs), cam = fly([[-1412.6, 1.6, -652.6], [-1412.2, 1.5, -653.0]], [[-1404, 1.25, -654.0], [-1403.5, 1.2, -654.2]], [50, 47]); begin(); people(lane2, [[1.5, 1.8], [-1.5, -1.8]], -1386, -655, 14, 6); return roll(secs, (t, k) => { go(t); return cam(t, k); }); } },
  arch: { setup(secs) { const go = ride(line(lane1, 0.35), 43.5, 8, secs), view = (t, k) => { go(t); const e = soft(k); lens(mix(46, 42, e)); return [mix(-1337.5, -1338.6, e), mix(0.9, 1.1, e), mix(-637.6, -638.4, e), mix(-1352, -1350, e), mix(3.0, 2.5, e), -635.6]; }; begin(); people(huqiu, [[-5, -6.4]], -1348, -636, 17, 14); return roll(secs, view); } },
  // ---- Nanjing Road
  nanjing: { setup(secs) { aside(-1120, -330); const at = tram(-1172, -311, 0, 5.4), p0 = at(0); people(walks[0], [[4.2, 8], [-4.2, -8]], -1175, -310, 60, 60);
    return roll(secs, (t, k) => { const p = at(t); lens(mix(40, 50, soft(k))); return [...by(p0, mix(-4.4, -4.0, k), mix(1.3, 1.6, k), mix(25, 22.5, k)), ...by(p, 0.2, mix(2.7, 2.5, k), mix(0, 1, k))]; }); } },
  crowd: { setup(secs) { aside(-1215, -290); const path = nanjing(), s0 = along(path, -1222, -299); people(walks[0], [[1.2, 7], [-1.2, -7]], -1250, -291, 42, 62);
    return roll(secs, (t, k) => { const p = path.pose(s0 + 2.6 * t); lens(52); return [...by(p, 0.4, 1.75, 0), ...by(p, mix(-1.5, 1.2, soft(k)), 3.5, 16)]; }); } },
  over: { setup(secs) { aside(-1150, -318); tram(-1190, -307, 0, 4); people(walks[0], [[2.5, 8], [-2.5, -8]], -1195, -306, 62, 70); return roll(secs, fly([[-1146, 14.5, -316.5], [-1149, 19, -315.8], [-1153, 25, -315]], [[-1190, 6, -307], [-1200, 5, -304.5], [-1212, 3, -301.5]], [54, 56])); } },
  // ---- the Bund
  traffic: { setup(secs) {
    const path = line(bund, 0), s = 300, go = ride(line(bund, 3.1), s - 15, 10, secs); empty(-1085, -400, 170);
    convoy(path, [['ebike', s - 11, 4.6, 10], ['ebike', s - 19, 2.2, 10.2], ['ebike', s - 22, 4.2, 10.1], ['ebike', s - 27, 3.0, 10], ['ebike', s - 33, 4.4, 10.1], ['taxi', s - 27, -0.5, 13], ['my', s - 37, -0.5, 13], ['taxi', s - 47, -0.5, 13], ['bus', s - 48, 2.5, 9.6], ['suv', s - 58, -0.5, 13], ['ev', s - 70, -0.5, 13]]);
    begin(); const c = path.pose(s); people(bund, [[7.4, 9.6]], c.x, c.z, 60, 44);
    return roll(secs, (t, k) => { go(t); const p = path.pose(s + 5.5 * t, -4); lens(mix(42, 48, soft(k))); return [...by(p, 0, mix(1.15, 1.5, k), 0), ...by(p, mix(6.6, 7.6, k), 2.4, -17)]; }); } },
  trolley: { setup(secs) {
    const path = line(bund, 0), s = 332, go = ride(line(bund, 3.6), s - 11.5, 9.2, secs); empty(-1085, -370, 170);
    convoy(path, [['trolley', s, 2.475, 8], ['ebike', s - 14.5, 4.5, 9.2], ['ebike', s - 18, 3.2, 9.3], ['taxi', s - 22, -0.6, 9.4], ['m3', s - 32, -0.6, 9.4], ['ebike', s - 24, 4.4, 9.2], ['bus', s - 46, 2.5, 8.6]]);
    begin(); const c = path.pose(s + 6); people(bund, [[7.4, 9.6]], c.x, c.z, 45, 34); const at = (t) => path.pose(s + 8 * t, 2.475);
    return roll(secs, (t, k) => { go(t); const p = at(t), e = soft(k); lens(mix(48, 52, e)); return [...by(p, ...curve([[-6.4, 1.1, 11], [-6.8, 1.3, 9], [-7.4, 1.6, 5]], e)), ...by(p, ...curve([[0, 3.2, -1], [0, 3.1, -1], [0, 3, -2]], e))]; }); } },
  belfry: { setup() { scene(); return fly([[-1056, 19, -2], [-1057, 26, -16], [-1059, 34, -32]], [[-1100, 34, -36], [-1100.5, 44, -52], [-1101, 53, -66]], [48, 43], 0.6); } },
  bridge: { setup(secs) {
    const raw = road([-1057, -863], [-1100, -697]), path = line(raw, 0), go = ride(line(raw, 3), 33, 9.5, secs), cam = fly([[-1113, 5.2, -838], [-1111, 6.0, -832], [-1108, 7.2, -826]], [[-1068, 11.5, -821], [-1067, 12, -814], [-1064, 13, -808]], [46, 43]); empty(-1070, -810, 90);
    convoy(path, [['ebike', 28, 3.6, 9.5], ['ebike', 23, 2.8, 9.6], ['taxi', 45, 2.2, 9.5], ['ebike', 14, 3.4, 9.5], ['my', 4, 2.2, 9.5]]);
    return (t, k) => { go(t); return cam(t, k); }; } },
  liner: { setup() {
    scene(1); const o = liner(); if (!o) throw new Error('no liner');
    return (t, k) => { const p = { x: o.position.x, z: o.position.z, h: o.rotation.y }, e = soft(k), side = Math.cos(p.h) > 0 ? 1 : -1; lens(mix(50, 56, e)); return [...by(p, ...curve([[side * 78, 5, 190], [side * 84, 9, 172], [side * 96, 20, 150]], e)), ...by(p, ...curve([[0, 22, 40], [0, 26, 25], [-side * 10, 38, 5]], e))]; }; } },
  // ---- Lujiazui
  avenue: { setup(secs) {
    const raw = road([484, -54], [4, -245]), path = line(raw, 0), s = 272, go = ride(century(), s, 10.4, secs), c = path.pose(s + 40); empty(c.x, c.z, 150);
    convoy(path, [['ebike', s + 8, 5.0, 10.2], ['ebike', s + 13, 3.8, 10.4], ['ebike', s + 22, 4.6, 10.2], ['ebike', s - 12, 4.6, 11], ['taxi', s - 9, -0.6, 15.5], ['my', s + 14, -0.6, 13], ['sedan', s - 24, -0.6, 16.5], ['suv', s + 30, -0.6, 12.5], ['ev', s + 4, -4.0, 14.5], ['taxi', s + 40, -4.0, 13], ['bus', s + 52, 3, 8.5]]);
    begin(); people(raw, [[9.6, 11.6], [-9.6, -11.6]], c.x, c.z, 60, 44);
    return roll(secs, follow(go, [[-1.6, 0.9, -4.2], [-0.4, 1.4, -5], [1, 2.4, -6.6]], [[0.4, 3.6, 14], [0.8, 5, 14], [0.4, 5, 14]], [58, 60])); } },
  canyon: { setup(secs) {
    const raw = road([197, -126], [259, 375]), path = line(raw, 0), s = 120, go = ride(line(raw, 3.4), s, 9.5, secs), c = path.pose(s + 30); empty(c.x, c.z, 130);
    convoy(path, [['ebike', s + 7, 4.4, 9.4], ['ebike', s - 9, 4.4, 9.8], ['taxi', s + 12, -0.2, 11.5], ['m3', s - 12, -0.2, 14], ['mpv', s + 34, 1.8, 10], ['sedan', s + 26, -3.2, 12]]);
    begin(); people(raw, [[7.6, 9.4], [-7.6, -9.4]], c.x, c.z, 55, 56);
    return roll(secs, follow(go, [[0.9, 0.9, -4.4], [0.2, 1.2, -5], [-0.6, 1.9, -6.2]], [[-2, 4.8, 12], [-3, 6.4, 12], [-4, 7.4, 12]], [66, 68])); } },
  summit: { setup() { scene(1); return orbit([412, 273], 170, 196, 520, 450, 330, 430, [[400, 400, 230], [402, 415, 230], [405, 430, 235]], [54, 56]); } },
  finale: { setup(secs) { // up from the traffic of the Bund to the river and the whole skyline
    const path = line(bund, 0), s = 492, go = ride(line(bund, 3.2), s, 9.5, secs), c = path.pose(s + 30), north = road([-1010, 160], [-1092, -731]), back = line(north, 0), n = along(back, c.x, c.z); empty(c.x, c.z, 210); g.show(true); show.value = 1;
    convoy(path, [['ebike', s + 6, 4.4, 9.5], ['ebike', s + 11, 3.4, 9.6], ['ebike', s + 19, 4.4, 9.4], ['ebike', s - 8, 4.2, 9.8], ['trolley', s + 36, 2.475, 8], ['taxi', s + 9, -0.4, 11], ['my', s + 27, -0.4, 10.5], ['sedan', s - 10, -0.4, 12], ['taxi', s + 48, -0.4, 10.5], ['suv', s + 16, -3.4, 12]]);
    convoy(back, [['taxi', n - 60, -0.4, 11], ['ebike', n - 45, 4.3, 9], ['ebike', n - 40, 3.6, 9], ['mpv', n - 34, -0.4, 11], ['bus', n - 75, 2.5, 8.5], ['ev', n - 90, -0.4, 11], ['taxi', n - 12, -0.4, 11]]);
    begin(); people(bund, [[7.4, 9.6]], c.x, c.z, 60, 40);
    return roll(secs, follow(go, [[-0.8, 1.3, -4.6], [-0.5, 3.4, -7], [1, 15, -12], [3, 34, -14]], [[0, 1.6, 6], [-1.5, 2.4, 9], [-26, 12, 18], [-130, 48, 6]], [50, 56], 0.8)); } },
});

/** In cutting order: name and seconds. */
export const CUT = [['washing', 3.2], ['chess', 2.4], ['arch', 2.4], ['nanjing', 3.4], ['crowd', 3], ['over', 2.4], ['traffic', 3.6], ['trolley', 2.8], ['belfry', 2.2], ['bridge', 2.8], ['liner', 3], ['avenue', 3.4], ['canyon', 2.8], ['summit', 2.4], ['finale', 5.2]];
for (const [n, s] of CUT) { const o = SHOTS[n], f = o.setup; o.secs = s; o.setup = () => f(s); }
