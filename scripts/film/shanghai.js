// "One delivery, one night in Shanghai": a 45-second cut. Uses the tools and some of the shots of film.js.
import { tramLine } from '/src/nanjing.ts';
import { SHOTS, bundS, by, clear, curve, extras, fly, follow, g, lens, line, mix, player, put, ride, road, scene, soft } from './film.js';

const none = (p) => { p.x += 400; if (p.mate) p.paired = p.mate.paired = false; };
const lane = () => line([[-1405, -634.9], [-1372, -635.4], [-1353, -635.6], [-1341, -635.6]], 0.35);
const walks = (await fetch('/map.json').then((r) => r.json())).walks.filter((w) => w.n === '南京东路');
/** Fills Nanjing Road around `c` with `n` strollers, on both sides of the tram line. */
function stroll(c, n) {
  const legs = walks.flatMap((w) => w.p.slice(1).map((b, k) => ({ way: w.p, k, a: w.p[k], b, l: Math.hypot(b[0] - w.p[k][0], b[1] - w.p[k][1]) }))), spots = [];
  for (const q of legs) for (let s = 1; s < q.l; s += 2.7) { const x = mix(q.a[0], q.b[0], s / q.l), z = mix(q.a[1], q.b[1], s / q.l); if (x < c.x + 9 && x > c.x - 75 && Math.abs(z - c.z) < 60) spots.push([q, x, z]); }
  g.peds.slice(0, n).forEach((p, i) => {
    const [q, x, z] = spots[Math.floor((i * 0.618 % 1) * spots.length)], dir = i % 2 ? 1 : -1, side = (i % 4 < 2 ? 1 : -1) * (4.6 + (i * 0.37 % 1) * 3.2), nx = -(q.b[1] - q.a[1]) / q.l * side, nz = (q.b[0] - q.a[0]) / q.l * side;
    if (p.mate) p.paired = p.mate.paired = false;
    Object.assign(p, { way: q.way, i: dir > 0 ? q.k + 1 : q.k, dir, side, x: x + nx, z: z + nz, h: Math.atan2((q.b[0] - q.a[0]) * dir, (q.b[1] - q.a[1]) * dir), cross: null, still: null, tourist: false, panic: 0, down: 0 });
  });
}
/** The liner under way: two are built, one lies at its berth. */
function liner() {
  const long = []; g.scene.traverse((o) => { if (o.isGroup && o.children[0]?.isLOD && o.children[0].levels[1]?.distance === 750) long.push(o); });
  const was = long.map((o) => o.position.clone()); for (let i = 0; i < 10; i++) g.tick(1 / 30, [-1000, 5, -150, -800, 5, -150]);
  return long.find((o, i) => o.position.distanceTo(was[i]) > 0.3);
}

