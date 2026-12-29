import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { reflectWithin, buildCity, FOG, FOG_DENSITY, GROUND_LAYER, show, time, twilight } from './city';
import { bakeLamps, drawCarLamps, lampLit, lampShadows, type CarLamp } from './light';
import { Graph, segDist, type CityMap, type P2 } from './nav';
import { firstTextures, grab, onProgress, panorama } from './load';
import { setCarEnvironment } from './cars';
import { signalState, walkLeft, type Crossing } from './street';
import { comment, goodwill, isSoupy, KINDS, PARTS, partsFrom, pickFood, review, terms, type Offer, type OrderKind, type Part } from './orders';
import { Mirror } from './mirror';
import { sharpOutput, steadyScale } from './screen';
import { along, buildTunnel, inTunnel, TUNNEL } from './tunnel';
import { dish } from './stalls';
import { inLilong, LILONG, lilongLanes } from './lilong';
import { NANJING, tramLine, tramNear } from './nanjing';
import { promenadeCrowd } from './promenade';
import { buildBund } from './bund';
import { veil } from './veil';
import { buildRain, rain } from './rain';
import { buildCircuit, circuit, trackPoles } from './trolley';
import { isTouch, touchControls, type Stick } from './touch';
import { createSound } from './sound';
import { fullCast, laterModels, avatars, LIVERIES, restOfCast, loadPeople, makeCar, makePerson, SPECS, type Act, type CarKind } from './models';
import { directions, distance, type Journey } from './guide';
import { crossing } from './river';
import { places, elevated, interior, approaches } from './visits';
import './style.css';

const $ = (id: string) => document.getElementById(id)!;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const params = new URLSearchParams(location.search);

const button = document.getElementById('start') as HTMLButtonElement | null;
if (button) button.disabled = true;
let shown = 0;
function progress(label: string, value: number) {
  if (!button) return;
  shown = Math.min(99, Math.max(shown, Math.floor(value)));
  const text = `${label} ${shown}%`;
  if (button.textContent === text) return;
  button.textContent = text;
  button.style.setProperty('--done', `${shown}%`);
}
function offline(e: unknown): never {
  onProgress(() => {}); // slower requests must not overwrite the retry prompt
  if (button) {
    button.classList.add('retry');
    button.disabled = false;
    button.textContent = '加载失败，点此重试';
    button.onclick = () => location.reload();
  }
  throw e;
}
const fixedView = params.has('cam') || params.has('play');
onProgress(f => progress('加载中', f * 70));
const [map, sky, surfaces] = await Promise.all([
  grab('map.json', 436000).then((b) => JSON.parse(new TextDecoder().decode(b)) as CityMap),
  panorama(), firstTextures(fixedView), loadPeople(fixedView),
]).catch(offline);
/** Buses, trolleybuses, sightseeing trams, liners and washing. */
const later = fixedView ? Promise.resolve() : laterModels().then(() => {});
later.catch((e) => console.warn(e)).then(surfaces.upgrade);
if (fixedView) await restOfCast(); // fixed views and tests want everybody in place

progress('搭建城市', 70);
if (button) await new Promise((r) => setTimeout(r, 30)); // paint before assembling the city

// ---- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true }); // far walls close together must not fight
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.75 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG, FOG_DENSITY);
// Reflections and ambient light come from a photographed night panorama of the Bund.
const environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(sky).texture;
scene.environment = environment;
scene.environmentIntensity = 0.11;
setCarEnvironment(environment);
scene.add(new THREE.HemisphereLight(0x8a9cd8, 0x6a4a30, 0.75));
const moon = new THREE.DirectionalLight(0xa8bcff, 0.45);
moon.position.set(-300, 500, 200);
scene.add(moon);
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 6000);
camera.layers.enable(GROUND_LAYER);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: false, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) }));
composer.setPixelRatio(1); // sized in real pixels by resize()
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.8);
const mainPass = new RenderPass(scene, camera);
composer.addPass(mainPass);
composer.addPass(bloom);
composer.addPass(sharpOutput());
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(Math.round(innerWidth * sharpness.scale), Math.round(innerHeight * sharpness.scale)); // whole pixels, or the buffers are rebuilt every frame
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
const sharpness = steadyScale(Math.min(devicePixelRatio, isTouch ? 1.1 : 1.5), Math.min(devicePixelRatio, isTouch ? 1.5 : 2), resize);
resize();

const quality = $('quality') as HTMLSelectElement;
try { quality.value = localStorage.getItem('modu-quality') ?? 'auto'; } catch {}
if (!quality.value) quality.value = 'auto';
sharpness.quality(quality.value);
quality.onchange = () => {
  sharpness.quality(quality.value);
  try { localStorage.setItem('modu-quality', quality.value); } catch {}
};

const { walls, sunk, street, river, mirror } = buildCity(map, scene), { lamps, signals } = street;

bakeLamps(renderer, lamps, map.buildings);
lampLit(scene);
const shadows = lampShadows(scene, lamps, street.trunks);

// ---- street graph, including the Renmin Road tunnel as a cross-river link
const graph = new Graph(map.roads, map.bounds);
graph.prune(walls);
const PORTALS: { from: P2; to: P2 }[] = [
  { from: [-1153.7, 757.3], to: [613.7, 528.5] },
  { from: [610.9, 518.5], to: [-1143, 723.5] },
  // The real bores are one-way; both mouths work here so GPS never leads to a dead end.
  { from: [-1143, 723.5], to: [613.7, 528.5] },
  { from: [613.7, 528.5], to: [-1143, 723.5] },
];
for (const p of PORTALS.slice(0, 2)) graph.link(graph.nearest(...p.from), graph.nearest(...p.to), 7, true, false, true, '人民路隧道');
// Start from a portal: it is certain to belong to the main network on both banks.
const mainland = graph.field(graph.nearest(...PORTALS[0].to), true);
const visitorGraph = new Graph(approaches, map.bounds, graph);
const visitorReach = visitorGraph.field(graph.nearest(...PORTALS[0].to), true);
const usable = (_: unknown, i: number) => mainland[i] < Infinity;
const wide = (n: { e: { w: number; tunnel: boolean }[] }, i: number) => usable(n, i) && n.e.length > 1 && n.e.some((e) => e.w >= 7 && !e.tunnel);

// ---- actors
interface Car {
  kind: CarKind; x: number; z: number; h: number; v: number; hp: number; driver: 'none' | 'ai' | 'cop' | 'player' | 'film'; // film: scripts/film sets its position every frame
  group: THREE.Group; siren: THREE.Mesh[]; brake: THREE.Object3D | null; wheels: THREE.Object3D[]; pv: number; ph: number; steer: number; spin: number; from: number; to: number; stuck: number; off: number; dodge: number; rest: number;
  wired?: boolean; leg: number; // where on the trolley circuit it is, -1 for everyone else
  mate: ReturnType<typeof makePerson> | null; // whoever rides this scooter in the traffic
}
/** Where a pedestrian is heading: vertex `i` of `way`, walked in direction `dir`, `side` metres off the line. */
interface Route { way: P2[]; i: number; dir: number; side: number }
interface Ped extends Route { jam: number; x: number; z: number; h: number; speed: number; panic: number; down: number; cross: { c: Crossing; sign: number; l: number; go: boolean; wait: number; then: Route } | null; phase: number; tourist: boolean; still: number | null; act: Act; mate: Ped | null; leads: boolean; paired: boolean; late: number; now: number; bag?: boolean; m: ReturnType<typeof makePerson> }
const cars: Car[] = [], peds: Ped[] = [];
const big = (c: { kind: CarKind }) => c.kind === 'bus' || c.kind === 'trolley';

function spawnCar(kind: CarKind, x: number, z: number, h: number, driver: Car['driver'], livery = 0) {
  const c: Car = { kind, x, z, h, v: 0, hp: 100, driver, from: -1, to: -1, stuck: 0, off: 0, dodge: 0, rest: 0, pv: 0, ph: h, steer: 0, spin: 0, leg: -1, mate: null, ...makeCar(kind, livery) };
  if (kind === 'ebike' && driver === 'ai') { c.mate = makePerson('rider', LIVERIES[livery % LIVERIES.length].helmet); scene.add(c.mate.group); reflectWithin(c.mate.group, 32); c.mate.ride(0.2); }
  lampLit(c.group);
  scene.add(c.group); if (driver === 'ai') reflectWithin(c.group, kind === 'ebike' ? 45 : 90);
  cars.push(c);
  return c;
}
const removeCar = (c: Car) => { scene.remove(c.group); if (c.mate) scene.remove(c.mate.group); cars.splice(cars.indexOf(c), 1); };

const start = graph.nodes[graph.nearest(-1040, -180, wide)];
const player = { x: start.x, z: start.z, h: Math.PI / 2, car: null as Car | null, m: makePerson('player'), hp: 100 };
lampLit(player.m.group);
scene.add(player.m.group);
// progress survives a reload
const SAVE = 'modu-night-ride', saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE) ?? '{}') as { money?: number; done?: number; rating?: number; parts?: unknown }; } catch { return {}; } })();
let walking = 0, shake = 0, streak = 0, rating = Number.isFinite(saved.rating) ? clamp(saved.rating!, 1, 5) : 4.5;
const parts = partsFrom(saved.parts), STOCK = { ...SPECS.ebike };
/** Fit the parts bought so far. */
function tune() { Object.assign(SPECS.ebike, { top: STOCK.top + parts.motor * 2.5, acc: STOCK.acc + parts.motor * 1.8, turn: STOCK.turn + parts.tyres * 0.22 }); }
tune();
let money = Number.isFinite(saved.money) ? saved.money! : 200, wanted = 0, unseen = 0, bust = 0, crimeCooldown = 0, portalArmed = true, portalAt = 0, playing = false;

const me = () => player.car ?? player;
const distMe = (o: { x: number; z: number }) => Math.hypot(o.x - me().x, o.z - me().z);

/** Nobody ends up in the river, whatever pushed them: back to the last dry spot. Bridges count as dry. */
const dryAt = new WeakMap<object, P2>();
function ashore(o: { x: number; z: number; v?: number }) {
  const was = dryAt.get(o);
  if (!sunk(o.x, o.z)) { if (was) { was[0] = o.x; was[1] = o.z; } else dryAt.set(o, [o.x, o.z]); return; }
  if (was && Math.hypot(was[0] - o.x, was[1] - o.z) < 30) { o.x = was[0]; o.z = was[1]; }
  else { const n = graph.nodes[graph.nearest(o.x, o.z, usable)]; o.x = n.x; o.z = n.z; }
  if (o.v !== undefined) o.v *= 0.2;
}
/** Random drivable node in a ring around the player, on the same bank. */
function nodeNear(min: number, max: number) {
  for (let k = 0; k < 400; k++) {
    const i = Math.floor(Math.random() * graph.nodes.length), n = graph.nodes[i];
    const d = distMe(n);
    if (d > min && d < max && wide(n, i)) return i;
  }
  return -1;
}
/** Extra room a bus needs over a pair of cars, centre to centre. */
const long = (a: Car, b: Car) => Math.max(0, (SPECS[a.kind].len + SPECS[b.kind].len) / 2 - 5.2);
function placeOnRoad(c: Car, i: number) {
  const n = graph.nodes[i], out = n.e.filter((e) => e.legal && !e.tunnel);
  if (!out.length || (big(c) && out.some((e) => e.w < 9))) return false;
  const e = out[Math.floor(Math.random() * out.length)], t = graph.nodes[e.to];
  if (cars.some((o) => o !== c && Math.hypot(o.x - n.x, o.z - n.z) < 9 + long(c, o))) return false;
  Object.assign(c, { x: n.x, z: n.z, h: Math.atan2(t.x - n.x, t.z - n.z), v: 6, from: i, to: e.to, stuck: 0, dodge: 0, off: laneOffset(e.w, c.kind) });
  return true;
}
/** Cars take the middle of their half of the road, scooters hug the kerb. */
const laneOffset = (w: number, kind: CarKind) => (kind === 'ebike' ? Math.max(1, w / 2 - 0.75) : w < 6 ? 0.8 : w / 4);

const OFF_MAP = -9000, waiting = (c: Car) => c.x <= OFF_MAP + 400;
const TRAFFIC = 38, SCOOTERS = 12, BUSES = 4, TROLLEYS = 4, PEDS = 72;
for (let i = 0; i < TRAFFIC; i++) {
  const c = spawnCar((['taxi', 'taxi', 'sedan', 'sedan', 'suv', 'ev', 'mpv', 'suv', 'm3', 'my', 'my'] as const)[i % 11], 0, 0, 0, 'ai');
  for (let k = 0; k < 20; k++) { const n = nodeNear(15, 380); if (n >= 0 && placeOnRoad(c, n)) break; }
}
for (let i = 0; i < BUSES; i++) {
  const c = spawnCar('bus', 0, 0, 0, 'ai');
  for (let k = 0; k < 40; k++) { const n = nodeNear(40, 380); if (n >= 0 && placeOnRoad(c, n)) break; }
}
buildCircuit(graph, scene, street, walls, (w) => laneOffset(w, 'trolley'), (x, z) => sunk(x, z) || map.roads.some((r) => r.p.some((b, i) => i > 0 && segDist(x, z, r.p[i - 1], b) < r.w / 2 + 0.3)));
/** Puts a trolleybus on its circuit at leg `i`, if there is room. */
function placeOnWire(c: Car, i: number) {
  const a = graph.nodes[circuit[i]], next = circuit[(i + 1) % circuit.length], b = graph.nodes[next], e = a.e.find((q) => q.to === next)!, h = Math.atan2(b.x - a.x, b.z - a.z), off = laneOffset(e.w, c.kind), x = a.x - Math.cos(h) * off, z = a.z + Math.sin(h) * off;
  if (cars.some((o) => o !== c && Math.hypot(o.x - x, o.z - z) < 9 + long(c, o))) return false;
  Object.assign(c, { x, z, h, v: 5, from: circuit[i], to: next, leg: i, stuck: 0, dodge: 0, off });
  return true;
}
/** Back on the wire somewhere the player cannot see it happen. */
function returnToWire(c: Car) { for (let k = 0; k < 60; k++) { const i = Math.floor(Math.random() * circuit.length); if (distMe(graph.nodes[circuit[i]]) > 170 && placeOnWire(c, i)) return true; } return false; }
for (let i = 0; circuit.length && i < TROLLEYS; i++) { const c = spawnCar('trolley', 0, 0, 0, 'ai'); for (let k = 0; k < 20 && !placeOnWire(c, (Math.floor(((i + 0.3) * circuit.length) / TROLLEYS) + k) % circuit.length); k++); }
for (let i = 0; tramLine().length && i < 2; i++) { const c = spawnCar('ding', 0, 0, 0, 'ai'), l = tramLine(), k = Math.floor((i + 0.22) * l.length / 2), a = l[k], b = l[(k + 2) % l.length]; Object.assign(c, { x: a[0], z: a[1], h: Math.atan2(b[0] - a[0], b[1] - a[1]), leg: k }); }
for (let i = 0; i < SCOOTERS; i++) {
  const c = spawnCar('ebike', 0, 0, 0, 'ai', i + 1);
  for (let k = 0; k < 20; k++) { const n = nodeNear(15, 260); if (n >= 0 && placeOnRoad(c, n)) break; }
}

if (!fixedView) { // until their models are here these wait off the map, or the player would run into something invisible
  const rails = cars.filter((c) => big(c) || c.kind === 'ding');
  rails.forEach((c, i) => Object.assign(c, { x: OFF_MAP - i * 40, z: OFF_MAP, v: 0, driver: 'none' }));
  later.then(() => {
    const line = tramLine(), free = line.map((_, k) => k).filter((k) => k < line.length - 2 && distMe({ x: line[k][0], z: line[k][1] }) > 120);
    for (const [i, c] of rails.entries()) if (c.kind === 'trolley') { if (returnToWire(c)) c.driver = 'ai'; else c.x = OFF_MAP + 40 * (i + 1); }
    for (const c of rails) if (c.kind === 'bus') for (let k = 0; k < 40; k++) { const n = nodeNear(150, 400); if (n >= 0 && placeOnRoad(c, n)) { c.driver = 'ai'; break; } }
    rails.filter((c) => c.kind === 'ding').forEach((c, i) => { const k = free[Math.floor((i + 0.22) * free.length / 2)], a = line[k], b = line[k + 2]; if (a) Object.assign(c, { x: a[0], z: a[1], h: Math.atan2(b[0] - a[0], b[1] - a[1]), leg: k, driver: 'ai' }); });
  }, () => {});
}

const promenade = map.walks.filter((w) => w.n === NANJING); // crowded, and people leave the middle to the trams
const pedWays = [...lilongLanes().flatMap((w) => [{ p: w.p, o: 1.1 }]), ...map.walks.filter((w) => w.k !== 'steps' && w.n !== NANJING).map((w) => ({ p: w.p, o: 0.7 })), ...Array.from({ length: 8 }, (_, k) => promenade.map((w) => ({ p: w.p, o: 4.9 + (k % 4) * 0.9 }))).flat(),
  ...map.roads.filter((r) => r.w >= 7 && !r.b).map((r) => ({ p: r.p, o: r.w / 2 + 2.9 }))].filter((w) => w.p.length > 1);
