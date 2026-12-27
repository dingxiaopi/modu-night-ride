// Regression checks for the dev server. Usage is described in AGENTS.md; they drive window.game directly.
import { directions } from '../src/guide.ts';

const G = () => window.game;
const inside = (x, z, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

/** Programs that failed to compile or link. */
export const shaders = () => G().renderer.info.programs.filter((p) => p.diagnostics).map((p) => p.name);

/** Walks the riverside, frightens everyone, and counts pedestrians standing in the water. */
export async function peds() {
  const g = G(), { water } = await (await fetch('/map.json')).json(), v = g.street.views, out = [];
  for (const f of [0.05, 0.25, 0.45, 0.65, 0.85]) {
    const s = v[Math.floor(v.length * f)];
    g.player.x = s.x; g.player.z = s.z;
    let wet = 0;
    for (let i = 0; i < 2400; i++) {
      g.step(1 / 60);
      if (i === 1500) for (const p of g.peds) p.panic = 6;
      if (i % 60 === 0) wet += g.peds.filter((p) => water.some((r) => inside(p.x, p.z, r))).length;
    }
    out.push({ x: Math.round(s.x), z: Math.round(s.z), wet });
  }
  return out;
}

/** 90 simulated seconds of traffic. */
export function traffic() {
  const g = G(), out = [];
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 900; k++) g.step(1 / 60);
    const a = g.cars.filter((c) => c.driver === 'ai');
    out.push({ ai: a.length, stopped: a.filter((c) => c.v < 0.6).length, longStuck: a.filter((c) => c.stuck > 5).length, nan: a.filter((c) => !Number.isFinite(c.x)).length });
  }
  return out;
}

/** 3 simulated minutes at a few busy junctions: people must wait for red traffic, cross, and never get stuck. */
export function crossings() {
  const g = G(), { walkLeft } = g, all = g.street.crossings, out = [];
  for (const f of [0.1, 0.35, 0.6, 0.85]) {
    const at = all[Math.floor(all.length * f)], was = new Map();
    g.player.x = at.x + at.ux * 9; g.player.z = at.z + at.uz * 9;
    let crossed = 0, late = 0, againstLight = 0, maxWait = 0, stepped = 0;
    for (let i = 0; i < 2700; i++) {
      g.step(1 / 60);
      for (const p of g.peds) {
        const q = p.cross, w = was.get(p);
        if (q) maxWait = Math.max(maxWait, q.wait);
        if (w && !q && !p.panic && !p.down) { crossed++; if (!walkLeft(w)) late++; }
        if (q?.go) was.set(p, q.c); else was.delete(p);
        // on a zebra while its traffic has green, without having set off legally
        if (p.panic || p.down || p.still !== null || q?.go || (p.mate && p.paired && !p.leads)) continue; // companions follow whoever they are with
        for (const c of all) {
          const dx = p.x - c.x, dz = p.z - c.z;
          if (Math.abs(dx * c.ux + dz * c.uz) < 1.8 && Math.abs(dz * c.ux - dx * c.uz) < c.half - 0.5) { stepped++; if (!walkLeft(c)) againstLight++; }
        }
      }
    }
    out.push({ x: Math.round(at.x), z: Math.round(at.z), crossed, late, maxWait: +maxWait.toFixed(1), stepped, againstLight, nan: g.peds.filter((p) => !Number.isFinite(p.x)).length });
  }
  return { widest: Math.max(...all.map((c) => c.half * 2)), count: all.length, out };
}

/** Lamp posts must push a vehicle-sized circle away. */
export function posts() {
  const st = G().street, lamps = st.lamps.slice(0, 300);
  const blocked = lamps.filter(([x, z]) => { const p = { x: x + 0.1, z }; return st.posts(p, 0.5) && Math.hypot(p.x - x, p.z - z) > 0.6; }).length;
  return `${blocked}/${lamps.length}`;
}

