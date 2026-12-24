// One-minute trailer, rendered frame by frame inside the game. See README.md in this folder.
import { show } from '/src/city.ts';

const W = 1920, H = 1080, FPS = 60, BAR = 2.4, HOST = '/film-out', TITLE = '我在魔都送外卖';
const g = window.game, { player, camera, mission, graph } = g;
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

const hidden = [];
function mount(x, z, h) {
  for (const q of hidden.splice(0)) { q.m.group.visible = true; g.peds.push(q); }
  for (const o of g.cars.filter((q) => q.driver === 'cop')) { o.group.parent?.remove(o.group); g.cars.splice(g.cars.indexOf(o), 1); }
  g.calm(); g.keys.clear(); player.hp = 100;
  if (player.car?.kind !== 'ebike') {
    if (player.car) { player.car.v = 0; g.toggleCar(); }
    const b = g.cars.find((q) => q.kind === 'ebike') ?? g.spawnCar('ebike', x, z, h, 'none');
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
function order(stage, goal, left, food = '蟹粉小笼') {
  const n = graph.nearest(goal[0], goal[1], (q) => q.e.length > 0);
  Object.assign(mission, { stage, node: n, dist: graph.field(n, true), left, total: left, food, pay: 86, street: graph.nodes[n].e.find((e) => e.name)?.name ?? '' });
  g.beacon.position.set(graph.nodes[n].x, 0, graph.nodes[n].z);
}
const lens = (fov) => { if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } };

// ---- lettering
const font = (px, w = 600) => { c.font = `${w} ${px}px "PingFang SC", sans-serif`; };
function text(s, x, y, px, { w = 600, a = 1, color = '#fff', align = 'left', space = 0, blur = 14 } = {}) {
  c.save(); font(px, w); c.globalAlpha = a; c.fillStyle = color; c.textAlign = align; c.letterSpacing = `${space}px`; c.shadowColor = '#000b'; c.shadowBlur = blur; c.fillText(s, x, y); c.restore();
}
const inOut = (t, a, b, f = 0.35) => Math.min(ease((t - a) / f), ease((b - t) / f));
function caption(s, t, a, b) {
  const k = inOut(t, a, b); if (k <= 0) return;
  text(s, 110, H - 116 + (1 - ease((t - a) / 0.5)) * 18, 54, { a: k, space: 2 });
}
function shade(a = 0.5) { const q = c.createLinearGradient(0, H * 0.62, 0, H); q.addColorStop(0, '#04060f00'); q.addColorStop(1, `rgba(4,6,15,${a})`); c.fillStyle = q; c.fillRect(0, H * 0.62, W, H * 0.38); }
const $ = (id) => document.getElementById(id);
function hud(cap) {
  const q = c.createLinearGradient(0, 0, 0, 190); q.addColorStop(0, '#04060fa0'); q.addColorStop(1, '#04060f00'); c.fillStyle = q; c.fillRect(0, 0, W, 190);
  const stars = $('stars').textContent, hot = $('stars').classList.contains('hot');
  text(stars, W - 48, 66, 36, { align: 'right', space: 3, color: hot ? '#ffd23a' : '#ffffff70' });
  text($('money').textContent, W - 48, 112, 40, { align: 'right', color: '#8fe39a', w: 700 });
  text($('done').textContent, W - 48, 144, 21, { align: 'right', a: 0.85 });
  text($('task').textContent, 48, 66, 29);
  text($('speed').textContent, W - 48, H - 60, 44, { align: 'right', w: 700 });
  if (cap) return;
  const m = $('map'); c.save(); c.beginPath(); c.roundRect(48, H - 340, 270, 270, 12); c.clip(); c.drawImage(m, 48, H - 340, 270, 270); c.restore();
  c.strokeStyle = '#000a'; c.lineWidth = 3; c.beginPath(); c.roundRect(48, H - 340, 270, 270, 12); c.stroke();
  text($('street').textContent, 48, H - 30, 24);
}
const toast = (s, t, a, b) => { const k = inOut(t, a, b, 0.2); if (k <= 0) return; c.save(); font(32); const w = c.measureText(s).width + 56; c.globalAlpha = k * 0.72; c.fillStyle = '#000'; c.beginPath(); c.roundRect((W - w) / 2, H - 236, w, 62, 10); c.fill(); c.restore(); text(s, W / 2, H - 194, 32, { a: k, align: 'center' }); };
const black = (a) => { if (a > 0) { c.fillStyle = `rgba(0,0,0,${clamp(a)})`; c.fillRect(0, 0, W, H); } };

// ---- shots: `bars` of 2.4 s each. setup() returns { view(t, k), over(t, k) }; view gives null for the game's own camera.
const bundN = () => line(road([-1010, 160], [-1092, -731]), 3), bundS = () => line(road([-1100, -697], [-1010, 160]), 3);
const LJZ = [-60, 150, -60];
function rideShot(ride, s0, v, opts) {
  const T0 = opts.warm ?? 8; let t0 = 0;
  mount(...Object.values(ride.pose(s0))); 
  const keep = () => put(player.car, ride.pose(s0), 0.01);
  settle(keep, T0); clear(ride, s0 + 2, s0 + 14);
  return (t) => { const vv = typeof v === 'function' ? v(t) : v; if (t0 === 0) t0 = t || 1e-6; const s = s0 + (opts.dist ? opts.dist(t) : vv * t), p = ride.pose(s); put(player.car, p, vv); player.car.hp = 100; return p; };
}
export const SHOTS = {
  open: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; mount(-1040, -180, 0); settle(null, 6);
    return { view: (t, k) => { lens(mix(46, 42, k)); const e = ease(k * 0.9 + 0.05); return [...V([-905, 2.2, -330], [-900, 26, -250], e), ...V([-250, 60, -350], [-60, 120, -120], e)]; },
      over: (t) => { black(1 - t / 1.3); shade(0.35); caption('上海，夜里七点', t, 1.1, 4.4); } };
  } },
  title: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; mount(-1040, -180, 0); settle(null, 3);
    return { view: (t, k) => { lens(50); const e = k; return [...V([-960, 58, 60], [-760, 74, 10], e), ...V([0, 175, -90], [80, 185, -60], e)]; },
      over: (t) => { const k = ease((t - 0.05) / 0.35) * ease((4.8 - t) / 0.3), z = 1 + (1 - ease(t / 0.6)) * 0.08; black(0.28 * k); c.save(); c.translate(W / 2, H * 0.47); c.scale(z, z); text(TITLE, 0, 0, 168, { w: 700, a: k, align: 'center', space: 10, blur: 40 }); c.restore();
        c.fillStyle = `rgba(255,194,26,${k})`; const l = 560 * ease((t - 0.4) / 0.7); c.fillRect(W / 2 - l / 2, H * 0.47 + 48, l, 5); text('一座能骑着电瓶车跑单的上海', W / 2, H * 0.47 + 122, 42, { a: k * ease((t - 0.8) / 0.4), align: 'center', space: 6, w: 500 }); } };
  } },
  rider: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; const ride = bundN(), go = rideShot(ride, 300, (t) => 0.5 + t * 1.4, { dist: (t) => 0.5 * t + 0.7 * t * t });
    return { view: (t, k) => { const p = go(t); lens(40); return [...by(p, mix(2.6, 2.1, k), mix(0.7, 1.3, k), mix(3.6, 1.2, ease(k))), ...by(p, 0, 1.15, 0.1)]; },
      over: (t) => { shade(); caption('一辆电瓶车，一单接一单', t, 0.3, 4.5); } };
  } },
  bund: { bars: 3, setup() {
    g.show(false); g.beacon.visible = true; const ride = bundS(), go = rideShot(ride, 130, 11.4, {}); clear(ride, 132, 225, 4); order('pickup', [-1064, -36], 90); const p0 = ride.pose(130); g.view(p0.h + Math.PI, 0.17);
    for (let i = 0; i < 40; i++) { go(0.001); g.tick(1 / 60); }
    return { view: (t) => { go(t); return null; }, over: (t) => { hud(); toast('接单，取餐，限时送达', t, 0.4, 3.6); } };
  } },
  side: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; const ride = bundS(), go = rideShot(ride, 420, 11, {});
    return { view: (t, k) => { const p = go(t); lens(44); return [...by(p, mix(-7.5, -6.5, k), 1.5, mix(3.5, -1.5, k)), ...by(p, 0, mix(1.7, 2.3, k), mix(1, 1.6, k))]; },
      over: (t) => { shade(); caption('穿过外滩的老房子', t, 0.3, 4.5); } };
  } },
  bridge: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; const ride = line([[-1092, -731], [-1086.4, -759.2], [-1057.7, -863.7]], 2.2), go = rideShot(ride, 16, 10.5, {});
    return { view: (t, k) => { const p = go(t); lens(56); return [...by(p, mix(-2.6, 1.8, ease(k)), mix(3, 1.5, k), mix(6.5, 7.5, k)), ...by(p, 0, 2.6, -4)]; },
      over: (t) => { shade(); caption('骑上外白渡桥', t, 0.3, 4.5); } };
  } },
  chase: { bars: 3, setup() {
    g.show(false); g.beacon.visible = false; const ride = bundS(), go = rideShot(ride, 330, 15, {}); order('drop', [-985, 168], 74);
    const lanes = [[-1.2, 8], [2.4, 12.5], [-1.8, 17], [2.2, 21.5]], cops = lanes.map(() => g.spawnCar('police', 0, 0, 0, 'cop'));
    clear(ride, 300, 460, 6);
    for (const q of g.peds.splice(0)) { q.m.group.visible = false; hidden.push(q); } // no one gets run over in a trailer
    const chase = (t) => { const p = go(t); cops.forEach((o, i) => { const s = 330 + 15 * t - lanes[i][1] + Math.sin(t * 1.1 + i * 2) * 1.6 + t * 0.35; put(o, ride.pose(s, lanes[i][0] + Math.sin(t * 0.9 + i) * 0.5), 15); o.hp = 100; }); return p; };
    for (let i = 0; i < 30; i++) { chase(0.001); g.crime(3, '冲撞警车'); g.tick(1 / 60); }
    return { view: (t, k) => { const p = chase(t); lens(50); return t < 3.6 ? [...by(p, mix(1.9, 2.7, t / 3.6), 1.25, 5.2), ...by(p, -0.6, 1.35, -6)] : [...by(p, -3.4, mix(5.5, 4.2, k), mix(-32, -28, k)), ...by(p, -1, 1, 4)]; },
      over: (t) => { hud(true); toast('冲撞警车，通缉 3 星！', t, 0.15, 3.2); shade(); caption('骑太野，警察真的会追', t, 3.5, 7); } };
  } },
  pearl: { bars: 2, setup() {
    g.show(false); g.beacon.visible = false; const ride = line(road([484, -54], [4, -245]), 3.5), go = rideShot(ride, 262, 11, {});
    return { view: (t, k) => { const p = go(t); lens(58); return [...by(p, mix(-1.6, -0.6, k), mix(0.8, 1.5, k), mix(-4.4, -5.2, k)), ...by(p, 0.8, mix(4.2, 6, k), 14)]; },
      over: (t) => { shade(); caption('过江，去陆家嘴', t, 0.3, 4.5); } };
  } },
  drop: { bars: 1, setup() {
    g.show(false); const ride = line(road([484, -54], [4, -245]), 3.5), near = ride.pose(338), node = graph.nodes[graph.nearest(near.x, near.z, (n) => n.e.length > 0)];
    let goal = 300, best = 1e9, paid = -1; for (let s = 300; s < 380; s++) { const p = ride.pose(s), d = Math.hypot(p.x - node.x, p.z - node.z); if (d < best) { best = d; goal = s; } }
    goal -= Math.sqrt(Math.max(0, 36 - best * best)) + 1.6; // the order completes 6 m out, about 0.4 s into the shot
    const go = rideShot(ride, goal, 4, {}), done = mission.done; order('drop', [node.x, node.z], 73);
      const p0 = ride.pose(goal); g.view(p0.h + Math.PI, 0.17);
    return { view: (t) => { const p = go(t); lens(46); return [...by(p, -3.4, 1.5, 4.2), ...by(p, 0.2, 1.35, 0)]; }, over: (t) => { hud(true); if (paid < 0 && mission.done > done) paid = t; if (paid >= 0) toast($('msg').textContent, t, paid, 3); } };
  } },
  show1: { bars: 1.5, setup() {
    g.show(true); show.value = 0.5; g.beacon.visible = false; mount(-300, -300, 0); settle(null, 3);
    return { view: (t, k) => { lens(52); return [...V([-560, 120, -330], [-500, 150, -230], k), ...V([200, 190, 60], [230, 200, 80], k)]; }, over: (t) => { shade(0.4); caption('整点，整条江亮给你看', t, 0.2, 3.5); } };
  } },
  show2: { bars: 1.5, setup() {
    g.show(true); show.value = 1; g.beacon.visible = false; mount(-300, -300, 0); settle(null, 2);
    return { view: (t, k) => { lens(48); return [...V([130, 250, 640], [-20, 290, 620], k), ...V([400, 300, 160], [350, 310, 130], k)]; }, over: () => {} };
  } },
  end: { bars: 3, setup() {
    g.show(true); show.value = 1; g.beacon.visible = false; mount(-1040, -180, 0); settle(null, 6);
    return { view: (t, k) => { lens(mix(40, 46, ease(k))); return [...V([-985, 5, -150], [-1000, 11, -150], ease(k)), ...V([-60, 165, -70], [-60, 190, -70], ease(k))]; },
      over: (t) => { const k = ease((t - 0.5) / 0.6); black(0.32 * k); text(TITLE, W / 2, H * 0.4, 138, { w: 700, a: k, align: 'center', space: 8, blur: 36 }); text('电脑打开就能玩', W / 2, H * 0.4 + 92, 40, { a: ease((t - 1.1) / 0.5), align: 'center', space: 6, w: 500 });
        text('modu.aibibi.app', W / 2, H * 0.4 + 172, 58, { a: ease((t - 1.5) / 0.5), align: 'center', color: '#ffc21a', w: 700, space: 2 });
        text('地图 © OpenStreetMap contributors (ODbL) · 人物 Microsoft Rocketbox · 材质 Poly Haven', W / 2, H - 44, 20, { a: 0.75 * ease((t - 1.5) / 0.5), align: 'center', w: 400 }); black((t - 6.3) / 0.8); } };
  } },
};