const wet = (x: number, z: number) => map.water.some((r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
});
/** On a carriageway. With `pad`, also on small streets or right at the kerb: fine to cross, not to stand on. */
const onRoad = (x: number, z: number, pad = 0) =>
  street.roadsAt(x, z).some(({ a, b, r }) => (pad > 0 || r >= 3.5) && segDist(x, z, a, b) < r + pad);
const waysAt = new Map<string, typeof pedWays>();
for (const w of pedWays) for (const q of w.p) { const k = String(q), l = waysAt.get(k); if (l) l.push(w); else waysAt.set(k, [w]); }
/** On dual carriageways the pavement line of one half can land in the lanes of the other. Such stretches are not for walking. */
const laneCache = new Map<P2[], Map<number, boolean>>();
function inLanes(way: P2[], k: number, side: number) {
  let m = laneCache.get(way);
  if (!m) laneCache.set(way, (m = new Map()));
  const key = k * 2 + (side > 0 ? 1 : 0), hit = m.get(key);
  if (hit !== undefined) return hit;
  const [a, b] = [way[k], way[k + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  const at = (t: number) => ({ x: a[0] + ux * l * t - uz * side, z: a[1] + uz * l * t + ux * side });
  // the short links inside a junction can lie wholly on the carriageway: those are crossed on the zebra or not at all
  const bad = [0.1, 0.5, 0.9].every((t) => { const p = at(t); return onRoad(p.x, p.z); }) || [0.25, 0.5, 0.75].some((t) => {
    const x = a[0] + ux * l * t - uz * side, z = a[1] + uz * l * t + ux * side;
    return street.roadsAt(x, z).some(({ a: c, b: d, r }) => {
      if (r < 3.5) return false;
      const n = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
      return Math.abs(((d[0] - c[0]) * ux + (d[1] - c[1]) * uz) / n) > 0.75 && segDist(x, z, c, d) < r - 0.2;
    });
  });
  m.set(key, bad);
  return bad;
}
/** Next vertex; at the end of a way carry on along the street that continues it. Null at a dead end. */
function onward(r: Route, strict = true): Route | null {
  if (r.way[r.i + r.dir]) return strict && inLanes(r.way, Math.min(r.i, r.i + r.dir), r.side) ? null : { ...r, i: r.i + r.dir };
  const e = r.way[r.i], a = r.way[r.i - r.dir], l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1;
  let best: Route | null = null, most = 0.5;
  for (const w of waysAt.get(String(e)) ?? []) {
    if (w.p === r.way) continue;
    const k = w.p.findIndex((q) => q[0] === e[0] && q[1] === e[1]);
    for (const dir of [1, -1]) {
      const b = w.p[k + dir];
      if (!b) continue;
      const dot = ((b[0] - e[0]) * (e[0] - a[0]) + (b[1] - e[1]) * (e[1] - a[1])) / (l * (Math.hypot(b[0] - e[0], b[1] - e[1]) || 1));
      if (dot > most && !(strict && inLanes(w.p, Math.min(k, k + dir), Math.sign(r.side * r.dir) * dir * w.o))) { most = dot; best = { way: w.p, i: k + dir, dir, side: Math.sign(r.side * r.dir) * dir * w.o }; }
    }
  }
  return best;
}
function pedTarget(r: Route): P2 {
  const a = r.way[r.i - r.dir], b = r.way[r.i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = r.side * r.dir;
  const nx = (-(b[1] - a[1]) / l) * side, nz = ((b[0] - a[0]) / l) * side;
  return wet(b[0] + nx, b[1] + nz) ? [b[0] - nx, b[1] - nz] : [b[0] + nx, b[1] + nz]; // keep to the landward side of the path
}
const turnBack = (p: Route) => { p.dir *= -1; p.i += p.dir; };
/** Reaching a kerb with a zebra ahead: plan the crossing, or turn back if the walk does not continue beyond it. */
function meetCrossing(p: Ped, tx: number, tz: number) {
  const d = Math.hypot(tx - p.x, tz - p.z) || 1, stand = 0.5 + (Math.abs(p.phase) % 1) * 1.1; // people do not all stop on one spot
  for (const c of street.crossingsAt(p.x, p.z)) {
    const dx = p.x - c.x, dz = p.z - c.z;
    if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
    const l = dx * c.ux + dz * c.uz, s = dz * c.ux - dx * c.uz, toward = ((tz - p.z) * c.ux - (tx - p.x) * c.uz) / d, sign = Math.sign(toward);
    if (Math.abs(toward) < 0.6 || Math.abs(l) > 5.5 || s * sign > -c.half || s * sign < -c.half - stand) continue;
    let then: Route | null = { way: p.way, i: p.i, dir: p.dir, side: p.side };
    for (let k = 0; then && k < 8; k++) {
      const [x, z] = pedTarget(then);
      if (((z - c.z) * c.ux - (x - c.x) * c.uz) * sign > c.half) break;
      then = k < 7 ? onward(then, false) : null;
    }
    if (then) p.cross = { c, sign, l: clamp(l, -1.3, 1.3), go: false, wait: 0, then };
    else turnBack(p);
    return;
  }
}
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const dry = (x: number, z: number) => { const q = { x, z }; walls.resolve(q, 0.35); return Math.hypot(q.x - x, q.z - z) < 0.05 && !wet(x, z); };
const pairs = (p: Ped) => !!p.mate && p.paired && p.mate.paired;
/** Sends the companion along, `x`/`z` away from `p`. */
function join(p: Ped, x: number, z: number, h: number, still: number | null, act: Act) {
  const o = p.mate!;
  Object.assign(o, { x, z, h, still, act, way: p.way, i: p.i, dir: p.dir, side: p.side, panic: 0, down: 0, cross: null, jam: 0, paired: true });
  p.paired = true;
}
function placePed(p: Ped, min: number, max: number, alone = false) {
  if (p.mate) p.paired = p.mate.paired = false;
  // a companion comes along unless the player could see them vanish
  const both = !alone && p.leads && !!p.mate && (distMe(p.mate) > 60 || min < 20);
  p.still = p.cross = null;
  p.act = 'idle';
  if (p.tourist) for (let k = 0; k < 60; k++) { // sightseers line the balustrade when the river is close
    const v = street.views[Math.floor(Math.random() * street.views.length)], d = Math.hypot(v.x - me().x, v.z - me().z);
    if (d < min * 0.4 || d > max || peds.some((o) => o !== p && o.still !== null && Math.hypot(o.x - v.x, o.z - v.z) < 1.4)) continue;
    const fx = Math.sin(v.h), fz = Math.cos(v.h), h = v.h + rnd(-0.5, 0.5);
    Object.assign(p, { x: v.x, z: v.z, h, still: h, panic: 0, down: 0, act: pick(['look', 'look', 'text', 'photo', 'photo', 'call'] as const) });
    if (!both) return;
    if (Math.random() < 0.45) { // one poses with the skyline behind, the other takes the picture
      const x = v.x - fx * 2.3, z = v.z - fz * 2.3;
      if (!dry(x, z)) continue;
      Object.assign(p, { h: v.h + Math.PI, still: v.h + Math.PI, act: 'pose' });
      join(p, x, z, v.h, v.h, 'photo');
    } else {
      const x = v.x + fz * 1.05 - fx * 0.15, z = v.z - fx * 1.05 - fz * 0.15, a = Math.atan2(x - v.x, z - v.z);
      if (!dry(x, z) || peds.some((o) => o !== p && o !== p.mate && o.still !== null && Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
      Object.assign(p, { h: a, still: a, act: 'talk' });
      join(p, x, z, a + Math.PI, a + Math.PI, 'listen');
    }
    return;
  }
  const stand = !alone && Math.random() < 0.3;
  for (let k = 0; k < 300; k++) {
    const w = pick(pedWays), i = Math.floor(Math.random() * (w.p.length - 1)), a = w.p[i], b = w.p[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = l > 12 ? rnd(0.25, 0.75) : 0, side = Math.random() < 0.5 ? w.o : -w.o;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, x = a[0] + (b[0] - a[0]) * t + nx * side, z = a[1] + (b[1] - a[1]) * t + nz * side, d = Math.hypot(x - me().x, z - me().z);
    if (d < min || d > max || wet(x, z) || onRoad(x, z) || inLanes(w.p, i, side)) continue;
    const dir = Math.random() < 0.5 ? 1 : -1, along = Math.atan2((b[0] - a[0]) * dir, (b[1] - a[1]) * dir);
    if (stand && k < 150) { // waiting, on the phone or chatting at the edge of the pavement
      if (!dry(x, z) || onRoad(x, z, 0.6)) continue;
      const h = Math.atan2(-nx * side, -nz * side) + rnd(-0.7, 0.7);
      Object.assign(p, { x, z, h, still: h, way: w.p, i: i + 1, dir: 1, side, panic: 0, down: 0, act: pick(['text', 'text', 'call', 'look'] as const) });
      if (both) {
        const x2 = x + Math.sin(along) * 1.05, z2 = z + Math.cos(along) * 1.05;
        if (!dry(x2, z2) || onRoad(x2, z2, 0.6)) continue;
        Object.assign(p, { h: along, still: along, act: 'talk' });
        join(p, x2, z2, along + Math.PI, along + Math.PI, 'listen');
      }
      return;
    }
    Object.assign(p, { x, z, h: along, way: w.p, i: dir > 0 ? i + 1 : i, dir, side, panic: 0, down: 0, act: both || alone ? 'idle' : pick(['idle', 'idle', 'idle', 'idle', 'text', 'call'] as const) });
    if (both) join(p, x + Math.cos(along) * 0.7, z - Math.sin(along) * 0.7, along, null, 'idle');
    return;
  }
}
// In every twelve: a pair and two singles by the river, a pair and six singles in the streets.
for (let i = 0; i < PEDS; i++) {
  const k = i % 12, m = makePerson('civilian');
  const p: Ped = { tourist: k < 4, still: null, cross: null, jam: 0, now: 0, act: 'idle', mate: k === 1 || k === 5 ? peds[i - 1] : null, leads: k === 0 || k === 4, paired: false, late: 0, x: 0, z: 0, h: 0, way: [[0, 0], [1, 1]], i: 1, dir: 1, speed: m.pace * rnd(0.92, 1.1), panic: 0, down: 0, side: 1, phase: rnd(1, 6), m };
  if (p.mate) p.mate.mate = p;
  p.bag = Math.random() < 0.3; m.carry(p.bag);
  scene.add(m.group); reflectWithin(m.group, 32);
  peds.push(p);
}
for (const p of peds) if (p.leads || !p.mate) placePed(p, 5, 170);
for (const p of peds) if (p.mate && !p.paired) placePed(p, 5, 170);

// ---- input
const keys = new Set<string>();
let yaw = -Math.PI / 2, pitch = 0.2, lastLook = -9;
function press(code: string) {
  if (!playing) return;
  audio();
  if (shiftOpen) { if (code === 'Escape' || code === 'KeyB') toggleShift(); return; }
  if (mini.classList.contains('big')) { if (code === 'Escape' || code === 'KeyM') toggleMap(false); return; }
  if (visit >= 0) {
    if (code === 'KeyG' || code === 'Escape') leaveVisit();
    else keys.add(code);
    return;
  }
  if (code === 'KeyB' && !shopOpen && !photo) { toggleShift(); return; }
  if (code === 'KeyU' && !photo) { toggleShop(); return; }
  if (shopOpen) { if (code === 'Escape') toggleShop(false); return; }
  if (code === 'KeyG' && !photo) { enterVisit(); return; }
  if (code === 'KeyT') { skyMode = (skyMode + 1) % 4; say(['随夜班变化','清晨','黄昏','深夜'][skyMode],2); return; }
  if (code === 'KeyP') { togglePhoto(); return; }
  if (photo) { // the camera has the keys now
    keys.add(code);
    if (code === 'Enter') photo.snap = true;
    if (code === 'Escape') togglePhoto();
    if (code !== 'KeyL' && code !== 'KeyN' && code !== 'KeyR') return;
  }
  keys.add(code);
  if (/^Digit[123]$/.test(code)) take(+code[5] - 1);
  if (code === 'KeyE' || code === 'KeyF') toggleCar();
  if (code === 'KeyH') horn();
  if (code === 'KeyR') toggleRain();
  if (code === 'KeyL') { // watch the light show whenever you like
    const on = showing();
    showUntil = on ? -1 : time.value + 180; showSkip = on ? slotNow() : -1;
    if (on) say('灯光秀已关闭', 1.5);
  }
  if (code === 'KeyN' && sound) say(sound.mute() ? '已静音' : '声音已打开', 1.5);
  if (code === 'KeyM' && !photo) toggleMap(true);
  if (code === 'Tab') changeStop();
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !playing && $('help')) help(false);
  if (e.code === 'Tab' && playing && stops.length) e.preventDefault();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) press(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('mousemove', (e) => {
  if (!playing || isTouch || (document.pointerLockElement !== renderer.domElement && !e.buttons)) return;
  if (visit >= 0) { visitLook(e.movementX, e.movementY); return; }
  if (photo) { photo.yaw -= e.movementX * 0.0018; photo.pitch = clamp(photo.pitch - e.movementY * 0.0018, -1.5, 1.5); return; }
  yaw -= e.movementX * 0.0026;
  pitch = clamp(pitch + e.movementY * 0.002, -0.35, 1.2);
  lastLook = time.value;
});
renderer.domElement.addEventListener('click', () => { if (playing && !isTouch) void Promise.resolve(renderer.domElement.requestPointerLock()).catch(() => {}); });
let stick: Stick = { f: 0, s: 0, reset() {} };
function resetControls() {
  keys.clear();
  stick.reset();
}
addEventListener('blur', resetControls);
document.addEventListener('visibilitychange', resetControls);
function begin() {
  if (isTouch) stick = touchControls({ press, release: (c) => keys.delete(c), look(dx, dy) { if (visit >= 0) { visitLook(dx*2,dy*2); return; } yaw -= dx * 0.006; pitch = clamp(pitch + dy * 0.004, -0.35, 1.2); lastLook = time.value; } });
}
$('offers').addEventListener('click', (e) => {
  const li = (e.target as Element).closest('li');
  if (li) { take([...li.parentElement!.children].indexOf(li)); if (isTouch) $('task').classList.add('compact'); }
});
$('headline').onclick = () => {
  if (mission.stage === 'pickup') $('task').classList.toggle('compact');
  else changeStop();
};
function help(open: boolean) {
  $('help').hidden = !open;
  $('helpBtn').setAttribute('aria-expanded', String(open));
  $(open ? 'back' : 'helpBtn').focus();
}
$('helpBtn').onclick = () => help(true);
$('back').onclick = () => help(false);
let transition = 0;
const openingPosition = new THREE.Vector3(), openingAngle = new THREE.Quaternion();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
$('start').addEventListener('click', () => {
  openingPosition.copy(camera.position); openingAngle.copy(camera.quaternion);
  transition = reduced.matches ? 0 : 1;
  playing = true; begin(); $('intro').remove(); audio();
  say(isTouch ? '点「上下车」骑车，点左上角换单' : '按 E 骑车，跟随黄线取餐　·　1 / 2 / 3 换单', 5);
});
const down = (...c: string[]) => c.some((k) => keys.has(k));

// ---- photo mode: the job and the police wait while a free camera flies about
let photo: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number; snap: boolean } | null = null;
function togglePhoto() {
  if (!photo && wanted) { say('被通缉时没空拍照', 2); return; }
  resetControls();
  if (photo) { photo = null; camera.fov = 62; camera.updateProjectionMatrix(); }
  else {
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    photo = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: e.y, pitch: e.x, fov: 50, snap: false };
    if (player.car) player.car.v = 0;
  }
  document.body.classList.toggle('photo', !!photo);
  beacon.visible = !photo;
}
function flyCamera(p: NonNullable<typeof photo>, dt: number) {
  const f = +down('KeyW', 'ArrowUp') - +down('KeyS', 'ArrowDown'), s = +down('KeyD', 'ArrowRight') - +down('KeyA', 'ArrowLeft'), u = +down('KeyE', 'Space') - +down('KeyQ');
  const sp = (down('ShiftLeft', 'ShiftRight') ? 90 : 14) * dt, c = Math.cos(p.pitch);
  p.x = clamp(p.x + (-Math.sin(p.yaw) * c * f + Math.cos(p.yaw) * s) * sp, map.bounds.minX, map.bounds.maxX);
  p.z = clamp(p.z + (-Math.cos(p.yaw) * c * f - Math.sin(p.yaw) * s) * sp, map.bounds.minZ, map.bounds.maxZ);
  p.y = clamp(p.y + (Math.sin(p.pitch) * f + u) * sp, 0.4, 700);
  camera.position.set(p.x, p.y, p.z); camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
  if (Math.abs(camera.fov - p.fov) > 0.01) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
}
addEventListener('wheel', (e) => { if (photo) photo.fov = clamp(photo.fov * Math.exp(e.deltaY * 0.001), 12, 90); }, { passive: true });
/** Save the frame just drawn. The map licence asks for the credit to stay on the picture. */
function snap() {
  const src = renderer.domElement, c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = src.width; c.height = src.height; g.drawImage(src, 0, 0);
  const k = c.height / 900, d = new Date(), two = (n: number) => String(n).padStart(2, '0');
  g.fillStyle = '#fffc'; g.shadowColor = '#000'; g.shadowBlur = 5 * k;
  g.font = `600 ${22 * k}px "PingFang SC", "Microsoft YaHei", sans-serif`; g.fillText('我在魔都送外卖', 26 * k, c.height - 24 * k);
  g.font = `${11 * k}px "PingFang SC", "Microsoft YaHei", sans-serif`; g.textAlign = 'right'; g.fillText($('credit').textContent!, c.width - 26 * k, c.height - 24 * k);
  c.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = `我在魔都送外卖-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.jpg`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/jpeg', 0.94);
  document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash');
}

// ---- sound
let sound: ReturnType<typeof createSound> | null = null;
const audio = () => { sound ??= createSound(); };
document.addEventListener('visibilitychange', () => sound?.pause(document.hidden));
const CUSTOM_HOUSE: P2 = map.buildings.find((b) => b.n === '上海海关')?.p[0] ?? [-1114, -85];
/** Toot: people right in front jump aside. */
function horn() {
  const c = player.car;
  if (!c) return;
  sound?.horn(c.kind === 'ebike');
  for (const p of peds) {
    const dx = p.x - c.x, dz = p.z - c.z, f = dx * Math.sin(c.h) + dz * Math.cos(c.h);
    if (f > 0 && f < 15 && Math.abs(dx * Math.cos(c.h) - dz * Math.sin(c.h)) < 3) p.panic = Math.max(p.panic, 1.3);
  }
}

// ---- weather: dry to begin with, then a shower every so often; R calls one up or sends it away
const weather = buildRain(scene, time);
let raining = false, weatherLeft = 300 + Math.random() * 240, rainForced: boolean | null = null;
const wetRoad = () => rain.value > 0.4 && !tube;
function updateWeather(dt: number) {
  if (playing && (weatherLeft -= dt) < 0) { raining = !raining; weatherLeft = raining ? 150 + Math.random() * 120 : 360 + Math.random() * 300; if (raining) say('下雨了，路滑慢行。雨天每单加价 25%', 5); }
  const on = rainForced ?? (params.has('rain') || raining);
  rain.value = clamp(rain.value + (on ? dt : -dt) / (params.has('rain') ? 0.01 : 7), 0, 1);
  weather.umbrellas(peds.map((p, i) => (i % 5 < 3 && !p.down && !p.panic && p.m.group.visible && distMe(p) < 170 ? p : null)), !!tube);
}
function toggleRain() { raining = !raining; weatherLeft = raining ? 240 : 420; say(raining ? '下雨了，路滑慢行。雨天每单加价 25%' : '雨停了', 3); }

// ---- messages and crime
let msgUntil = 0;
// ---- light show: four minutes on the hour and half hour by the real clock, or on demand with L
let showUntil = -1, showSkip = -1, showWas = false, showForced: boolean | null = null;
const slotNow = () => Math.floor(Date.now() / 1800000), showing = () => time.value < showUntil || (Date.now() % 1800000 < 240000 && showSkip !== slotNow());
const beams = scene.getObjectByName('beams');
function updateShow(dt: number) {
  const on = showForced ?? (params.has('show') || (showing() && !shot));
  if (on && !showWas && playing) say('陆家嘴灯光秀开始了，去江边看看吧', 5);
  showWas = on;
  show.value = clamp(show.value + (on ? dt : -dt) / 3, 0, 1);
  if (beams) beams.visible = show.value > 0;
}
function say(t: string, secs = 4) { $('msg').textContent = t; msgUntil = time.value + secs; }
function crime(level: number, why: string) {
  if (crimeCooldown > 0 && level <= wanted) return;
  const next = clamp(Math.max(level, wanted + (crimeCooldown > 0 ? 0 : 1)), 0, 5);
  crimeCooldown = 5;
  unseen = 0;
  if (next > wanted) say(`${why}，通缉 ${next} 星！`);
  wanted = next;
}

function toggleCar() {
  if (player.car) {
    const c = player.car;
    if (Math.abs(c.v) > 8) return say('车速太快，先减速', 1.5);
    c.driver = 'none';
    player.car = null;
    // off on the left, else on the right, else behind or in front: never through a railing or a wall
    const w = SPECS[c.kind].r + 0.7, l = SPECS[c.kind].len / 2 + 0.6, at = ([s, f]: number[]) => ({ x: c.x + Math.cos(c.h) * s + Math.sin(c.h) * f, z: c.z - Math.sin(c.h) * s + Math.cos(c.h) * f });
    const room = (q: { x: number; z: number }) => walls.ray(c.x, c.z, q.x, q.z) === 1 && !sunk(q.x, q.z) && !walls.resolve({ ...q }, 0.35);
    Object.assign(player, [[w, 0], [-w, 0], [0, -l], [0, l]].map(at).find(room) ?? { x: c.x, z: c.z });
    player.h = c.h;
    walls.resolve(player, 0.35);
    street.posts(player, 0.25);
    return;
  }
  const near = cars.filter((c) => Math.hypot(c.x - player.x, c.z - player.z) < 4.2 + (big(c) ? 2.5 : 0)).sort((a, b) => distMe(a) - distMe(b))[0];
  if (!near) return;
  if (near.driver === 'ai') crime(1, '当街抢车');
  if (near.driver === 'cop') crime(3, '抢夺警车');
  if (near.driver !== 'none') {
    const p = peds.filter((q) => !q.tourist && !q.down).reduce((a, b) => (distMe(a) > distMe(b) ? a : b)); // the evicted driver runs off
    placePed(p, 0, 400, true);
    Object.assign(p, { x: near.x + Math.cos(near.h) * 1.8, z: near.z - Math.sin(near.h) * 1.8, panic: 9 });
  }
  near.driver = 'player';
  near.v *= 0.3;
  player.car = near;
  yaw = near.h + Math.PI;
  say(SPECS[near.kind].label, 1.5);
}

// ---- delivery missions
const mission = { stage: 'pickup' as 'pickup' | 'drop', node: -1, left: 0, total: 0, pay: 0, food: '', street: '', kind: 'plain' as OrderKind, whole: 100, offers: [] as Offer[], taken: 0, done: Number.isFinite(saved.done) ? saved.done! : 0, dist: new Float64Array() };
const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 60, 32, 1, true).translate(0, 30, 0), new THREE.ShaderMaterial({
  transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying float y, d, f; void main(){ y = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); d = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz); vec3 n = normalMatrix * normal; f = dot(normalize(n.xz), normalize(p.xz)); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying float y, d, f; void main(){ gl_FragColor = vec4(vec3(1., .6, .1) * pow(1. - y, 3.) * pow(abs(f), 3.) * mix(.16, .8, smoothstep(8., 110., d)), 1.); }', // soft-edged and faint up close, a clear marker from afar
}));
{ // where to stop: a ring breathing on the road
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time },
    vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 u; uniform float time; void main(){ float r = length(u) * 7., p = fract(time * .5), w = fwidth(r); float a = smoothstep(.16 + w, .1, abs(r - 6.)) + .5 * (1. - p) * smoothstep(.3 + w, 0., abs(r - 6. * p)) + .1 * smoothstep(6., 0., r); gl_FragColor = vec4(vec3(1., .56, .08) * a * .8, 1.); }' }));
  ring.renderOrder = -12.8; ring.layers.set(GROUND_LAYER);
  beacon.add(ring);
}
scene.add(beacon);
/** The nearest bit of pavement: not in the road, the river or a wall. */
function kerbside(n: (typeof graph.nodes)[number], room = 0.8) {
  const e = n.e.find((q) => !q.tunnel) ?? n.e[0], b = graph.nodes[e.to], l = Math.hypot(b.x - n.x, b.z - n.z) || 1;
  for (const out of [...(e.w < 6 ? [e.w / 2 - 0.6] : []), e.w / 2 + 1.3, e.w / 2 + 2.4, e.w / 2 + 4]) for (const on of [4, 9, 0, 14, 19]) for (const s of [1, -1]) {
    if (on > l + 4) continue;
    const p = { x: n.x + ((b.x - n.x) / l) * on - ((b.z - n.z) / l) * s * out, z: n.z + ((b.z - n.z) / l) * on + ((b.x - n.x) / l) * s * out };
    if (!(onRoad(p.x, p.z) || wet(p.x, p.z) || walls.resolve({ ...p }, 0.5) || street.posts({ ...p }, 0.5) || !street.clear(p.x, p.z, room))) return p;
  }
  return null;
}
/** Puts the player on the pavement near `n`, the scooter beside the kerb. */
function setDown(n: (typeof graph.nodes)[number]) {
  const p = kerbside(n, 3) ?? kerbside(n) ?? { x: n.x, z: n.z }, l = Math.hypot(n.x - p.x, n.z - p.z) || 1, ux = (n.x - p.x) / l, uz = (n.z - p.z) / l, side = { x: p.x - uz * 1.7, z: p.z + ux * 1.7 };
  Object.assign(player, { car: null, x: p.x, z: p.z, h: Math.atan2(ux, uz) });
  walls.resolve(side, 0.5); street.posts(side, 0.5);
  spawnCar('ebike', side.x, side.z, Math.atan2(-uz, ux), 'none');
}
/** Whoever is waiting at the kerb: the shop's runner with the bag, then the customer. The last one strolls off home. */
const greeters = [0, 1].map(() => { const m = makePerson('civilian'); scene.add(m.group); reflectWithin(m.group, 32); m.group.visible = false; return { m, x: 0, z: 0, h: 0, leaving: 0, here: false }; });
function meet(node: number) {
  const n = graph.nodes[node], [now, old] = [greeters.shift()!, greeters[0]];
  greeters.push(now);
  if (old.here) old.leaving = 7;
  now.leaving = 0;
  const p = kerbside(n);
  now.here = !!p;
  if (p) Object.assign(now, p, { h: Math.atan2(n.x - p.x, n.z - p.z) });
}
const camDist = (o: { x: number; z: number }) => Math.hypot(o.x - camera.position.x, o.z - camera.position.z);
function updateGreeters(dt: number) {
  for (const q of greeters) {
    const d = Math.hypot(q.x - me().x, q.z - me().z);
    q.m.group.visible = q.here && d < 160;
    q.m.lod(camDist(q));
    if (!q.m.group.visible) { if (q.leaving) q.here = false; continue; }
    if (q.leaving) {
      q.leaving -= dt; if (q.leaving <= 0) { q.here = false; continue; }
      if (q.leaving < 5.5) { q.x += Math.sin(q.h) * 1.3 * dt; q.z += Math.cos(q.h) * 1.3 * dt; walls.resolve(q, 0.3); }
      if (q.leaving < 5.7 && q.leaving > 5.4) q.h = wrap(q.h + Math.PI * Math.min(1, dt / 0.3));
      q.m.move(q.leaving < 5.5 ? 1.3 : 0, dt);
    } else {
      q.h += wrap(Math.atan2(me().x - q.x, me().z - q.z) - q.h) * Math.min(1, dt * 3);
      q.m.move(0, dt);
      if (d < 60) q.m.hold(-0.42 + Math.sin(time.value * 7) * 0.16, 1.98, 0.12); // over here!
    }
    q.m.group.position.set(q.x, 0, q.z); q.m.group.rotation.set(0, q.h, 0);
  }
}
/** Cooks and customers for the night-market stalls nearest the player. */
const crew = Array.from({ length: 10 }, (_, i) => { const m = makePerson('civilian', undefined, i % 2 ? undefined : ['m08', 'f04', 'm01', 'f05', 'm07'][i >> 1]); scene.add(m.group); reflectWithin(m.group, 32); m.group.visible = false; return m; });
const crewSlots = crew.map((_, i) => ({ get m() { return crew[i]; }, set m(v) { crew[i] = v; } }));
const posts: number[] = [-1, -1, -1, -1, -1]; // the stall each cook and customer keep to; they only move on once it is out of the running
function updateStalls(dt: number, eye: { x: number; z: number }) {
  const near = street.stalls.map((s, i) => ({ s, i, d: Math.hypot(s.x - eye.x, s.z - eye.z) })).filter((q) => q.d < 75).sort((a, b) => a.d - b.d).slice(0, 5);
  posts.forEach((i, k) => { if (!near.some((q) => q.i === i)) posts[k] = -1; });
  for (const q of near) if (!posts.includes(q.i)) posts[posts.indexOf(-1)] = q.i;
  crew.forEach((m, k) => {
    const q = near.find((o) => o.i === posts[k >> 1]), cook = k % 2 === 0;
    m.group.visible = !!q && (cook || q.i % 3 > 0);
    if (!q || !m.group.visible) return;
    const { s, i } = q, x = cook ? -0.45 : i % 2 ? 0.35 : -0.5, z = cook ? -0.42 : 1.15, S = Math.sin(s.r), K = Math.cos(s.r);
    m.group.position.set(s.x + x * K + z * S, 0, s.z - x * S + z * K);
    m.group.rotation.set(0, s.r + (cook ? 0 : Math.PI) + Math.sin(time.value * 0.21 + i) * 0.15, 0);
    m.lod(camDist(m.group.position));
    m.move(0, dt);
    if (cook && q.d < 45) m.hold(-0.12 + Math.sin(time.value * 5 + i) * 0.09, 1.08, 0.44 + Math.cos(time.value * 5 + i) * 0.06); // stirring the wok
  });
}
const streetAt = (i: number) => graph.nodes[i].e.find((e) => e.name && !e.tunnel)?.name ?? '小路';
/** Nodes within lo..hi metres of driving, given a distance field. */
const within = (reach: Float64Array, lo: number, hi: number) => graph.nodes.map((_, k) => k).filter((k) => wide(graph.nodes[k], k) && reach[k] > lo && reach[k] < hi);
const oneOf = (a: number[]) => a[Math.floor(Math.random() * a.length)];
/** Junctions with a night-market stall close by, and the stalls there. */
const market = new Map<number, number[]>();
street.stalls.forEach((s, i) => { const n = graph.nearest(s.x, s.z, usable); if (n >= 0 && Math.hypot(graph.nodes[n].x - s.x, graph.nodes[n].z - s.z) < 30) market.set(n, [...(market.get(n) ?? []), i]); });
const BROTH = ['砂锅馄饨', '桂花酒酿'];
/** Junctions inside the old lanes: some orders go right to a stone gate. */
const doorsteps = graph.nodes.flatMap((n, i) => (inLilong(n.x, n.z) && usable(n, i) && n.e.some((e) => e.name === LILONG) ? [i] : []));
let tube: { from: P2; to: P2; hidden: THREE.Object3D[]; cars: Map<Car, number> } | null = null;
// Allow time to dismount and walk the last stretch in the lanes.
function quote(kind: OrderKind, length: number, drop: number) {
  const price = terms(kind, length);
  if (doorsteps.includes(drop)) price.limit += 12;
  return price;
}
/** Three jobs to choose from. Distances are measured by road, so a trip never turns into an endless detour. */
function makeOffers() {
  const [x, z] = tube?.to ?? [me().x, me().z];
  const origin = graph.nearest(x, z, usable);
  const local = graph.field(origin, false);
  const near = within(local, 70, 320), list: Offer[] = [];
  if (!near.length) near.push(...within(local, 40, 3000));
  if (!near.length) near.push(origin);
  const booths = near.filter((n) => market.has(n));
  const special: OrderKind[] = ['batch', 'cake', 'far', 'soup', 'rush'];
  const kinds: OrderKind[] = ['plain', Math.random() < 0.5 ? 'rush' : 'soup', special[mission.done % special.length]];
  for (const wish of kinds) {
    const node = booths.length && Math.random() < 0.5 ? oneOf(booths) : oneOf(near), reach = graph.field(node, true);
    let kind = wish, fits = within(reach, KINDS[kind].lo, KINDS[kind].hi);
    if (!fits.length) { kind = 'plain'; fits = within(reach, 300, 2500); }
    if (!fits.length) continue;
    const homes = doorsteps.filter((n) => reach[n] > KINDS[kind].lo && reach[n] < KINDS[kind].hi && n !== node), drop = homes.length && Math.random() < 0.35 ? oneOf(homes) : oneOf(fits);
    if (kind === 'batch') {
      // One pickup, three distinct addresses on the same bank. Price and
      // deadline are fixed before the rider chooses a different stop order.
      const route = [drop]; let length = reach[drop];
      while (route.length < 3) {
        const field = graph.field(route[route.length - 1], false);
        const choices = within(field, 160, 480).filter(i => i !== node && !route.includes(i));
        if (!choices.length) break;
        const to = oneOf(choices); route.push(to); length += field[to];
      }
      if (route.length === 3) {
        list.push({ kind, route, food: '三份夜宵', node, street: streetAt(node), drop, dropStreet: streetAt(drop) + '等3站', length, ...quote(kind, length, drop) });
        continue;
      }
      kind = 'plain';
    }
    const sold = (market.get(node) ?? []).map(dish).filter((f) => BROTH.includes(f) === isSoupy(kind));
    list.push({ kind, food: sold.length && kind !== 'cake' ? `夜市${sold[Math.floor(Math.random() * sold.length)]}` : pickFood(kind), node, street: streetAt(node), drop, dropStreet: streetAt(drop), length: reach[drop], ...quote(kind, reach[drop], drop) });
  }
  const offer = list[2];
  if (offer && !offer.route && offer.kind !== 'cake') {
    const { node, kind } = offer;
    const story = kind === 'far' ? '加班餐' : kind === 'soup' ? '阿婆的馄饨' : '灯光秀夜宵';
    const drop = kind === 'far' ? graph.nearest(412, 273, wide)
      : kind === 'soup' ? graph.nearest(-1405, -634, usable) : graph.nearest(-1050, -250, wide);
    const length = graph.field(node, true)[drop];
    if (length > 230 && length < 4700) Object.assign(offer, { story, food: story, drop, length,
      dropStreet: kind === 'far' ? '上海中心附近' : kind === 'soup' ? '和安里9号' : '外滩', ...quote(kind, length, drop) });
  }
  return list;
}
function aim(stage: 'pickup' | 'drop', node: number) {
  pin = null;
  Object.assign(mission, { stage, node, dist: graph.field(node, true), street: streetAt(node) });
  beacon.position.set(graph.nodes[node].x, 0, graph.nodes[node].z);
  meet(node);
}
let preview: Journey[] = [], pin: (Journey & { attraction: number; arrived: boolean }) | null = null;
const stops: number[] = [];
/** Head for the pickup of offer `i`; the choice stays open until the food is in the box. */
function take(i: number) {
  const o = mission.offers[i];
  if (!o || mission.stage !== 'pickup') return;
  Object.assign(mission, { taken: i, kind: o.kind, food: o.food, whole: 100 });
  aim('pickup', o.node);
  preview = (o.route ?? [o.drop]).map(node => ({ node, dist: graph.field(node, true) }));
}
function nextOrder() {
  stops.length = 0; preview = [];
  $('task').classList.toggle('compact', isTouch);
  mission.stage = 'pickup';
  for (let k = 0; k < 5 && !(mission.offers = makeOffers()).length; k++);
  take(0);
}
// Stage the rider and scooter clear of the two lamp posts at the Bund.
Object.assign(player, { x: -1061.16, z: -186.13, h: -2.07 });
spawnCar('ebike', -1059.70, -187.25, 2.82, 'none');
nextOrder();
function refreshStops() {
  preview = stops.map(node => ({ node, dist: graph.field(node, true) }));
}
function changeStop() {
  if (mission.stage !== 'drop' || !stops.length || tube) return;
  stops.push(mission.node); aim('drop', stops.shift()!); refreshStops();
  say('先送到' + mission.street + '，倒计时继续', 2);
}
/** Jolts slop the soup about. */
function spill(amount: number) {
  if (mission.stage !== 'drop' || !isSoupy(mission.kind) || amount <= 0) return;
  mission.whole = Math.max(0, mission.whole - amount * (1 - parts.box * 0.22));
  if (mission.whole > 0) return;
  rating = review(rating, 1); streak = 0; sound?.late(); say(mission.kind === 'cake' ? '蛋糕压坏了，下一单转弯慢一点' : '汤全洒了，这单赔了。去接下一单吧'); nextOrder();
}
function updateMission(dt: number) {
  const n = graph.nodes[mission.node], c = player.car;
  if (pin && !tube) {
    const place = places[pin.attraction];
    const at = place ? nearby() === pin.attraction : distMe(graph.nodes[pin.node]) < 10;
    // Keep the entrance highlighted while the rider parks and gets off.
    if (at && place && mission.stage === 'pickup') {
      if (!pin.arrived) say('到达' + place.name, 2);
      pin.arrived = true;
      return;
    }
    if (at || pin.arrived) {
      pin = null;
      say('已恢复订单导航', 2);
    }
  }
  if (mission.stage === 'drop') {
    mission.left -= dt;
    if (mission.left <= 0) { streak = 0; rating = review(rating, 1); sound?.late(); say('超时了，差评一个。去接下一单吧'); nextOrder(); return; }
    if (c && down('Space') && Math.abs(c.v) > 7) { spill(dt * 16); if (mission.stage !== 'drop') return; }
  }
  if ((pin && mission.stage === 'pickup') || tube || Math.hypot(n.x - me().x, n.z - me().z) > 6 || Math.abs(c?.v ?? 0) > 9) return;
  if (walls.ray(me().x, me().z, n.x, n.z) < 1) return;
  if (mission.stage === 'pickup') {
    const o = mission.offers[mission.taken];
    aim('drop', o.drop);
    if (o.story) mission.street = o.dropStreet;
    stops.push(...(o.route?.slice(1) ?? [])); refreshStops();
    Object.assign(mission, { total: o.limit, left: o.limit, pay: o.pay, whole: 100 });
    sound?.pickup();
    if (o.story === '灯光秀夜宵') { showUntil = time.value + o.limit; showWas = true; }
    say(o.route ? '一次取三份，共用倒计时。' + (isTouch ? '点订单标题换序' : '按 Tab 调整顺序')
      : o.kind === 'cake' ? '生日蛋糕怕急转、急刹和碰撞，慢点骑！'
      : o.story === '灯光秀夜宵' ? '灯光秀开场了，结束前送到外滩！'
      : '取到' + o.food + '，送到' + mission.street + (isSoupy(o.kind) ? '。别急刹，会洒！' : '！'));
  } else if (stops.length) {
    aim('drop', stops.shift()!); refreshStops(); sound?.pickup();
    say('已交付一份，还剩 ' + (stops.length + 1) + ' 站，全部送完后结算');
  } else {
    const fee = Math.round(mission.pay * goodwill(rating) * (1 + parts.phone * 0.1) * (isSoupy(mission.kind) ? 0.4 + mission.whole * 0.006 : 1) * (wetRoad() ? 1.25 : 1));
    const tip = Math.round(mission.left / 3), bonus = Math.round(mission.pay * Math.min(0.5, streak * 0.1));
    money += fee + tip + bonus;
    shift.gross += fee + tip + bonus; shift.tips += tip; shift.delivered++;
    if (wetRoad()) shift.wet++;
    if (mission.kind === 'batch') shift.batches++;
    mission.done++; streak++;
    shift.best = Math.max(shift.best, streak);
    rating = review(rating, isSoupy(mission.kind) ? 2 + mission.whole * 0.03 : 5);
    sound?.cash();
    if (c) c.hp = 100;
    const note = mission.kind === 'cake' ? (mission.whole > 75 ? '蜡烛还没点，蛋糕就到啦！' : '奶油有些歪了，下次慢点呀')
      : mission.kind === 'batch' ? '三家都收到了，辛苦啦！'
      : comment(mission.left / mission.total, isSoupy(mission.kind) ? mission.whole / 100 : 1, wetRoad(), mission.kind === 'far');
    say('送达！+¥' + (fee + tip + bonus) + '，含小费 ¥' + tip + (bonus ? '，连单奖 ¥' + bonus : '') + '\n顾客：“' + note + '”', 6);
    nextOrder();
  }
}