Object.assign(SHOTS, {
  washing: { secs: 3.2, setup() { const path = lane(), go = ride(path, 5, 5.2, 3.2); return follow(go, [[0.5, 5.6, -5.5], [0.2, 3.9, -4.6], [-0.5, 1.7, -4]], [[0, 4.7, 6], [0, 3.2, 8], [0.1, 2.1, 12]], [54, 50]); } },
  arch: { secs: 2.2, setup() { const path = lane(), go = ride(path, 44.5, 8, 2.2); return (t, k) => { go(t); const e = soft(k); lens(mix(46, 42, e)); return [mix(-1337.5, -1338.6, e), mix(0.7, 0.95, e), mix(-637.6, -638.4, e), mix(-1352, -1350, e), mix(3.0, 2.5, e), -635.6]; }; } },
  nanjing: { secs: 3.4, setup() {
    scene(); const l = tramLine(), path = line([...l, l[0]], 0), tram = g.cars.find((q) => q.kind === 'ding'), other = g.cars.find((q) => q.kind === 'ding' && q !== tram), v = 3.4;
    let s0 = 0, best = 1e9; for (let s = 5; s < path.len - 30; s += 1) { const p = path.pose(s), d = Math.hypot(p.x + 1190, p.z + 306) + (Math.sin(p.h) < 0.5 ? 1e4 : 0); if (d < best) { best = d; s0 = s; } }
    const at = (t) => path.pose(s0 + v * t), hold = path.pose(s0 + 60);
    Object.assign(player.car, { x: hold.x, z: hold.z, h: hold.h, v: 0 }); player.x = hold.x; player.z = hold.z;
    const keep = () => { put(tram, at(0), 0); if (other) { const q = path.pose((s0 + path.len / 2) % path.len); put(other, q, 0); } };
    const eye = (t, k) => { const p = at(t), e = soft(k); lens(mix(40, 46, e)); return [...by(p, ...curve([[-3.6, 1.0, 12], [-3.2, 1.5, 9.6], [-2.6, 2.3, 8.4]], e)), ...by(p, ...curve([[0.4, 2.6, 0], [0.6, 2.8, -2], [0.6, 3.6, -6]], e))]; };
    for (let i = 0; i < 240; i++) { keep(); g.tick(1 / 30, eye(0, 0)); }
    stroll(at(0), 46); for (let i = 0; i < 30; i++) { keep(); g.tick(1 / 30, eye(0, 0)); }
    for (const p of g.peds) for (let t = -1; t < 7; t += 0.4) { const q = at(t); if (Math.hypot(p.x - q.x, p.z - q.z) < 2.3) { none(p); break; } }
    for (const p of g.peds) for (let k = 0; k <= 1; k += 0.1) { const q = eye(k * 3.4, k); if (Math.hypot(p.x - q[0], p.z - q[2]) < 2.2) { none(p); break; } }
    tram.driver = 'none'; extras.push({ car: tram, v, at }); return eye;
  } },
  trolley: { secs: 3.2, setup() {
    const path = line(road([-1100, -697], [-1010, 160]), 1.5), s0 = 330, v = 8, go = ride(path, s0 - 11, (t) => 11 * t, 3.2), bus = g.cars.find((q) => q.kind === 'trolley'), off = 1.65;
    clear(path, s0 - 30, s0 + 90, 7); const at = (t) => path.pose(s0 + v * t, off + 3.2);
    bus.driver = 'none'; put(bus, at(0), v); extras.push({ car: bus, v, at });
    return (t, k) => { go(t); const p = at(t), e = soft(k); lens(mix(48, 52, e)); return [...by(p, ...curve([[-6.4, 1.0, 11], [-6.8, 1.2, 9], [-7.6, 1.5, 4.5]], e)), ...by(p, ...curve([[0, 3.2, -1], [0, 3.1, -1], [0, 3.2, -1.5]], e))]; };
  } },
  bridge: { secs: 3.2, setup() { const path = line(road([-1057, -863], [-1100, -697]), 2), go = ride(path, 33, 9.5, 3.2), cam = fly([[-1104, 5.6, -838], [-1101, 6.6, -829], [-1097, 8.2, -820]], [[-1068, 11.5, -821], [-1067, 12, -814], [-1064, 13, -806]], [50, 47]); clear(path, 20, 90, 4); return (t, k) => { go(t); return cam(t, k); }; } },
  liner: { secs: 3.6, setup() {
    scene(1); const o = liner(); if (!o) throw new Error('no liner');
    return (t, k) => { const p = { x: o.position.x, z: o.position.z, h: o.rotation.y }, e = soft(k), side = Math.cos(p.h) > 0 ? 1 : -1; lens(mix(50, 56, e)); window.linerAt = p; return [...by(p, ...curve([[side * 78, 5, 190], [side * 84, 9, 172], [side * 96, 20, 150]], e)), ...by(p, ...curve([[0, 22, 40], [0, 26, 25], [-side * 10, 38, 5]], e))]; };
  } },
});

/** In cutting order: name and seconds. */
export const CUT = [['washing', 3.2], ['arch', 2.2], ['nanjing', 3.4], ['market', 3.2], ['bridge', 3.2], ['clock', 2.8], ['trolley', 3.2], ['rain', 2.8], ['tunnel', 2], ['century', 3], ['liner', 3.6], ['tower', 3], ['last', 9.4]];
for (const [n, s] of CUT) SHOTS[n].secs = s;