const post = (path, name, body) => fetch(`${HOST}/${path}?name=${name}`, { method: 'POST', body }).then((r) => r.text());
const jpeg = (q) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
function paint(shot, t, k, dt) {
  const v = shot.view(t, k);
  if (v) g.tick(dt, v); else g.tick(dt);
  c.drawImage(g.renderer.domElement, 0, 0, W, H);
  shot.over(t, k);
}
/** `n` stills spread over a shot, stepping coarsely in between. */
export async function stills(name, n = 3) {
  size(1); const s = SHOTS[name], T = s.bars * BAR, shot = s.setup(), all = Math.round(T * 20);
  const want = new Set(Array.from({ length: n }, (_, i) => Math.round((all - 1) * ((i + 0.5) / n))));
  let j = 0;
  for (let i = 0; i < all; i++) { paint(shot, i / 20, i / all, 1 / 20); if (want.has(i)) await post('still', `${name}-${j++}`, await jpeg(0.85)); }
}
export async function render(name, k = 1.5) {
  size(k); const s = SHOTS[name], shot = s.setup(), all = Math.round(s.bars * BAR * FPS);
  for (let i = 0; i < 4; i++) paint(shot, 0, 0, 1e-4); // reflections lag a frame behind a cut
  for (let i = 0; i < all; i++) { paint(shot, i / FPS, i / all, 1 / FPS); await post('frame', name, await jpeg(0.96)); window.filmState = `${name} ${i + 1}/${all}`; }
  return post('end', name);
}