// Nightly totals belong to this session. Viewing a receipt never resets a live order.
const newShift = () => ({ seconds: 0, metres: 0, delivered: 0, gross: 0, tips: 0, fines: 0, best: 0, wet: 0, batches: 0 });
let shift = newShift(), shiftOpen = false;
function deduct(amount: number) { money -= amount; shift.fines += amount; }
function toggleShift() {
  if (!shiftOpen && (wanted || tube || Math.abs(player.car?.v ?? 0) > 2)) return say('请先脱离追捕，在地面停稳后查看账单');
  $('finish').hidden = mission.stage !== 'pickup';
  shiftOpen = !shiftOpen; resetControls(); $('shift').hidden = !shiftOpen;
  if (!shiftOpen) return;
  document.exitPointerLock?.();
  const s = shift;
  const rows = [
    ['夜班时长', Math.floor(s.seconds / 60) + ' 分 ' + Math.floor(s.seconds % 60) + ' 秒'],
    ['累计里程', (s.metres / 1000).toFixed(2) + ' km'],
    ['完成订单', s.delivered + ' 单 · 最长连单 ' + s.best],
    ['雨天 / 拼单', s.wet + ' 单 / ' + s.batches + ' 单'],
    ['配送收入', '¥' + s.gross + '（含小费 ¥' + s.tips + '）'],
    ['罚款与医疗费', '−¥' + s.fines],
    ['当前口碑', '★ ' + rating.toFixed(2)]
  ];
  $('receipt').innerHTML = '<strong>净赚 ¥' + (s.gross - s.fines) + '</strong>' + rows.map(([label, amount]) => '<p>' + label + '<b>' + amount + '</b></p>').join('');
}
$('another').onclick = toggleShift;
$('finish').onclick = () => {
  if (mission.stage !== 'pickup') return;
  shift = newShift(); streak = 0; skyMode = 0; toggleShift(); nextOrder(); say('新夜班开始，收入与改装已保留');
};
let skyMode = 0;
function skyTime(dt: number) {
  // A night lasts 24 minutes. The opening and fixed film views retain the original sky.
  const minute = (shift.seconds / 60) % 24;
  const automatic = minute < 12 ? 0 : Math.sin((minute - 12) * Math.PI / 6);
  const aim = !playing || held ? 0 : [automatic, .94, -.94, 0][skyMode];
  twilight.value += clamp(aim - twilight.value, -dt / 3, dt / 3);
  if (!tube) daylight.intensity = .75 + Math.abs(twilight.value) * 1.25;
  moon.intensity = .45 + Math.abs(twilight.value) * .85;
}