/** Frame cost with the GPU flushed after each frame (CPU + GPU, in ms), at the start point. */
export async function perf(n = 120) {
  const gl = G().renderer.getContext(), raf = window.requestAnimationFrame, px = new Uint8Array(4), cpu = [], total = [];
  let cb, t = performance.now();
  window.requestAnimationFrame = (f) => { cb = f; return 0; };
  while (!cb) await new Promise((r) => setTimeout(r, 20));
  for (let i = 0; i < n + 40; i++) {
    t += 16.7;
    const s = performance.now(), f = cb;
    f(t);
    const mid = performance.now();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (i >= 40) { cpu.push(mid - s); total.push(performance.now() - s); }
  }
  window.requestAnimationFrame = raf;
  raf(cb);
  const q = (a, p) => +a.sort((x, y) => x - y)[Math.floor(a.length * p)].toFixed(1);
  return { cpu: q(cpu, 0.5), median: q(total, 0.5), p95: q(total, 0.95) };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Get on the delivery bike left at the start or after an arrest. */
function mount() {
  const g = G(), b = !g.player.car && g.cars.find((c) => c.kind === 'ebike' && c.driver === 'none');
  if (b) { g.player.x = b.x + 1; g.player.z = b.z; g.toggleCar(); }
}
/** Follows the GPS field with virtual keys until `stop()` or the time limit. */
function drive(secs, stop) {
  const g = G(), { graph, keys, mission } = g;
  let cur = -1, stuck = 0, target = -1, reverse = 0;
  for (let i = 0; i < secs * 60; i++) {
    if (!g.player.car) { mount(); cur = -1; }
    const s = g.state, d = mission.dist, n = graph.nodes;
    if (target !== mission.node) { target = mission.node; cur = -1; stuck = reverse = 0; }
    if (reverse > 0) {
      // Keep counting time and checking for arrival while backing out.
      g.step(1 / 60);
      if (stop()) break;
      reverse--;
      continue;
    }
    if (g.tunnel) cur = -1;
    else if (cur < 0 || Math.hypot(n[cur].x - s.x, n[cur].z - s.z) > 400) {
      cur = directions(graph, s, mission, s.h, g.walls).first;
    }
    const narrow = (i) => i >= 0 && n[i].e.some((e) => e.w < 6); // no cutting corners in the old lanes
    for (let k = 0; k < 6 && cur >= 0 && Math.hypot(n[cur].x - s.x, n[cur].z - s.z) < (narrow(cur) ? 2.6 : 7); k++) {
      const q = graph.next(cur, d);
      if (q < 0 || n[cur].e.some((e) => e.to === q && e.tunnel)) break;
      if (Math.hypot(n[cur].x - s.x, n[cur].z - s.z) > 1.3 && g.walls.ray(s.x, s.z, n[q].x, n[q].z) < 1) break;
      cur = q;
    }
    const bore = g.tunnel; // under the river: follow the lane
    const aimAt = bore ?? n[cur], off = wrap(Math.atan2(aimAt.x - s.x, aimAt.z - s.z) - s.h);
    keys.clear();
    stuck = Math.abs(s.v) < 0.7 ? stuck + 1 : 0;
    if (stuck > 60) { // back out and try again
      keys.add('KeyS'); keys.add(off > 0 ? 'KeyD' : 'KeyA');
      stuck = 0;
      cur = -1;
      reverse = 50;
      continue;
    }
    if (off > 0.08) keys.add('KeyA');
    if (off < -0.08) keys.add('KeyD');
    let want = Math.abs(off) > 0.6 ? 4 : cur >= 0 && (d[cur] < 25 || (narrow(cur) && Math.hypot(n[cur].x - s.x, n[cur].z - s.z) < 22)) ? 5 : 14;
    // Coast before a junction when carrying a soup or cake. Slamming on
    // the brakes at every turn ruins the delivery on cross-river routes.
    if (mission.stage === 'drop' && (mission.kind === 'soup' || mission.kind === 'cake')) {
      if (cur >= 0) {
        const next = graph.next(cur, d), range = Math.hypot(aimAt.x - s.x, aimAt.z - s.z);
        if (next < 0 || Math.abs(wrap(Math.atan2(n[next].x - aimAt.x, n[next].z - aimAt.z) - s.h)) > .45) {
          want = Math.min(want, Math.max(5, 5 + (range - 7) * .48));
        }
      }
      const fx = Math.sin(s.h), fz = Math.cos(s.h);
      for (const car of g.cars) {
        if (car === g.player.car) continue;
        const x = car.x - s.x, z = car.z - s.z, ahead = x * fx + z * fz;
        if (ahead <= 0 || ahead > 16 || Math.abs(z * fx - x * fz) > 1.7) continue;
        const speed = Math.max(0, car.v * Math.cos(car.h - s.h));
        want = Math.min(want, Math.max(3, speed + (ahead - 5) * .8));
      }
    }
    if (s.v < want) keys.add('KeyW'); else if (s.v > want + 2) keys.add('Space');
    g.step(1 / 60);
    if (stop()) break;
  }
  keys.clear();
}

/** Plays `n` delivery orders. Pedestrians are removed so that accidents do not end the run. */
export function deliveries(n = 6) {
  const g = G(), out = [];
  g.peds.length = 0;
  for (let k = 0; k < n; k++) {
    mount();
    g.take(Math.floor(Math.random() * g.mission.offers.length));
    drive(120, () => g.mission.stage === 'drop');
    if (g.mission.stage !== 'drop') { out.push({ done: false, at: 'pickup', street: g.mission.street, goal: g.mission.node, state: g.state }); continue; }
    const { street, total, done, kind } = g.mission;
    let left = 0, whole = 100, goal = g.mission.node;
    drive(560, () => { if (g.mission.stage === 'drop') ({ left, whole, node: goal } = g.mission); return g.mission.stage === 'pickup'; });
    const delivered = g.mission.done > done;
    out.push({ kind, street, limit: total, left: Math.round(left), whole: Math.round(whole), done: delivered,
      ...(!delivered && { at: 'drop', goal, state: g.state }) });
  }
  return out;
}

/** Gets off beside the balustrade facing both ways, sprints at the river, then rides at it. Nobody may end up in the water. */
export async function river(every = 9) {
  const g = G(), { water } = await (await fetch('/map.json')).json(), wet = (o) => water.some((r) => inside(o.x, o.z, r)), out = { spots: 0, off: 0, run: 0, sail: 0 };
  g.peds.length = 0;
  for (const v of g.street.views.filter((_, i) => i % every === 0)) {
    out.spots++;
    const c = g.cars.find((q) => q.kind === 'ebike' && q.driver !== 'ai'), clear = () => { for (const o of g.cars) if (o !== c && Math.hypot(o.x - v.x, o.z - v.z) < 12) o.x += 200; };
    for (const s of [1, -1]) {
      if (g.player.car) { g.player.car.v = 0; g.toggleCar(); }
      Object.assign(c, { x: v.x, z: v.z, h: v.h + (s * Math.PI) / 2, v: 0, driver: 'none' }); g.player.x = v.x - Math.sin(v.h); g.player.z = v.z - Math.cos(v.h);
      clear(); g.toggleCar(); g.step(1 / 60); if (!g.player.car) continue;
      g.toggleCar(); g.step(1 / 60); if (wet(g.player)) out.off++;
      g.view(v.h + Math.PI, 0.1); g.keys.add('KeyW'); g.keys.add('ShiftLeft'); for (let i = 0; i < 60; i++) g.step(1 / 20); g.keys.clear(); if (wet(g.player)) out.run++;
    }
    Object.assign(c, { x: v.x - Math.sin(v.h) * 3, z: v.z - Math.cos(v.h) * 3, h: v.h, v: 0 }); Object.assign(g.player, { x: c.x, z: c.z }); if (!g.player.car) g.toggleCar();
    if (g.player.car) { g.player.car.v = 23; g.keys.add('KeyW'); for (let i = 0; i < 40; i++) g.step(1 / 20); g.keys.clear(); if (wet(g.player.car)) out.sail++; g.player.car.v = 0; }
  }
  return out;
}

/** Fixed Bund start → Nanjing Rd pickup → No. 9. Keep traffic, use the same
 * keyboard driver and pedestrian policy as deliveries(). Reload before use. */
export async function laneDelivery() {
  const g = G(), { mission, graph } = g;
  if (mission.stage !== 'pickup') throw new Error('Reload /?play before testing');
  const node = graph.nearest(-1093.9, -323.3), drop = graph.nearest(-1405.5, -634.5);
  const length = graph.field(node, true)[drop], price = g.quote('soup', length, drop);
  if (!Number.isFinite(length)) throw new Error('No route to He’an Li');
  mission.offers = [{
    node, drop, length, kind: 'soup', food: '阿婆的馄饨', story: '阿婆的馄饨',
    street: '南京东路', dropStreet: '和安里9号', ...price,
  }];
  const [result] = deliveries(1);
  return { metres: Math.round(length), ...result };
}

/** Sample a moving chase camera at repeatable points. This measures frame
 * cost, not travel time. Run in a fresh /?play tab, then reload. */
export function ridePerf(route = 'bund', rain = false) {
  const routes = {
    bund: [-1083.8, -219.3, -1093, -301.5],
    pudong: [97.4, -205, 165.9, -174],
    lane: [-1344.2, -635.9, -1405.5, -634.5],
  };
  if (!Object.hasOwn(routes, route)) throw new Error('Expected bund, pudong or lane');
  const [x, z, tx, tz] = routes[route], h = Math.atan2(tx - x, tz - z);
  const g = G(), gl = g.renderer.getContext(), pixel = new Uint8Array(4), runs = [];
  if (!g.player.car) g.toggleCar();
  if (g.player.car?.kind !== 'ebike') throw new Error('Reload /?play before testing');
  g.rainy(rain);
  g.show(false);
  try {
    for (let run = 0; run < 3; run++) {
      const times = [];
      for (let i = 0; i < 104; i++) {
        const t = i / 120;
        Object.assign(g.player.car, { x: x + (tx - x) * t, z: z + (tz - z) * t, h, v: 10 });
        g.view(h + Math.PI, .2);
        const start = performance.now();
        g.tick(.0167);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i >= 24) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      runs.push({ route, rain, median: +times[40].toFixed(1), p95: +times[76].toFixed(1) });
    }
    return runs;
  } finally {
    g.rainy(null);
    g.show(null);
  }
}

/** Check the actual paths against the loaded walls, bollards and river.
 * Sampling between points also catches a pole halfway along a segment. */
export async function entrances() {
  const { approaches } = await import('/src/visits.ts');
  const { water } = await (await fetch('/map.json')).json();
  const { graph, walls, street } = G();
  const main = graph.field(graph.nearest(613.7, 528.5), true);
  const failures = [];
  for (const { n, p } of approaches) {
    const anchor = graph.nearest(...p[0]), start = graph.nodes[anchor];
    if (start.x !== p[0][0] || start.z !== p[0][1] || !Number.isFinite(main[anchor])) failures.push([n, 'disconnected']);
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1], [tx, tz] = p[i];
      if (walls.ray(x, z, tx, tz) < 1) failures.push([n, 'wall', i]);
      const steps = Math.ceil(Math.hypot(tx - x, tz - z) * 4);
      for (let k = 0; k <= steps; k++) {
        const point = { x: x + (tx - x) * k / steps, z: z + (tz - z) * k / steps };
        if (street.posts({ ...point }, .45) || walls.resolve({ ...point }, .45) || water.some(r => inside(point.x, point.z, r))) {
          failures.push([n, 'blocked', point]);
          break;
        }
      }
    }
  }
  return failures;
}