// ---- workshop: the job and the police wait while you shop
let shopOpen = false;
function toggleShop(on = !shopOpen) {
  if (on && (wanted || Math.abs(player.car?.v ?? 0) > 2)) { say(wanted ? '被通缉时不能改装' : '停稳了再改装', 2); return; }
  shopOpen = on; resetControls();
  $('shop').hidden = !on;
  if (on) { document.exitPointerLock?.(); drawShop(); }
}
function drawShop() {
  $('purse').textContent = `¥${money}`;
  $('parts').replaceChildren(...(Object.keys(PARTS) as Part[]).map((k) => {
    const p = PARTS[k], lv = parts[k], cost = p.cost[lv], row = document.createElement('li'), name = document.createElement('div'), b = document.createElement('button');
    name.innerHTML = `<strong>${p.label}</strong><i>${'●'.repeat(lv)}${'○'.repeat(p.cost.length - lv)}</i><small>${p.what}</small>`;
    b.textContent = cost === undefined ? '已满级' : `¥${cost}`;
    b.disabled = cost === undefined || cost > money;
    b.addEventListener('click', () => { if (cost === undefined || cost > money) return; money -= cost; parts[k]++; tune(); sound?.cash(); drawShop(); });
    row.append(name, b);
    return row;
  }));
}
$('shut').addEventListener('click', () => toggleShop(false));

// ---- vehicle simulation
function moveCar(c: Car, throttle: number, steer: number, brake: boolean, dt: number) {
  const s = SPECS[c.kind], power = c.hp > 0 ? (c.kind === 'trolley' && !c.wired ? 0.45 : 1) : 0.25;
  if (brake) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), (c.kind === 'ebike' ? 26 + parts.tyres * 3 : 26) * (c.driver === 'player' && wetRoad() ? 0.62 : 1) * dt);
  else if (throttle * c.v < 0) c.v += throttle * 24 * dt;
  else c.v += throttle * s.acc * power * (1 - Math.abs(c.v) / (throttle < 0 ? 12 : s.top)) * dt;
  if (!throttle) c.v *= 1 - 0.5 * dt;
  // A short wheelbase allows tight turns at walking speed. Keep fast handling unchanged.
  const bike = c.kind === 'ebike' && c.driver === 'player';
  // Paddle the bike around when a wall keeps stopping it, even in reverse.
  const pivot = bike && !brake && throttle * c.v > 0 && Math.abs(c.v) < 1.6;
  const turn = pivot ? Math.sign(c.v) * 0.32 : clamp(c.v / (bike ? 5 : 7), -1, 1);
  c.h = wrap(c.h - steer * s.turn * turn * (1 - 0.55 * clamp(Math.abs(c.v) / s.top, 0, 1)) * (brake ? 1.35 : 1) * dt);
  const steps = Math.max(1, Math.ceil((Math.abs(c.v) * dt) / 0.5));
  for (let i = 0; i < steps; i++) {
    c.x += (Math.sin(c.h) * c.v * dt) / steps;
    c.z += (Math.cos(c.h) * c.v * dt) / steps;
    for (const e of c.kind === 'ebike' ? [0] : [s.len / 2 - s.r, -s.len / 2 + s.r]) {
      const p = { x: c.x + Math.sin(c.h) * e, z: c.z + Math.cos(c.h) * e }, ox = p.x, oz = p.z;
      const hit = walls.resolve(p, s.r);
      if (!hit) continue;
      c.x += p.x - ox;
      c.z += p.z - oz;
      const into = -(Math.sin(c.h) * hit[0] + Math.cos(c.h) * hit[1]) * Math.sign(c.v || 1);
      if (into > 0) {
        if (Math.abs(c.v) * into > 8) c.hp -= Math.abs(c.v) * into * 0.5;
        c.v *= 1 - 0.75 * into;
        // glance along the wall instead of sticking to it
        const side = Math.sign(Math.cos(c.h) * hit[0] - Math.sin(c.h) * hit[1]) || 1;
        c.h += side * Math.sign(e || 1) * (1 - into) * 0.05;
      }
    }
  }
}
/** Trees and poles stop a vehicle; bikes, bins and bollards go flying. */
function streetHits(c: Car) {
  const s = SPECS[c.kind];
  for (const e of c.kind === 'ebike' ? [0] : [s.len / 2 - s.r, -s.len / 2 + s.r]) {
    const p = { x: c.x + Math.sin(c.h) * e, z: c.z + Math.cos(c.h) * e }, ox = p.x, oz = p.z;
    if (street.posts(p, s.r - 0.15)) {
      c.x += p.x - ox; c.z += p.z - oz;
      const l = Math.hypot(p.x - ox, p.z - oz) || 1, into = Math.max(0, -((Math.sin(c.h) * (p.x - ox) + Math.cos(c.h) * (p.z - oz)) / l) * Math.sign(c.v || 1));
      if (Math.abs(c.v) * into > 6) c.hp -= Math.abs(c.v) * into * 0.5;
      c.v *= 1 - 0.8 * into;
    }
    if (Math.abs(c.v) > 1.5) c.v *= 0.96 ** street.knock(ox, oz, c.h, c.v, s.r);
  }
}
function steerTo(c: Car, x: number, z: number) {
  return clamp(-wrap(Math.atan2(x - c.x, z - c.z) - c.h) * 2.4, -1, 1);
}

/** The trams of Nanjing Road: at a walking pace along their loop, ringing at whoever is in the way, with a pause at either end. */
function driveTram(c: Car, dt: number) {
  const l = tramLine(), n = l.length, off = (i: number) => (l[i % n][0] - c.x) ** 2 + (l[i % n][1] - c.z) ** 2;
  if (off(c.leg) > 144) c.leg = tramNear(c.x, c.z);
  for (let k = 0; k < 20 && off(c.leg + 1) < off(c.leg); k++) c.leg = (c.leg + 1) % n;
  const t = l[(c.leg + 4) % n], fx = Math.sin(c.h), fz = Math.cos(c.h), steer = steerTo(c, t[0], t[1]);
  let want = 2.6 * (1 - 0.45 * Math.abs(steer)), held = false;
  const block = (x: number, z: number, wide: number, reach: number) => { const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz; if (f > 0 && f < reach && Math.abs(dx * fz - dz * fx) < wide) { want = 0; held = true; } };
  for (const p of peds) if (!p.down) block(p.x, p.z, 1.35, 5.6);
  if (!player.car) block(player.x, player.z, 1.4, 5.8);
  for (const o of cars) if (o !== c) block(o.x, o.z, 2.4, 6.5 + SPECS[o.kind].len / 2);
  c.rest -= dt;
  if (c.rest < -30 && (c.leg < 3 || Math.abs(c.leg - Math.floor(n / 2)) < 3)) c.rest = 9;
  if (c.rest > 0) want = 0;
  if ((c.off -= dt) < 0) { c.off = held ? 3.5 : 11; const near = clamp(1 - distMe(c) / 60, 0, 1); if (near > 0 && !shot) sound?.ding(near * near); }
  c.stuck = 0;
  moveCar(c, clamp((want - c.v) * 0.8, 0, 1), steer, c.v > want + 0.3, dt);
}
function driveAI(c: Car, dt: number) {
  if (c.kind === 'ding') { driveTram(c, dt); return; }
  if (c.kind === 'trolley' ? c.stuck > 14 && distMe(c) > 150 : distMe(c) > 430 || c.to < 0 || c.stuck > 6) {
    if (c.kind === 'trolley') { returnToWire(c); return; }
    const n = nodeNear(150, 400);
    if (n >= 0) placeOnRoad(c, n);
    return;
  }
  let a = graph.nodes[c.from], b = graph.nodes[c.to];
  let len = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
  let along = (c.x - a.x) * ux + (c.z - a.z) * uz;
  for (let k = 0; along > len - 2 && k < 4; k++) {
    const all = b.e.filter((e) => e.legal && !e.tunnel && e.to !== c.from);
    const main = big(c) ? all.filter((e) => e.w >= 9) : [], opts = main.length ? main : all.filter((e) => e.w >= 6);
    const e = c.leg >= 0 ? b.e.find((q) => q.to === circuit[(c.leg + 2) % circuit.length]) : (opts.length ? opts : all)[Math.floor(Math.random() * (opts.length || all.length))];
    if (c.leg >= 0) c.leg = (c.leg + 1) % circuit.length;
    if (!e) { c.stuck = 99; return; }
    c.from = c.to; c.to = e.to; c.off = laneOffset(e.w, c.kind);
    a = b; b = graph.nodes[c.to];
    len = Math.hypot(b.x - a.x, b.z - a.z) || 1; ux = (b.x - a.x) / len; uz = (b.z - a.z) / len;
    along = (c.x - a.x) * ux + (c.z - a.z) * uz;
  }
  // right-hand traffic: the lane sits to the right of the centreline
  const t = Math.min(len, Math.max(0, along) + 7);
  // pull out around a vehicle left standing in the lane
  const parked = (o: Car) => o.driver === 'none' || (o.driver === 'player' && Math.abs(o.v) < 0.5);
  let out = 0;
  for (const o of cars) {
    if (o === c || Math.abs(o.x - c.x) > 24 || Math.abs(o.z - c.z) > 24 || !parked(o)) continue;
    const s = (o.x - a.x) * ux + (o.z - a.z) * uz - along, side = (o.z - a.z) * ux - (o.x - a.x) * uz - c.off;
    if (s > -5 && s < 20 && Math.abs(side) < 2.6) out = Math.min(out, side - 2.9);
  }
  c.dodge += clamp(out - c.dodge, -3.2 * dt, 1.6 * dt);
  const lane = c.off + c.dodge, steer = steerTo(c, a.x + ux * t - uz * lane, a.z + uz * t + ux * lane);
  let want = (c.kind === 'ebike' ? 7.2 : big(c) ? 9.5 : 13) * (1 - 0.6 * Math.abs(steer));
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  const nose = Math.max(0, SPECS[c.kind].len / 2 - 2.6);
  const block = (x: number, z: number, wide: number, more = nose) => {
    const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz;
    if (f > 0 && f < 6 + more + c.v * 1.1 && Math.abs(dx * fz - dz * fx) < wide) want = Math.min(want, Math.max(0, (f - more - 6.5) * 1.2));
  };
  for (const o of cars) if (o !== c) { const w = want; block(o.x, o.z, (out < 0 && parked(o) ? 1.75 : 1.9) + (big(o) ? 0.25 : 0), long(c, o)); if (out < 0 && parked(o) && w > want) want = Math.max(want, Math.min(w, 2.6)); }
  for (const p of peds) if (!p.down) block(p.x, p.z, 1.5);
  if (!player.car) block(player.x, player.z, 1.6);
  for (const s of signals) { // hold at the stop line on red
    const dx = s.x - c.x, dz = s.z - c.z;
    if (Math.abs(dx) > 26 || Math.abs(dz) > 26 || s.ux * fx + s.uz * fz < 0.8) continue;
    const f = dx * s.ux + dz * s.uz - nose, state = signalState(s);
    if (f < 1 || f > 7 + c.v * 1.2 || Math.abs(dx * s.uz - dz * s.ux) > s.half) continue;
    if (state === 2 || (state === 1 && f > 9)) want = Math.min(want, Math.max(0, (f - 3) * 1.1));
  }
  if (big(c)) { // pull up at a shelter on the right for a few seconds
    c.rest = Math.max(-25, c.rest - dt);
    if (c.rest <= -25 && c.v > 2) for (const [x, z] of street.busStops) {
      const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, s = dz * fx - dx * fz;
      if (f > 0 && f < 5 && s > 0 && s < 9) c.rest = 7;
    }
    if (c.rest > 0) { want = 0; c.stuck = 0; }
  }
  c.stuck = c.v < 0.6 ? c.stuck + dt * (distMe(c) > 60 ? 0.35 : 0.2) : 0;
  moveCar(c, clamp((want - c.v) * 0.5, 0, 1), steer, c.v > want + 1, dt);
}

let copField = new Float64Array(), copTimer = 0;
function driveCop(c: Car, dt: number) {
  const m = me(), d = distMe(c);
  let tx = m.x, tz = m.z;
  if (d > 30 || walls.ray(c.x, c.z, m.x, m.z) < 1) {
    if (c.to < 0 || Math.hypot(graph.nodes[c.to].x - c.x, graph.nodes[c.to].z - c.z) < 7) {
      const n = c.to < 0 ? graph.nearest(c.x, c.z, usable) : graph.next(c.to, copField);
      if (n >= 0) c.to = n;
    }
    if (c.to >= 0) { tx = graph.nodes[c.to].x; tz = graph.nodes[c.to].z; }
  } else c.to = -1;
  c.stuck = Math.abs(c.v) < 1.5 && d > 8 ? c.stuck + dt : Math.max(0, c.stuck - dt * 2);
  if (c.stuck > 1.6) { // back out, then re-plan
    moveCar(c, -1, -steerTo(c, tx, tz), false, dt);
    if (c.stuck > 3) { c.stuck = 0; c.to = -1; }
    return;
  }
  const steer = steerTo(c, tx, tz);
  const want = d < 9 && !player.car ? 0 : (22 + wanted * 4) * (1 - 0.65 * Math.abs(steer));
  moveCar(c, clamp(want - c.v, 0, 1), steer, c.v > want + 3, dt);
  if (Math.abs(c.v) > 1.5) for (const e of [1.4, -1.4]) street.knock(c.x + Math.sin(c.h) * e, c.z + Math.cos(c.h) * e, c.h, c.v, SPECS.police.r); // bikes and bins fly
}

/** Knocked off: the rider lies in the road for a while and the scooter stays where it stopped. */
function throwRider(c: Car) {
  c.driver = 'none';
  const p = peds.filter((q) => !q.tourist && !q.down).reduce<Ped | null>((a, b) => (a && distMe(a) > distMe(b) ? a : b), null);
  if (p) { placePed(p, 0, 400, true); Object.assign(p, { x: c.x + Math.cos(c.h) * 1.3, z: c.z - Math.sin(c.h) * 1.3, h: c.h, down: 5, still: null, cross: null }); }
}
/** Where along a vehicle its collision circles sit. */
const hubs = (c: Car) => { const l = SPECS[c.kind].len / 2 - 1; return big(c) ? [l, l / 2, 0, -l / 2, -l] : [l, -l]; };
function collideCars() {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    if (visit >= 0 && (a === player.car || b === player.car)) continue;
    const near = 6 + long(a, b);
    if (Math.abs(a.x - b.x) > near || Math.abs(a.z - b.z) > near || a.driver === 'film' || b.driver === 'film') continue;
    const r = SPECS[a.kind].r + SPECS[b.kind].r - 0.1;
    for (const p of hubs(a)) for (const q of hubs(b)) {
      const dx = b.x + Math.sin(b.h) * q - a.x - Math.sin(a.h) * p, dz = b.z + Math.cos(b.h) * q - a.z - Math.cos(a.h) * p;
      const d = Math.hypot(dx, dz);
      if (d >= r || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = (r - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const va = (Math.sin(a.h) * nx + Math.cos(a.h) * nz) * a.v, vb = (Math.sin(b.h) * nx + Math.cos(b.h) * nz) * b.v, rel = va - vb;
      if (rel <= 0) continue;
      a.v -= (Math.sin(a.h) * nx + Math.cos(a.h) * nz) * rel * 0.6;
      b.v += (Math.sin(b.h) * nx + Math.cos(b.h) * nz) * rel * 0.6;
      if (rel > 6) { a.hp -= rel * 0.6; b.hp -= rel * 0.6; if (a.driver === 'ai' && a.mate) throwRider(a); if (b.driver === 'ai' && b.mate) throwRider(b); }
      if (player.car && (a === player.car || b === player.car) && rel > 7) {
        const other = a === player.car ? b : a;
        const mine = a === player.car ? va : -vb; // only blame the player for their own momentum
        if (other.driver === 'cop') { if (mine > 9 && mine > rel * 0.65 && wanted < 3) crime(2, '冲撞警车'); } // a patrol car cutting in or ramming is its own fault
        else if (other.driver === 'ai' && mine > 12 && mine > rel * 0.55) crime(1, '肇事');
      }
    }
  }
}

function updatePed(p: Ped, dt: number) {
  if (p.down > 0) {
    p.down -= dt;
    p.paired = false; p.now = 0;
    p.m.group.rotation.set(-Math.PI / 2, p.h, 0, 'YXZ');
    p.m.group.position.set(p.x, 0.15, p.z);
    if (p.down <= 0) placePed(p, 60, 170);
    return;
  }
  if (distMe(p) > 190 && (p.leads || !pairs(p))) placePed(p, 70, 170);
  p.panic = Math.max(0, p.panic - dt);
  for (const c of cars) {
    const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz;
    if (d2 > 200) continue;
    if (c.driver === 'player' && Math.abs(c.v) > 11) p.panic = Math.max(p.panic, 3);
    const f = dx * Math.sin(c.h) + dz * Math.cos(c.h), s = dx * Math.cos(c.h) - dz * Math.sin(c.h);
    if (Math.abs(f) < SPECS[c.kind].len / 2 + 0.2 && Math.abs(s) < SPECS[c.kind].r + 0.1 && Math.abs(c.v) > 5) {
      p.down = 7;
      p.paired = false;
      if (c.driver === 'player') { deduct(Math.min(money, 50)); crime(wanted + 1, '撞倒行人'); }
      return;
    }
  }
  let sp = p.speed, act = p.act;
  const mate = pairs(p) ? p.mate! : null;
  if (p.panic) {
    sp = 4.6;
    p.cross = null;
    act = 'idle';
    p.paired = false; // the company breaks up
    if (p.act === 'talk' || p.act === 'listen' || p.act === 'photo' || p.act === 'pose') p.act = 'look';
    const away = Math.atan2(p.x - me().x, p.z - me().z);
    p.h += wrap(away - p.h) * Math.min(1, dt * 6);
  } else if (p.still !== null) {
    sp = 0;
    if (p.act === 'talk' || p.act === 'listen') {
      if (!mate) act = 'look';
      else act = (Math.sin(time.value * 0.45 + (p.leads ? p : mate).phase * 5) > 0) === p.leads ? 'talk' : 'listen'; // they take turns
    }
    const sway = act === 'look' ? 0.35 : mate || act === 'photo' || act === 'pose' ? 0.04 : 0.15;
    p.h += wrap(p.still + Math.sin(time.value * 0.13 + Math.abs(p.phase) * 9) * sway - p.h) * Math.min(1, dt);
  } else if (mate && !p.leads && mate.still === null) { // walks, waits and crosses beside a friend
    const tx = mate.x + Math.cos(mate.h) * 0.7, tz = mate.z - Math.sin(mate.h) * 0.7, ahead = (tx - p.x) * Math.sin(mate.h) + (tz - p.z) * Math.cos(mate.h);
    if (Math.hypot(tx - p.x, tz - p.z) > 6) p.paired = false;
    sp = clamp(mate.now + ahead * 1.2, 0, 3.2);
    const across = (tx - p.x) * Math.cos(mate.h) - (tz - p.z) * Math.sin(mate.h);
    p.h += wrap(mate.h + clamp(across, -0.6, 0.6) - p.h) * Math.min(1, dt * 5);
    p.cross = null; p.way = mate.way; p.i = mate.i; p.dir = mate.dir; p.side = mate.side;
  } else if (p.cross) {
    const { c, sign, l } = p.cross, left = walkLeft(c), s = ((p.z - c.z) * c.ux - (p.x - c.x) * c.uz) * sign, togo = c.half + 0.6 - s;
    // set off only with time to reach the far kerb; very wide roads need the start of the phase
    if (!p.cross.go && left > Math.min(togo / (p.speed * 1.3), 12.5)) p.cross.go = true;
    if (p.cross.go) {
      sp = clamp(togo / Math.max(left - 0.5, 0.1), p.speed, 3.2);
      const e = s + 3, tx = c.x + c.ux * l - c.uz * sign * e, tz = c.z + c.uz * l + c.ux * sign * e;
      p.h += wrap(Math.atan2(tx - p.x, tz - p.z) - p.h) * Math.min(1, dt * 5);
      if (togo <= 0) { Object.assign(p, p.cross.then); p.cross = null; }
    } else {
      sp = 0;
      p.cross.wait += dt;
      p.h += wrap(Math.atan2(-c.uz * sign, c.ux * sign) + Math.sin(time.value * 0.4 + p.phase * 9) * 0.3 - p.h) * Math.min(1, dt * 3);
    }
  } else {
    const [tx, tz] = pedTarget(p);
    if (Math.hypot(tx - p.x, tz - p.z) < 1.2) {
      const next = onward(p);
      if (next) Object.assign(p, next); else turnBack(p);
    }
    meetCrossing(p, tx, tz);
    p.h += wrap(Math.atan2(tx - p.x, tz - p.z) - p.h) * Math.min(1, dt * 5);
  }
  const ox = p.x, oz = p.z;
  p.x += Math.sin(p.h) * sp * dt;
  p.z += Math.cos(p.h) * sp * dt;
  walls.resolve(p, 0.3);
  p.now = sp;
  if (sp && !p.panic && (p.leads || !mate)) { // walking into a wall: go back the other way
    p.jam = Math.hypot(p.x - ox, p.z - oz) < sp * dt * 0.35 ? p.jam + dt : Math.max(0, p.jam - dt * 0.5);
    if (p.jam > 1.2) { p.jam = 0; p.cross = null; turnBack(p); }
  }
  const eye = Math.hypot(p.x - camera.position.x, p.z - camera.position.z), umbrella = rain.value > 0.2 && !p.panic && peds.indexOf(p) % 5 < 3;
  if (rain.value > 0.2 && (act === 'photo' || act === 'pose' || (umbrella && (act === 'text' || act === 'call')))) act = sp ? 'idle' : 'look'; // the phone stays dry
  p.m.lod(eye);
  if ((p.late += dt) > (eye < 35 ? 0 : eye < 70 ? 0.03 : 0.06)) { // fewer poses per second in the distance
    p.m.move(sp, p.late, act); p.late = 0;
    if (umbrella && eye < 45) p.m.hold();
  }
  p.m.group.rotation.set(0, p.h, 0);
  p.m.group.position.set(p.x, 0, p.z);
  p.m.group.visible = !!shot || !!photo || distMe(p) < 150;
}

// ---- officers on foot
interface Officer { x: number; z: number; h: number; v: number; down: number; car: Car; out: boolean; m: ReturnType<typeof makePerson> }
const officers: Officer[] = Array.from({ length: 4 }, () => {
  const m = makePerson('officer');
  m.group.visible = false;
  scene.add(m.group);
  return { x: 0, z: 0, h: 0, v: 0, down: 0, car: cars[0], out: false, m };
});
const onFoot = (c: Car) => officers.some((o) => o.out && o.car === c && !o.down);
function updateOfficers(dt: number) {
  const slow = !player.car || Math.abs(player.car.v) < 3;
  for (const c of cars) {
    if (c.driver !== 'cop' || !wanted || !slow || Math.abs(c.v) > 2.5 || distMe(c) > 18 || officers.some((o) => o.out && o.car === c)) continue;
    const o = officers.find((q) => !q.out);
    if (!o) break;
    const side = SPECS[c.kind].r + 0.5; // steps out of the driver's door (left-hand drive)
    Object.assign(o, { x: c.x + Math.cos(c.h) * side, z: c.z - Math.sin(c.h) * side, h: c.h, v: 0, down: 0, car: c, out: true });
    o.m.group.visible = true;
  }
  for (const o of officers) {
    if (!o.out) continue;
    const gone = !cars.includes(o.car);
    if (gone || distMe(o) > 150) { o.out = false; o.m.group.visible = false; continue; }
    if (o.down > 0) {
      o.down -= dt;
      o.m.group.rotation.set(-Math.PI / 2, o.h, 0, 'YXZ');
      o.m.group.position.set(o.x, 0.15, o.z);
      if (o.down <= 0) { o.out = false; o.m.group.visible = false; }
      continue;
    }
    for (const c of cars) {
      const dx = o.x - c.x, dz = o.z - c.z, f = dx * Math.sin(c.h) + dz * Math.cos(c.h), s = dx * Math.cos(c.h) - dz * Math.sin(c.h);
      const hl = SPECS[c.kind].len / 2 + 0.3, r = SPECS[c.kind].r + 0.35;
      if (Math.abs(f) > hl || Math.abs(s) > r) continue;
      if (Math.abs(c.v) > 6) { o.down = 6; if (c.driver === 'player') crime(3, '撞倒警察'); break; }
      const push = (r - Math.abs(s)) * (s < 0 ? -1 : 1); // slide round the bodywork
      o.x += Math.cos(c.h) * push; o.z -= Math.sin(c.h) * push;
    }
    // chase while the suspect is near, otherwise run back to the car
    const chase = wanted > 0 && slow && distMe(o) < 32, side = SPECS[o.car.kind].r + 0.5;
    const tx = chase ? me().x : o.car.x + Math.cos(o.car.h) * side, tz = chase ? me().z : o.car.z - Math.sin(o.car.h) * side;
    const d = Math.hypot(tx - o.x, tz - o.z), reach = chase ? (player.car ? 1.9 : 1.0) : 0.7;
    if (!chase && d < 1.2) { o.out = false; o.m.group.visible = false; continue; }
    o.v += ((d > reach ? 5.1 : 0) - o.v) * Math.min(1, dt * 6);
    o.h += wrap(Math.atan2(tx - o.x, tz - o.z) - o.h) * Math.min(1, dt * 9);
    o.x += Math.sin(o.h) * o.v * dt; o.z += Math.cos(o.h) * o.v * dt;
    walls.resolve(o, 0.3);
    o.m.move(o.v, dt);
    o.m.group.rotation.set(0, o.h, 0);
    o.m.group.position.set(o.x, 0, o.z);
  }
}

function updatePolice(dt: number) {
  updateOfficers(dt);
  crimeCooldown = Math.max(0, crimeCooldown - dt);
  const cops = cars.filter((c) => c.driver === 'cop');
  if (!wanted) {
    for (const c of cops) if (distMe(c) > 120) removeCar(c); else moveCar(c, 0, 0, true, dt);
    bust = 0;
    return;
  }
  if ((copTimer -= dt) <= 0) {
    copTimer = 0.8;
    copField = graph.field(graph.nearest(me().x, me().z, usable), false);
    if (cops.length < 1 + wanted) {
      const n = nodeNear(110, 260);
      if (n >= 0 && copField[n] < Infinity) { const c = spawnCar('police', 0, 0, 0, 'cop'); if (!placeOnRoad(c, n)) removeCar(c); else c.to = -1; }
    }
  }
  let seen = false, close = false;
  for (const c of cops) {
    if (onFoot(c)) moveCar(c, 0, 0, true, dt); else driveCop(c, dt); // wait for the officer to get back in
    const d = distMe(c);
    if (d < 95 && walls.ray(c.x, c.z, me().x, me().z, true) === 1) seen = true;
    if (d < 5 && player.car) close = true;
    if (d > 500 || c.hp < -60) removeCar(c);
  }
  for (const o of officers) if (o.out && !o.down && distMe(o) < 2.6) close = seen = true;
  unseen = seen ? 0 : unseen + dt;
  if (unseen > 9) { wanted--; unseen = 0; say(wanted ? `甩开了一些，剩 ${wanted} 星` : '甩掉警察了！'); }
  bust = close && Math.abs(player.car?.v ?? 0) < 3 ? bust + dt : Math.max(0, bust - dt * 2);
  if (bust > 1.8 && wanted < 3) { // a ticket, and on with the delivery
    const fine = Math.min(money, 30 + wanted * 40);
    deduct(fine); wanted = 0; bust = 0; crimeCooldown = 4;
    say(`交警开了罚单，-¥${fine}。慢点骑，外卖还得送`, 4);
  } else if (bust > 1.8) respawn('你被捕了', Math.min(money, 100 + wanted * 60));
}

function fade(title: string, then: () => void) {
  $('fade').textContent = title;
  $('fade').classList.add('on');
  then();
  setTimeout(() => $('fade').classList.remove('on'), 1300);
}
function respawn(title: string, fine: number) {
  fade(`${title}  -¥${fine}`, () => {
    if (player.car) player.car.driver = 'none';
    for (const c of cars.filter((q) => q.driver === 'cop')) removeCar(c);
    const n = graph.nodes[nodeNear(150, 400)] ?? start;
    player.hp = 100;
    const old = cars.find((c) => c.kind === 'ebike' && c.driver === 'none');
    if (old) removeCar(old);
    setDown(n);
    deduct(fine); streak = 0;
    wanted = bust = unseen = 0;
    nextOrder();
  });
}

// ---- driving under the river
const bore = buildTunnel(scene, walls);
lampLit(bore.group);
const daylight = scene.children.find((o) => o instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
/** Where the player is on the city map: under the river that is a point on the line between the two mouths. */
function onMap() {
  const m = me();
  if (!tube) return m;
  const k = clamp(along(m) / TUNNEL.len, 0, 1), [a, b] = [tube.from, tube.to];
  return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, h: Math.atan2(b[0] - a[0], b[1] - a[1]) + m.h - Math.PI / 2 };
}
function enterTunnel(from: P2, to: P2) {
  const c = player.car!, keep = new Set<THREE.Object3D>([bore.group, player.m.group, ...cars.map((q) => q.group)]);
  tube = { from, to, cars: new Map(), hidden: scene.children.filter((o) => o.visible && !keep.has(o) && !(o as THREE.Light).isLight) };
  for (const o of tube.hidden) o.visible = false;
  bore.group.visible = true; bore.sign(to[0] > 0 ? '浦东' : '浦西');
  daylight.intensity = 2.4;
  // borrow some of the city's traffic; it all goes our way
  const others = cars.filter((q) => q.driver === 'ai' && q.kind !== 'ebike').slice(0, 7);
  others.forEach((q, i) => { tube!.cars.set(q, i % 2 ? 2.3 : -2.3); Object.assign(q, inTunnel(48 + i * 46, i % 2 ? 2.3 : -2.3), { v: 11, stuck: 0 }); });
  Object.assign(c, inTunnel(6, 2.3)); c.v = Math.max(c.v, 6);
  yaw = c.h + Math.PI;
}
function leaveTunnel() {
  if (!tube) return;
  for (const o of tube.hidden) o.visible = true;
  for (const q of tube.cars.keys()) q.to = -1; // the traffic code finds them a street again
  bore.group.visible = false; daylight.intensity = 0.75; tube = null;
}
/** Come up at the mouth nearest `to`, pointing down the street. */
function surface(to: P2) {
  const m = me(), n = graph.nodes[graph.nearest(...to)], out = n.e.filter((e) => e.legal && !e.tunnel)[0], t = out ? graph.nodes[out.to] : n, h = Math.atan2(t.x - n.x, t.z - n.z);
  Object.assign(m, { x: n.x, z: n.z, h });
  yaw = h + Math.PI; copTimer = 0; portalArmed = false; portalAt = time.value;
}
function updateTunnel(dt: number) {
  if (!tube) return;
  if (me().x < TUNNEL.from - 300) { leaveTunnel(); return; } // an arrest or a hospital visit
  if (!player.car) { fade('人民路隧道', () => { const to = tube!.to; leaveTunnel(); surface(to); }); return; }
  const mine = along(player.car);
  for (const [c, u] of tube.cars) {
    let s = along(c);
    if (s > TUNNEL.len + 25) { if (mine < 40) continue; s = -12; Object.assign(c, inTunnel(s, u), { v: 11 }); }
    const ahead = Math.min(...cars.filter((o) => o !== c && (o === player.car || tube!.cars.has(o)) && along(o) > s && Math.hypot(o.x - c.x, o.z - c.z) < 60 && Math.abs(lateral(o) - u) < 1.9).map((o) => along(o) - s - long(c, o)), 99);
    const want = clamp((ahead - 7) * 0.9, 0, u > 0 ? 10.5 : 13.5), p = inTunnel(s + 9, u);
    moveCar(c, clamp((want - c.v) * 0.5, 0, 1), steerTo(c, p.x, p.z), c.v > want + 1, dt);
  }
  if (mine > TUNNEL.len) { const to = tube.to; fade(to[0] > 0 ? '浦东' : '浦西', () => { leaveTunnel(); surface(to); }); }
}
const lateral = (o: { x: number; z: number }) => { const p = inTunnel(along(o), 0); return (o.z - p.z) * Math.sin(p.h); };

/** Does the way to the job lead under the river from here? */
function routeCrosses() {
  const roads = pin ? visitorGraph : graph;
  for (let n = graph.nearest(me().x, me().z, usable), k = 0; n >= 0 && k < 10; k++) {
    const q = roads.next(n, (pin ?? mission).dist);
    if (q >= 0 && roads.nodes[n].e.some((e) => e.to === q && e.tunnel)) return true;
    n = q;
  }
  return false;
}
function updatePortals() {
  if (tube) return;
  const m = me(), at = PORTALS.find((p) => Math.hypot(p.from[0] - m.x, p.from[1] - m.z) < 7);
  if (!portalArmed) { portalArmed = time.value - portalAt > 5 || PORTALS.every((p) => [p.from, p.to].every((q) => Math.hypot(q[0] - m.x, q[1] - m.z) > 28)); return; }
  if (!at) return;
  if (!routeCrosses()) { // passing by, or picking something up at the mouth: only on request
    if (!keys.has('KeyH')) { if (time.value >= msgUntil) say(isTouch ? '隧道口：点“喇叭”过江' : '隧道口：按 H 过江', 0.6); return; }
  }
  portalArmed = false; portalAt = time.value;
  if (player.car) { fade('人民路隧道', () => enterTunnel(at.from, at.to)); return; }
  fade('人民路隧道', () => surface(at.to));
}

/** Sits a rider on the bike as it is this very frame, lean and all. */
function mount(g: THREE.Object3D, c: Car) { g.rotation.copy(c.group.rotation); g.position.set(0, 0.27, -0.27).applyQuaternion(c.group.quaternion).add(c.group.position); }

function updatePlayer(dt: number) {
  const f = clamp(+down('KeyW', 'ArrowUp') - +down('KeyS', 'ArrowDown') + stick.f, -1, 1), s = clamp(+down('KeyD', 'ArrowRight') - +down('KeyA', 'ArrowLeft') + stick.s, -1, 1);
  const g = player.m.group, c = player.car;
  if (c) {
    const previous = c.h;
    moveCar(c, f, s, down('Space'), dt);
    if (mission.kind === 'cake' && Math.abs(c.v) > 6) spill(Math.max(0, Math.abs(wrap(c.h - previous) * c.v) - 6 * dt) * 1.7);
    streetHits(c);
    player.x = c.x; player.z = c.z;
    g.visible = c.kind === 'ebike';
    if (time.value - lastLook > 1.6 && Math.abs(c.v) > 3) yaw += wrap((c.v > 0 ? c.h + Math.PI : c.h) - yaw) * Math.min(1, dt * 2.6);
    return;
  }
  g.visible = true;
  const moving = f || s, sp = moving ? (down('ShiftLeft', 'ShiftRight') || Math.hypot(stick.f, stick.s) > 0.75 ? 6.2 : 1.9) : 0;
  walking = sp;
  if (moving) {
    // yaw points from the player to the camera; forward is the opposite way
    const want = yaw + Math.PI + Math.atan2(-s, f);
    player.h = wrap(player.h + wrap(want - player.h) * Math.min(1, dt * 12));
    player.x += Math.sin(player.h) * sp * dt;
    player.z += Math.cos(player.h) * sp * dt;
  }
  walls.resolve(player, 0.35);
  for (const o of cars) {
    const dx = player.x - o.x, dz = player.z - o.z, q = clamp(dx * Math.sin(o.h) + dz * Math.cos(o.h), -SPECS[o.kind].len / 2 + 1, SPECS[o.kind].len / 2 - 1);
    const ex = dx - Math.sin(o.h) * q, ez = dz - Math.cos(o.h) * q, d = Math.hypot(ex, ez), r = SPECS[o.kind].r + 0.3;
    if (d >= r || d < 1e-4) continue;
    player.x += (ex / d) * (r - d); player.z += (ez / d) * (r - d);
    if (Math.abs(o.v) > 7) player.hp -= Math.abs(o.v) * dt * 14;
  }
  player.hp = Math.min(100, player.hp + dt * 3);
  if (player.hp <= 0) respawn('你进了医院', Math.min(money, 120));
  player.m.move(sp, dt);
  g.position.set(player.x, 0, player.z);
  g.rotation.set(0, player.h, 0);
}

// ---- Optional visits between jobs. The road simulation keeps its own
// coordinates while the camera follows the passenger or the upper deck.
let visit = -1, travel = 0, speed = 0, offset = 0, pan = 0, tilt = 0;
const rooms = new Map<number, THREE.Scene>(), road = [elevated(map,false), elevated(map,true)];
const explore = $('explore'), visitButton = explore.querySelector('button')!, detail = explore.querySelector('span')!;
const nearby = () => places.findIndex(p => distMe(p) < p.radius && walls.ray(me().x, me().z, p.x, p.z) === 1);
const action = (s: string) => (isTouch ? '' : 'G · ') + s;
function visitPrompt() {
  if (visit >= 0) return;
  const i = nearby();
  explore.hidden = !playing || i < 0 || !!tube || !!photo || wanted > 0 || mission.stage !== 'pickup';
  if (explore.hidden) return;
  detail.textContent = Math.abs(player.car?.v ?? 0) > 2 ? '请先停稳'
    : i >= 4 && player.car ? '请先下车' : i < 2 && crossing.busy ? '等待邮轮通过' : '';
  visitButton.textContent = action((i < 2 ? '乘船 · ' : i < 4 ? '驶上' : '进入') + places[i].name);
}
visitButton.onclick = () => visit < 0 ? enterVisit() : leaveVisit();
function enterVisit() {
  const i = nearby();
  if (i < 0 || wanted || tube || mission.stage !== 'pickup') return;
  if (Math.abs(player.car?.v ?? 0) > 2) return say('请先停稳',2);
  if (i < 2 && crossing.busy) return say('邮轮正在通过，稍后再登船',3);
  if (i < 2 && player.car && player.car.kind !== 'ebike') return say('请下车后登船，轮渡可携带电瓶车');
  if (i >= 2 && i < 4 && (!player.car || big(player.car) || player.car.kind === 'ding')) return say('骑上电瓶车或驾驶小汽车上高架');
  if (i >= 4 && player.car) return say('下车后可以进门参观',2);
  visit = i; travel = offset = pan = tilt = speed = 0;
  if (player.car) player.car.v = 0;
  resetControls(); document.exitPointerLock?.(); transition = 0; pin = null;
  document.body.classList.add('exploring');
  explore.hidden = false; beacon.visible = false;
  if (i < 2) {
    crossing.phase = 0; crossing.back = i === 1;
    player.m.group.visible = false;
    if (player.car) player.car.group.visible = false;
    visitButton.textContent = action('直接靠岸');
  } else if (i < 4) {
    visitButton.textContent = action('返回入口');
  } else {
    document.body.classList.add('inside');
    if (!rooms.has(i)) rooms.set(i,interior(i));
    mainPass.scene = rooms.get(i)!;
    camera.position.set(0,1.63,3.8);
    visitButton.textContent = action('出门');
    detail.textContent = places[i].name + (isTouch ? ' · 滑动参观' : ' · WASD 参观');
  }
}
function leaveVisit(arrived = false) {
  if (visit < 0) return;
  const i = visit;
  visit = -1; resetControls(); document.exitPointerLock?.();
  mainPass.scene = scene; beacon.visible = true;
  document.body.classList.remove('inside','exploring');
  if (i < 2 || (i < 4 && arrived)) {
    const to = places[i ^ 1], p = me();
    p.x = to.x; p.z = to.z; p.h = i % 2 ? -1.2 : 1.9;
    if (player.car) {
      const c = player.car;
      c.group.visible = true;
      c.v = 0; c.ph = c.h; walls.resolve(c,SPECS[c.kind].r); street.posts(c,SPECS[c.kind].r);
      player.x = c.x; player.z = c.z;
    }
    ashore(p); yaw = p.h + Math.PI;
    if (i < 2) {
      crossing.phase = 1; river(0); crossing.phase = -1;
      player.m.group.visible = true;
    }
    nextOrder();
    say(i < 2 ? '轮渡到岸 · ' + (i ? '浦西' : '浦东') : '已驶离延安高架',3);
  }
  visitPrompt();
}
function visitLook(dx:number,dy:number) {
  pan -= dx * .003; tilt = clamp(tilt - dy * .003, -.85,.85);
}
function visitView(dt:number) {
  const forward = clamp(+down('KeyW','ArrowUp') - +down('KeyS','ArrowDown') + stick.f,-1,1);
  const steer = clamp(+down('KeyD','ArrowRight') - +down('KeyA','ArrowLeft') + stick.s,-1,1);
  if (visit >= 4) {
    const p=camera.position, v=dt*2.25;
    p.x=clamp(p.x+v*(steer*Math.cos(pan)-forward*Math.sin(pan)),-2.5,2.5);
    p.z=clamp(p.z-v*(steer*Math.sin(pan)+forward*Math.cos(pan)),-1.48,4.46);
    camera.rotation.set(tilt,pan,0,'YXZ'); return;
  }
  if (visit < 2) {
    travel += dt / 34; crossing.phase = Math.min(1,travel);
    const p=crossing.position, a=pan + (visit ? .45 : 2.68) + travel*.44;
    camera.position.set(p.x+Math.sin(a)*36,14+tilt*10,p.z+Math.cos(a)*36);
    camera.lookAt(p.x,7,p.z);
    detail.textContent = (visit ? '驶往浦西' : '驶往浦东') + ' · ' + Math.ceil(34*(1-travel)) + ' 秒';
    if (travel >= 1) leaveVisit(true);
    return;
  }
  const path=road[visit-2], length=path.getLength(), car=player.car!;
  speed = clamp(speed + dt*(down('Space') ? -21 : forward*8 - 1.1),0,SPECS[car.kind].top);
  travel += dt*speed; shift.metres += dt*speed;
  const t=clamp(travel/length,0,1), p=path.getPointAt(t), dir=path.getTangentAt(t);
  offset = clamp(offset + dt*steer*Math.min(4,speed*.45),-1.15,1.15);
  p.x -= dir.z*offset; p.z += dir.x*offset;
  car.group.position.copy(p); car.group.rotation.set(0,Math.atan2(dir.x,dir.z),0);
  if (car.kind === 'ebike') mount(player.m.group,car);
  const chase = dir.clone().applyAxisAngle(new THREE.Vector3(0,1,0),pan);
  camera.position.copy(p).addScaledVector(chase,car.kind==='ebike'?-5:-8);
  camera.position.y += 3.1+tilt*2;
  camera.lookAt(p.x,p.y+1.2,p.z);
  detail.textContent='延安高架 · ' + Math.round(speed*3.6) + ' km/h · 剩 ' + Math.max(0,Math.ceil(length-travel)) + ' 米';
  if (t >= 1) leaveVisit(true);
}

// ---- camera
const look = new THREE.Vector3(player.x, 1.5, player.z);
function updateCamera(dt: number) {
  const m = me(), c = player.car, v = Math.abs(c?.v ?? 0);
  look.lerp(new THREE.Vector3(m.x, c ? 1.5 : 1.55, m.z), look.distanceTo(new THREE.Vector3(m.x, 1.5, m.z)) > 30 ? 1 : 1 - Math.exp(-dt * 16));
  let d = c ? (c.kind === 'ebike' ? 5 : big(c) ? 13 : 7.2) + v * 0.06 : 4.2;
  const flat = d * Math.cos(pitch), x = look.x + Math.sin(yaw) * flat, z = look.z + Math.cos(yaw) * flat;
  const full = d, free = walls.ray(look.x, look.z, x, z, true);
  if (free < 1 && look.y + Math.sin(pitch) * d < 12) d = Math.max(1.2, d * free - 0.4);
  const lift = c ? (full - d) * 0.55 : 0; // backed against a wall: rise over the roof instead of clipping into it
  camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * d, Math.max(0.5, look.y + 0.5 + Math.sin(pitch) * d + lift), look.z + Math.cos(yaw) * Math.cos(pitch) * d);
  if (tube) camera.position.y = Math.min(camera.position.y, 4.1);
  if (shake > 0.002) { camera.position.x += Math.sin(time.value * 71) * shake; camera.position.y += Math.sin(time.value * 93) * shake * 0.7; shake *= Math.exp(-dt * 7); }
  camera.lookAt(look.x, look.y + 0.5, look.z);
  const fov = 62 + v * 0.35;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
}

// ---- HUD and minimap
const S = 0.7, base = document.createElement('canvas');
base.width = (map.bounds.maxX - map.bounds.minX) * S;
base.height = (map.bounds.maxZ - map.bounds.minZ) * S;
const mx = (x: number) => (x - map.bounds.minX) * S, mz = (z: number) => (z - map.bounds.minZ) * S;
{
  const g = base.getContext('2d')!;
  const poly = (r: P2[], close = true) => { g.beginPath(); r.forEach((p, i) => (i ? g.lineTo(mx(p[0]), mz(p[1])) : g.moveTo(mx(p[0]), mz(p[1])))); if (close) g.closePath(); };
  g.fillStyle = '#23272f'; g.fillRect(0, 0, base.width, base.height);
  g.fillStyle = '#24402f'; for (const r of map.green) { poly(r); g.fill(); }
  g.fillStyle = '#1b4a78'; for (const r of map.water) { poly(r); g.fill(); }
  g.fillStyle = '#3a404c'; for (const b of map.buildings) { poly(b.p); g.fill(); }
  g.fillStyle = '#c9893a'; for (const l of Object.values(map.landmarks)) { poly(l.p); g.fill(); }
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#aab2c0';
  for (const r of map.roads) { poly(r.p, false); g.lineWidth = Math.max(1.5, r.w * S * 0.7); g.stroke(); }
}
const mini = $('map') as HTMLCanvasElement, mg = mini.getContext('2d')!;
function toggleMap(big: boolean) {
  if (!playing || photo || shopOpen || shiftOpen || visit >= 0) return;
  mini.classList.toggle('big', big);
  $('mapbar').hidden = !big;
  if (big) { document.exitPointerLock?.(); resetControls(); }
  hudTimer = 0;
}
$('closeMap').onclick = () => toggleMap(false);
$('clearPin').onclick = () => { pin = null; toggleMap(false); };
mini.onclick = (event) => {
  if (!mini.classList.contains('big')) return toggleMap(true);
  const b = mini.getBoundingClientRect();
  const x = ((event.clientX - b.left) / b.width - 0.5) * 2000 / S;
  const z = ((event.clientY - b.top) / b.height - 0.5) * 1240 / S;
  let attraction = -1, best = 52;
  places.forEach((p,i) => { const d=distance(p,{x,z}); if (d<best) { best=d; attraction=i; } });
  pinPoint(x,z,attraction);
};
const destinations = $('destinations') as HTMLSelectElement;
places.forEach((p,i) => destinations.add(new Option(p.name,String(i))));
destinations.onchange = () => {
  if (!destinations.value) return;
  const i = Number(destinations.value);
  destinations.value = '';
  pinPoint(places[i].x,places[i].z,i);
};
function pinPoint(x:number,z:number,attraction:number) {
  const point = places[attraction] ?? {x,z};
  const node = attraction < 0 ? graph.nearest(x, z, usable)
    : visitorGraph.nearest(point.x, point.z, (_, i) => Number.isFinite(visitorReach[i]));
  if (node < 0 || (attraction < 0 && distance(graph.nodes[node], { x, z }) > 135)) { say('请选择附近有道路的地点'); toggleMap(false); return; }
  pin = { node, dist: visitorGraph.field(node, true), attraction, arrived: false };
  toggleMap(false);
  say('导航到' + (places[attraction]?.name ?? streetAt(node)) + (mission.stage === 'drop' ? '，送餐仍在计时' : ''), 3);
}
function drawMap(first: number, direct: boolean) {
  const roads = pin ? visitorGraph : graph;
  const big = mini.classList.contains('big'), w = big ? 1000 : 230, h = big ? 620 : 230, m = onMap(), k = big ? 0.5 : 1.25;
  if (mini.width !== w || mini.height !== h) { mini.width = w; mini.height = h; }
  mg.resetTransform();
  mg.fillStyle = '#23272f'; mg.fillRect(0, 0, w, h);
  mg.translate(w / 2, h / 2);
  if (!big) mg.rotate(yaw);
  mg.scale(k, k);
  if (big) mg.translate(-base.width / 2, -base.height / 2); else mg.translate(-mx(m.x), -mz(m.z));
  mg.drawImage(base, 0, 0);
  if (big) {
    $('clearPin').hidden = !pin;
    $('mapnote').textContent = pin ? '蓝线 · 自定义导航' : '点击导航　◆ 可互动　虚线 · 后续配送';
    const occupied: { x: number; z: number }[] = [];
    for (const [x,z,label] of [[-1260,-625,'和安里'],[-1250,-310,'南京东路'],[-950,-90,'外滩'],[-165,-432,'东方明珠'],[210,-50,'陆家嘴'],[412,273,'上海中心'],[572,158,'环球金融中心'],[-600,60,'黄 浦 江'],[-1070,-780,'外白渡桥'],[-260,630,'人民路隧道']] as const) {
      mg.font = 'bold 38px sans-serif'; mg.textAlign = 'center';
      mg.strokeStyle = '#101626'; mg.lineWidth = 9; mg.lineJoin = 'round';
      mg.strokeText(label, mx(x), mz(z)); mg.fillStyle = '#fff3d6'; mg.fillText(label, mx(x), mz(z));
      occupied.push({x,z});
    }

    const icon = (x: number, z: number, label: string, color: string) => {
      if (Math.abs(x) > 1370 || Math.abs(z) > 825 || occupied.some(p => distance(p, {x,z}) < (label === 'P' ? 385 : 212))) return;
      occupied.push({x,z}); mg.fillStyle = color; mg.beginPath(); mg.arc(mx(x), mz(z), 19, 0, 7); mg.fill();
      mg.fillStyle = '#101626'; mg.font = 'bold 25px sans-serif'; mg.fillText(label, mx(x), mz(z)+9);
    };
    for (const p of places) {
      const x=mx(p.x), z=mz(p.z);
      occupied.push(p);
      mg.fillStyle='#68f1ce'; mg.strokeStyle='#102637'; mg.lineWidth=5;
      mg.beginPath(); mg.moveTo(x,z-17); mg.lineTo(x+14,z); mg.lineTo(x,z+17); mg.lineTo(x-14,z); mg.closePath(); mg.fill(); mg.stroke();
    }
    for (const s of street.stalls) icon(s.x, s.z, '食', '#ffbb72');
    for (const s of street.lots) icon(s.x, s.z, 'P', '#8dc6ec');
  }
  function route(n: number, leg: Journey, color: string, dashed: boolean) {
    mg.strokeStyle = color; mg.lineWidth = (dashed ? 3 : 4) / k; mg.lineJoin = 'round';
    mg.setLineDash(dashed ? [10/k,6/k] : []);
    mg.beginPath();
    if (!dashed) mg.moveTo(mx(m.x), mz(m.z));
    for (let i = 0; n >= 0 && i < graph.nodes.length; i++) {
      const q = roads.nodes[n];
      mg.lineTo(mx(q.x), mz(q.z));
      n = roads.next(n, leg.dist);
    }
    mg.stroke(); mg.setLineDash([]);
  }
  const active = pin ?? mission;
  if (big && !pin) {
    let n = mission.node;
    for (const leg of preview) { route(n, leg, '#ffb879', true); n = leg.node; }
  }
  route(direct ? -1 : first, active, pin ? '#53d3ff' : '#ffc21a', false);
  const dot = (x: number, z: number, r: number, c: string) => { mg.fillStyle = c; mg.beginPath(); mg.arc(mx(x), mz(z), r / k, 0, 7); mg.fill(); };
  for (const p of PORTALS) dot(p.from[0], p.from[1], 5, '#5ad0ff');
  for (const c of cars) if (c.driver === 'cop') dot(c.x, c.z, 5, Math.sin(time.value * 12) > 0 ? '#ff3040' : '#4070ff'); else if (c.kind === 'ebike' && c.driver === 'none') dot(c.x, c.z, 4, '#7dff8a');
  if (big && !pin) preview.forEach(({node}, i) => {
    const v = graph.nodes[node];
    dot(v.x, v.z, 10, '#ffbc7e'); mg.fillStyle = '#101525'; mg.font = 'bold 28px sans-serif';
    mg.fillText(String(i + 1), mx(v.x), mz(v.z) + 10);
  });
  const t = (pin && places[pin.attraction]) || graph.nodes[active.node];
  if (pin && places[pin.attraction]) {
    const n = direct ? m : roads.nodes[pin.node];
    mg.beginPath(); mg.moveTo(mx(n.x),mz(n.z)); mg.lineTo(mx(t.x),mz(t.z)); mg.stroke();
  }
  dot(t.x, t.z, 7, pin ? '#53d3ff' : '#ffc21a');
  mg.translate(mx(m.x), mz(m.z)); mg.rotate(-m.h + Math.PI); mg.scale(1 / k, 1 / k);
  mg.fillStyle = '#fff'; mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(6, 7); mg.lineTo(0, 3); mg.lineTo(-6, 7); mg.fill();
}
let hudTimer = 0, lastSave = '', lastMenu = '';
function updateHud(dt: number) {
  if ((hudTimer -= dt) > 0) return;
  visitPrompt();
  hudTimer = 0.05;
  const active = pin ?? mission, spot = onMap(), c = player.car;
  const pos = tube ? { x: tube.to[0], z: tube.to[1] } : spot;
  const roads = pin ? visitorGraph : graph;
  const nav = directions(roads, pos, active, c ? spot.h : yaw + Math.PI, walls);
  const place = pin && places[pin.attraction];
  const last = !!place && !tube && distance(pos, place) <= 24 && walls.ray(pos.x, pos.z, place.x, place.z) === 1;
  const remain = last && place ? distance(pos,place) : nav.metres + (place ? distance(place,roads.nodes[active.node]) : 0);
  const d = Math.round(remain + (tube ? Math.max(0, TUNNEL.len - along(me())) : 0));
  const i = graph.nearest(pos.x, pos.z, usable);
  drawMap(nav.first, last);
  const guide = $('guide');
  guide.classList.toggle('custom', !!pin);
  const hint = tube ? '↑ 沿隧道直行' : last ? '前往蓝点' : nav.hint;
  guide.textContent = pin?.arrived && place ? '◎ 已到达 ' + place.name
    : pin ? (place?.name ?? streetAt(pin.node)) + ' · ' + d + ' 米　' + hint.replace('黄线', '蓝线') : hint;
  $('stars').textContent = '★'.repeat(wanted) + '☆'.repeat(5 - wanted);
  $('stars').classList.toggle('hot', wanted > 0);
  $('money').textContent = `¥${money}`;
  $('done').textContent = `口碑 ${rating.toFixed(1)}${mission.done ? ` · 已送 ${mission.done} 单` : ''}`;
  const save = JSON.stringify({ money, done: mission.done, rating: +rating.toFixed(3), parts });
  if (save !== lastSave) { lastSave = save; try { localStorage.setItem(SAVE, save); } catch { /* private mode: play on without saving */ } }
  $('speed').textContent = c ? `${Math.round(Math.abs(c.v) * 3.6)} km/h` : '';
  $('street').textContent = tube ? `人民路隧道，距出口 ${Math.max(0, Math.round(TUNNEL.len - along(me())))} 米` : graph.nodes[i].e.find((e) => e.name)?.name ?? '';
  const K = KINDS[mission.kind], soup = isSoupy(mission.kind);
  $('kind').textContent = K.label; $('kind').style.background = K.color;
  const stop = stops.length ? ' · 余 ' + (stops.length + 1) + ' 站' + (isTouch ? '（点此换序）' : '（Tab 换序）') : '';
  const rem = pin ? '' : '，' + d + ' 米';
  $('job').textContent = mission.stage === 'pickup' ? '取餐 · ' + mission.food + '（' + mission.street + rem + '）'
    : '送往 ' + mission.street + rem + ' · ' + Math.ceil(mission.left) + ' 秒' + (soup ? ' · 完好 ' + Math.ceil(mission.whole) + '%' : '') + stop;
  $('clock').style.transform = `scaleX(${mission.stage === 'drop' ? clamp(mission.left / mission.total, 0, 1) : 0})`;
  const menu = mission.stage === 'pickup' ? mission.offers.map((o, k) => `<li class="${k === mission.taken ? 'on' : ''}"><b>${k + 1}</b><em style="color:${KINDS[o.kind].color}">${KINDS[o.kind].label}</em>${o.food} → ${o.dropStreet}<span>${(o.length / 1000).toFixed(1)} 公里 · ${o.limit} 秒 · ¥${o.pay}</span></li>`).join('') : '';
  if (menu !== lastMenu) { lastMenu = menu; $('offers').innerHTML = menu; }
  $('task').classList.toggle('late', mission.stage === 'drop' && mission.left < 15);
  const near = !c && cars.some((q) => distMe(q) < (big(q) ? 6.7 : 4.2));
  $('msg').classList.toggle('on', time.value < msgUntil || near);
  if (near && time.value >= msgUntil) $('msg').textContent = isTouch ? '点“上下车”骑上' : '按 E 上车';
}

// ---- main loop
const shot = params.get('cam')?.split(',').map(Number); // ?cam=x,y,z,tx,ty,tz for fixed views
function step(dt: number) {
  if (!shiftOpen && !shopOpen && !photo) updateTunnel(dt);
  time.value += dt;
  const ridden = player.car, health = ridden?.hp ?? 0;
  if (playing && !photo && !shopOpen && !shiftOpen) {
    shift.seconds += dt;
    if (visit < 0) shift.metres += (player.car ? Math.abs(player.car.v) : walking) * dt;
  }
  if (photo || shopOpen || shiftOpen || visit >= 0) { /* the job, the police and the rider wait */ }
  else if (playing) { updatePlayer(dt); updatePortals(); updateMission(dt); updateGreeters(dt); updatePolice(dt); }
  else player.m.move(0, dt, !shot && time.value % 12 < 5 ? 'text' : 'idle'), player.m.group.position.set(player.x, 0, player.z), player.m.group.rotation.set(0, player.h, 0);
  for (const c of cars) if (c.driver === 'ai') { if (!tube) driveAI(c, dt); } else if (c.driver === 'none' && !waiting(c)) {
    moveCar(c, 0, 0, true, dt);
    if (c.kind === 'ding' && distMe(c) > 120) { const k = tramNear(c.x, c.z), a = tramLine()[k], b = tramLine()[(k + 2) % tramLine().length]; Object.assign(c, { x: a[0], z: a[1], h: Math.atan2(b[0] - a[0], b[1] - a[1]), v: 0, leg: k, driver: 'ai', hp: 100 }); }
    if (c.kind === 'trolley' && distMe(c) > 170 && returnToWire(c)) { c.driver = 'ai'; c.hp = 100; }
    if (c.mate && distMe(c) > 170) { const n = nodeNear(120, 260); if (n >= 0 && placeOnRoad(c, n)) { c.driver = 'ai'; c.hp = 100; } } // out of sight, back to work
  }
  collideCars();
  if (!tube) {
    for (const c of cars) if (c.driver !== 'ai' && !waiting(c)) ashore(c);
    ashore(player); // on foot; riding, it follows the vehicle
    for (const p of peds) ashore(p);
    for (const o of officers) if (o.out) ashore(o);
  }
  if (ridden && ridden === player.car && health - ridden.hp > 1.5) { sound?.crash(health - ridden.hp); spill((health - ridden.hp) * 2.2); shake = Math.min(0.35, shake + (health - ridden.hp) * 0.018); }
  if (!tube) for (const p of peds) updatePed(p, dt);
  for (const c of cars) {
    c.group.position.set(c.x, 0, c.z);
    // weight transfer, wheel spin and steering
    const acc = clamp((c.v - c.pv) / dt, -14, 10), yawRate = wrap(c.h - c.ph) / dt, k = Math.min(1, dt * 7), bike = c.kind === 'ebike';
    c.pv = c.v; c.ph = c.h;
    c.steer += (clamp(Math.abs(c.v) > 1 ? (yawRate * 2.8) / c.v : 0, -0.5, 0.5) - c.steer) * k;
    c.spin += (c.v * dt) / (bike ? 0.235 : big(c) ? 0.48 : 0.335);
    const roll = clamp(yawRate * c.v * (bike ? -0.075 : 0.0055), -0.5, 0.5);
    c.group.rotation.set(c.group.rotation.x + ((bike ? 0 : -acc * 0.0028) - c.group.rotation.x) * k, c.h, c.group.rotation.z + (roll - c.group.rotation.z) * k);
    if (c.kind === 'trolley') { const had = c.wired; c.wired = trackPoles(c.group, c.v, dt); if (c === player.car && had && !c.wired) say('辫子脱线了，改用电瓶慢慢开', 3); }
    if (c.brake) c.brake.visible = c.driver !== 'none' && (acc < -2.5 || Math.abs(c.v) < 0.4);
    const elevatedRide = c === player.car && (visit === 2 || visit === 3);
    if (elevatedRide) {
      c.spin += speed * dt / (bike ? 0.235 : 0.335);
      if (c.brake) c.brake.visible = down('Space') || speed < .4;
    }
    const seen = camDist(c), small = !elevatedRide && seen > 110; // from the camera, which photo mode takes far from the player
    c.wheels.forEach((w, i) => { w.visible = !small; if (small) return; w.rotation.y = i < 2 ? c.steer : 0; w.children[0].rotation.x = c.spin; });
    if (c === player.car && bike) { mount(player.m.group, c); player.m.ride(dt); }
    if (c.mate) {
      const g = c.mate.group;
      const d = seen, far = d > 150, manned = c.driver === 'ai' || c.driver === 'film'; // a dot by then: the headlamp glow is all that shows
      g.visible = manned && !far; c.group.visible = !far || !manned;
      if (g.visible) { mount(g, c); c.mate.lod(camDist(c)); if (d < 70) c.mate.ride(dt); }
    }
    c.siren.forEach((m, i) => (m.material as THREE.MeshBasicMaterial).color.setHex(i ? 0x1040ff : 0xff1020).multiplyScalar(wanted && Math.sin(time.value * 14 + i * Math.PI) > 0 ? 5 : 0.3));
  }
}
let last = performance.now(), frames = 0, fpsAt = last;
let slow = 0, held = false;
/** Headlights, brake lights and sirens near the camera. */
function carLamps() {
  const list: CarLamp[] = [];
  for (const c of cars) {
    if (c.driver === 'none' || Math.abs(c.x - camera.position.x) > 185 || Math.abs(c.z - camera.position.z) > 185) continue;
    const L = SPECS[c.kind].len / 2, s = Math.sin(c.h), k = Math.cos(c.h), at = (f: number) => ({ x: c.x + s * f, z: c.z + k * f, h: c.h });
    const cold = ['ev', 'm3', 'my', 'police'].includes(c.kind), p = c.kind === 'ebike' ? (c === player.car ? 1.9 : 1) : 1.35;
    list.push({ ...at(L - 0.3), kind: 0, size: 1, color: cold ? [p * 0.9, p * 0.97, p * 1.1] : [p, p * 0.9, p * 0.7] });
    list.push({ ...at(-L - 0.9), kind: 1, size: c.brake?.visible ? 5 : 2.6, color: c.brake?.visible ? [0.75, 0.035, 0.018] : [0.3, 0.012, 0.006] });
    if (c.driver === 'cop' && wanted) { const red = Math.sin(time.value * 14) > 0; list.push({ ...at(0), kind: 1, size: 16, color: red ? [1.3, 0.05, 0.06] : [0.06, 0.18, 1.5] }); }
  }
  return list;
}
const crowds = [promenadeCrowd(), buildBund(map, walls, street, sunk)].filter((c) => c !== null);
/** Everyone and everything the crowds make way for. */
function movers() {
  const list = [{ x: player.x, z: player.z, r: 0.3, v: 1.4 }];
  if (player.car) list.length = 0;
  for (const c of cars) if (c.driver !== 'none' || Math.abs(c.v) > 0.3 || c === player.car) list.push({ x: c.x, z: c.z, r: c.kind === 'ebike' ? 0.5 : c.kind === 'ding' ? 2.2 : 1.6, v: c.v });
  for (const p of peds) list.push({ x: p.x, z: p.z, r: 0.15, v: 0 });
  return list;
}
/** Advance and draw one frame, from a fixed `view` (x, y, z, target) if given. */
function tick(dt: number, view = shot) {
  if (visit >= 4) { shift.seconds += dt; visitView(dt); composer.render(); return; }
  step(dt);
  skyTime(dt);
  river(dt);
  if (view) { camera.position.set(view[0], view[1], view[2]); camera.lookAt(view[3], view[4], view[5]); }
  else if (visit >= 0) visitView(dt);
  else if (photo) flyCamera(photo, dt);
  else if (!playing) {
    const sway = reduced.matches ? 0 : Math.sin(time.value * 0.22) * 0.055;
    const narrow = camera.aspect < 1, a = 0.11 + sway, d = narrow ? 5 : 3.85;
    const x = player.x - d * Math.cos(a), z = player.z - d * Math.sin(a);
    const angle = a - (narrow ? 0.19 : 0.48);
    camera.position.set(x, 1.04, z);
    camera.lookAt(x + Math.cos(angle) * 10, narrow ? 3.1 : 2.49, z + Math.sin(angle) * 10);
  } else {
    updateCamera(dt);
    if (transition > 0) {
      transition = Math.max(0, transition - dt * 1.25);
      const f = THREE.MathUtils.smoothstep(transition, 0, 1);
      camera.position.lerp(openingPosition, f); camera.quaternion.slerp(openingAngle, f);
    }
  }
  const eye = view || photo || visit >= 0 ? camera.position : me();
  street.update(eye.x, eye.z, dt);
  updateStalls(dt, eye);
  updateCast();
  updateHud(dt);
  updateShow(dt);
  updateWeather(dt);
  { const list = movers(); camera.updateMatrixWorld(); for (const c of crowds) c.update(dt, camera, list); }
  let shore = 999;
  for (const v of street.views) shore = Math.min(shore, camDist(v));
  mirror.tune(shore, quality.value, !!photo || !!view || !playing || visit >= 0);
  if (sound) {
    const c = player.car, cop = Math.min(...cars.filter((q) => q.driver === 'cop').map(distMe), 999);

    sound.update({
      drive: c && { v: visit === 2 || visit === 3 ? speed : c.v, type: c.kind === 'ebike' ? 'bike' : ['ev', 'm3', 'my', 'trolley', 'ding'].includes(c.kind) ? 'electric' : 'petrol', skid: c.kind !== 'ebike' && down('Space') && Math.abs(c.v) > 6 },
      walk: c ? 0 : walking, siren: wanted ? clamp(1 - cop / 180, 0, 1) : 0, river: clamp(1 - shore / 130, 0, 1), rain: rain.value,
      bells: 1 / (1 + (Math.hypot(me().x - CUSTOM_HOUSE[0], me().z - CUSTOM_HOUSE[1]) / 190) ** 2),
    }, dt);
  }
  { const c = player.car, free = playing && !view && !photo && visit < 0 && !tube; veil.on.value += ((free ? 1 : 0) - veil.on.value) * Math.min(1, dt * 6); veil.eye.value.copy(camera.position); veil.to.value.set(me().x, c ? 1.2 : 1.0, me().z); }
  for (const c of crowds) for (const p of c.near) shadows.add(p.x, p.z, 1.72, 0.32, true, 1);
  if (!player.car) shadows.add(player.x, player.z, 1.75, 0.34, true);
  else if (player.car.kind === 'ebike') shadows.add(player.x, player.z, 1.5, 0.5, true);
  for (const p of [...peds, ...officers.filter((o) => o.out)]) if (Math.abs(p.x - camera.position.x) + Math.abs(p.z - camera.position.z) < 90) shadows.add(p.x, p.z, 1.72, 0.32, true);
  for (const c of cars) if (c.mate && c.driver === 'ai' && Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) < 90) shadows.add(c.x, c.z, 1.5, 0.5, true);
  shadows.done();
  drawCarLamps(renderer, camera.position.x, camera.position.z, carLamps());
  composer.render();
  if (photo?.snap) { photo.snap = false; snap(); }
}
function frame(now: number) {
  if (held) return; // scripts/film drives the clock itself
  const dt = clamp((now - last) / 1000, 0.001, 0.05); // the first frame can be stamped at or before `last`; zero would divide the vehicle tilt into NaN
  last = now;
  tick(dt);
  frames++;
  if (now - fpsAt > 1000) {
    const fps = (frames * 1000) / (now - fpsAt);
    document.body.dataset.fps = String(Math.round(fps));
    frames = 0; fpsAt = now;
    sharpness.note(fps, playing && !shot && document.hasFocus() && !document.hidden);
  }
  requestAnimationFrame(frame);
}
{ // build every shader now, including those for things not yet in sight; otherwise each new street starts with a stutter
  const say = (f: number) => progress('准备画面', 88 + 11 * f);
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  say(0); await breathe();
  renderer.setRenderTarget(composer.readBuffer);
  let done = false;
  renderer.compileAsync(scene, camera).then(() => { done = true; });
  renderer.setRenderTarget(null);
  for (const t0 = performance.now(); !done && performance.now() - t0 < 15000;) {
    const all = renderer.info.programs ?? [];
    say(0.35 * all.filter((q) => (q as unknown as { isReady(): boolean }).isReady()).length / Math.max(1, all.length));
    await new Promise((r) => setTimeout(r, 60));
  }
  // and draw everything once, out of sight, so that all of it is already on the graphics card. The first draw with a material is the
  // slow one (the driver finishes its shader then), so those go one by one, and the page stays alive in between
  const tiny = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(16, 16, THREE.FloatType) }), put: [THREE.Object3D, boolean, boolean][] = [], drawn: THREE.Object3D[] = [], mirrors: THREE.Object3D[] = [];
  scene.traverse((o) => {
    put.push([o, o.visible, o.frustumCulled]);
    const draws = (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
    o.visible = !draws; o.frustumCulled = false;
    if (draws) (o instanceof Mirror ? mirrors : drawn).push(o);
  });
  const seen = new Set<unknown>(), program = (m: THREE.Material) => (renderer.properties.get(m) as { currentProgram?: { id: number } }).currentProgram?.id ?? m.uuid;
  const fresh = drawn.filter((o) => { const m = [(o as THREE.Mesh).material].flat()[0], k = `${program(m)} ${m.side} ${m.blending} ${m.depthWrite}`; return !seen.has(k) && seen.add(k); }), rest = drawn.filter((o) => !fresh.includes(o));
  const cut = (l: THREE.Object3D[], n: number) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n)), batches = [...cut(fresh, 4), ...cut(rest, 3200)];

  for (const m of mirrors) m.visible = true;
  let last = performance.now();
  for (const [i, batch] of batches.entries()) {
    if (batch.length > 4) for (const m of mirrors) m.visible = false;
    for (const o of batch) o.visible = true;
    renderer.setRenderTarget(tiny); renderer.render(scene, camera); renderer.setRenderTarget(null);
    for (const o of batch) o.visible = false;
    if (performance.now() - last > 60) { renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); say(0.35 + (0.65 * (i + 1)) / batches.length); await breathe(); last = performance.now(); }
  }
  tiny.dispose();
  for (const [o, v, f] of put) { o.visible = v; o.frustumCulled = f; }
}
for (const t of surfaces.tiles) renderer.initTexture(t);
if (button) { button.disabled = false; button.textContent = '开始接单'; button.style.removeProperty('--done'); }

// ---- the rest of the cast arrives during play and takes over from the stand-ins, out of the player's sight
const holders: { m: ReturnType<typeof makePerson>; bag?: boolean }[] = [...peds, ...greeters, ...officers, ...crewSlots, ...cars.filter((c) => c.mate).map((c) => ({ get m() { return c.mate!; }, set m(v) { c.mate = v; } }))];
const uploads: THREE.Texture[] = [], sight = new THREE.Frustum(), at = new THREE.Vector3();
let castTurn = 0;
function updateCast() {
  if (uploads.length) { renderer.initTexture(uploads.pop()!); return; } // one a frame
  if (tube || !holders.length) return;
  const i = castTurn++ % holders.length, h = holders[i], old = h.m;
  if (old.name === old.wanted) { holders.splice(i, 1); return; }
  if (!avatars.has(old.wanted)) return;
  if (old.group.visible && camDist(old.group.position) < 130 && sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsSphere(new THREE.Sphere(at.copy(old.group.position).setY(1), 1.5))) return;
  const m = makePerson(old.role, old.look, old.wanted);
  if (h.bag) m.carry(true);
  m.group.position.copy(old.group.position); m.group.rotation.copy(old.group.rotation); m.group.visible = old.group.visible;
  scene.add(m.group); scene.remove(old.group); reflectWithin(m.group, 32);
  h.m = m;
}
if (!avatars.has('officer')) restOfCast((n) => avatars.get(n)!.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; for (const t of [m?.map, m?.normalMap]) if (t && !uploads.includes(t)) uploads.push(t); }));
fullCast.then(async () => { for (const c of crowds) await c.load(scene); });
if (params.has('play') || shot) { playing = !shot; $('intro').remove(); if (playing) begin(); }
if (shot) beacon.visible = false;
if (shot) document.body.classList.add('shot');
if (import.meta.env.DEV) {
  Object.assign(window, { game: { get standins() { return holders.filter((h) => h.m.name !== h.m.wanted).length; }, get tunnel() { if (!tube) return null; const p = inTunnel(along(me()) + 10, 2.3); return p; }, sharpness, rainy(on: boolean | null) { rainForced = on; if (on !== null) rain.value = +on; }, take, quote, spill, parts, toggleShop, get rating() { return rating; }, set money(v: number) { money = v; }, scene, player, cars, peds, officers, street, walkLeft, mission, graph, walls, keys, step, tick, spawnCar, toggleCar, crime, renderer, composer, camera, beacon, hold() { held = true; }, show(on: boolean | null) { showForced = on; }, calm() { wanted = bust = unseen = 0; }, view(y: number, p: number) { yaw = y; pitch = p; lastLook = time.value; },
    get state() { return { x: me().x, z: me().z, h: me().h, v: player.car?.v ?? 0, wanted, money, portalArmed, cops: cars.filter((c) => c.driver === 'cop').length }; } } });
}
requestAnimationFrame(frame);
