// Converts data/osm-raw.json (OpenStreetMap, ODbL) into public/map.json.
// Units are metres. +x = east, +z = south, origin = 31.238N 121.497E.
import fs from 'node:fs';

const LAT0 = 31.238, LON0 = 121.497;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110950;
const BOUNDS = { minX: -1430, maxX: 1430, minZ: -890, maxZ: 890 };

const els = JSON.parse(fs.readFileSync('data/osm-raw.json', 'utf8')).elements;
const r1 = (v) => Math.round(v * 10) / 10;
const project = (g) => g.map((p) => [r1((p.lon - LON0) * KX), r1(-(p.lat - LAT0) * KZ)]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const signedArea = (r) => r.reduce((s, p, i) => {
  const q = r[(i + 1) % r.length];
  return s + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;
const centroid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const inside = ([x, z], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > z !== r[j][1] > z &&
      x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : undefined; };
const openRing = (r) => (r.length > 1 && same(r[0], r[r.length - 1]) ? r.slice(0, -1) : r);

// Join relation member ways into closed rings.
function rings(members, role) {
  const parts = members.filter((m) => m.geometry && (m.role || 'outer') === role).map((m) => project(m.geometry));
  const out = [];
  while (parts.length) {
    let ring = parts.shift();
    for (let joined = true; joined && !same(ring[0], ring[ring.length - 1]);) {
      joined = false;
      for (let i = 0; i < parts.length; i++) {
        const end = ring[ring.length - 1], p = parts[i];
        if (same(p[0], end)) ring = ring.concat(p.slice(1));
        else if (same(p[p.length - 1], end)) ring = ring.concat([...p].reverse().slice(1));
        else continue;
        parts.splice(i, 1);
        joined = true;
        break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) out.push(openRing(ring));
  }
  return out;
}

// Sutherland-Hodgman clip against the map bounds (with margin).
function clip(ring, m) {
  const planes = [
    [0, BOUNDS.minX - m, 1], [0, BOUNDS.maxX + m, -1],
    [1, BOUNDS.minZ - m, 1], [1, BOUNDS.maxZ + m, -1],
  ];
  let r = ring;
  for (const [axis, v, s] of planes) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const da = (a[axis] - v) * s, db = (b[axis] - v) * s;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([r1(a[0] + (b[0] - a[0]) * t), r1(a[1] + (b[1] - a[1]) * t)]);
      }
    }
    r = out;
  }
  return r;
}

// ---- water
const riverRing = openRing(project(els.find((e) => e.id === 71118583).geometry));
const water = els.filter((e) => e.type === 'way' && e.tags?.natural === 'water' && e.geometry)
  .map((e) => clip(openRing(project(e.geometry)), 1700)).filter((r) => r.length > 2 && Math.abs(signedArea(r)) > 80);
const riverSide = (p) => {
  // West bank = the river lies to the east at this latitude.
  const xs = [];
  for (let i = 0, j = riverRing.length - 1; i < riverRing.length; j = i++) {
    const a = riverRing[i], b = riverRing[j];
    if (a[1] > p[1] !== b[1] > p[1]) xs.push(a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
  }
  return xs.length && p[0] < (Math.min(...xs) + Math.max(...xs)) / 2 ? 'puxi' : 'pudong';
};

// ---- buildings
const LANDMARKS = { 40778038: 'pearl', 10691100: 'swfc', 165792123: 'tower', 376075961: 'jinmao' };
// Heights missing from OSM; approximate values for recognisable buildings.
const KNOWN = { 178407318: 32, 177998982: 30, 177995050: 70, 40779113: 50, 40778072: 48, 135840678: 196, 164971470: 230,
  164903482: 170, 166127743: 135, 166126956: 160, 164972435: 165, 10726438: 198.9 };
const rand = (id) => { const x = Math.sin((id % 100003) * 12.9898) * 43758.5453; return x - Math.floor(x); };

const estimated = { count: 0 };
const buildings = [], parts = [], landmarks = {};
for (const e of els) {
  const t = e.tags || {};
  const isPart = !!t['building:part'];
  if (!t.building && !isPart) continue;
  if (t.location === 'underground' || num(t.layer) < 0) continue;
  const outers = e.type === 'way' ? (e.geometry ? [openRing(project(e.geometry))] : []) : rings(e.members || [], 'outer');
  const holes = e.type === 'way' ? [] : rings(e.members || [], 'inner');
  for (const ring of outers) {
    if (ring.length < 3) continue;
    const area = Math.abs(signedArea(ring));
    if (area < 12) continue;
    const c = centroid(ring), side = riverSide(c);
    let h = num(t.height) ?? KNOWN[e.id];
    if (h === undefined && num(t['building:levels'])) h = num(t['building:levels']) * 3.7 + 1.5;
    if (h === undefined && isPart) continue;
    if (h === undefined) {
      estimated.count++;
      const k = rand(e.id);
      if (area < 90) h = 5 + k * 5;
      else if (side === 'puxi') h = area < 400 ? 9 + k * 8 : 14 + k * 16;
      else h = area < 400 ? 8 + k * 10 : area < 1200 ? 18 + k * 40 : 16 + k * 26;
    }
    const b = { id: e.id, h: r1(h), m: num(t.min_height) ?? 0, p: ring, side };
    const own = holes.filter((q) => inside(q[0], ring));
    if (own.length) b.o = own;
    if (t.name) b.n = t.name;
    if (LANDMARKS[e.id]) { landmarks[LANDMARKS[e.id]] = { c: c.map(r1), p: ring }; continue; }
    (isPart && !t.building ? parts : buildings).push(b);
  }
}
const inLandmark = (b) => Object.values(landmarks).some((l) => inside(centroid(b.p), l.p));
const keptParts = parts.filter((b) => !inLandmark(b));
// Where towers are mapped as parts, the outline becomes the podium.
for (const b of buildings) {
  const tall = keptParts.filter((p) => inside(centroid(p.p), b.p));
  if (tall.length && Math.max(...tall.map((p) => p.h)) >= b.h * 0.8) b.h = Math.min(b.h, 18);
}
// Floodlit heritage frontage: Puxi buildings close to the river.
const nearRiver = (p) => {
  let d = Infinity;
  for (let i = 0; i < riverRing.length; i++) {
    const a = riverRing[i], b = riverRing[(i + 1) % riverRing.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(p[0] - a[0] - dx * u, p[1] - a[1] - dz * u));
  }
  return d;
};
// Some buildings are mapped twice (way + relation, or outline + part): keep the taller copy.
const all = [];
for (const b of [...buildings.filter((q) => !inLandmark(q)), ...keptParts].sort((a, q) => q.h - a.h)) {
  const c = centroid(b.p), A = Math.abs(signedArea(b.p));
  const twin = all.some((q) => { const d = centroid(q.p), B = Math.abs(signedArea(q.p)); return q.m <= b.m && Math.hypot(c[0] - d[0], c[1] - d[1]) < 2.5 && Math.abs(A - B) < 0.12 * A; });
  if (!twin) all.push(b);
}
for (const b of all) {
  if (b.side === 'puxi' && b.h < 85 && Math.min(...b.p.map(nearRiver)) < 150) b.s = 'bund';
  else if (b.h > 60 || (b.side === 'pudong' && b.h > 14 && Math.abs(signedArea(b.p)) > 1400)) b.s = 'glass'; // towers and malls
  else b.s = b.side === 'puxi' ? 'old' : 'mid';
  delete b.side;
}

// ---- roads
const WIDTH = { trunk: 16, primary: 15, secondary: 12, tertiary: 9, residential: 7, unclassified: 7, service: 5,
  trunk_link: 7, primary_link: 7, secondary_link: 7, tertiary_link: 7, pedestrian: 6, footway: 2.6, path: 2, cycleway: 3, steps: 2.5 };
const roads = [], walks = [], elevated = [], tunnels = [];
for (const e of els) {
  const t = e.tags || {};
  if (e.type !== 'way' || !t.highway || !WIDTH[t.highway] || !e.geometry) continue;
  const lanes = num(t.lanes);
  const drive = !['pedestrian', 'footway', 'path', 'cycleway', 'steps'].includes(t.highway);
  const w = { k: t.highway, w: drive && lanes ? Math.max(5, lanes * 3.3) : WIDTH[t.highway], p: project(e.geometry) };
  if (t.name) w.n = t.name;
  if (t.oneway === 'yes') w.o = 1;
  if (t.tunnel && t.tunnel !== 'building_passage') { if (drive) tunnels.push(w); continue; }
  if (num(t.layer) < 0) continue;
  if (t.bridge) {
    if (num(t.layer) >= 2 || !drive) { elevated.push({ ...w, y: num(t.layer) >= 2 ? 10 : 6 }); continue; }
    w.b = 1;
  }
  if (t.area === 'yes') continue;
  (drive ? roads : walks).push(w);
}
const green = els.filter((e) => e.type === 'way' && e.geometry && (e.tags?.leisure === 'park' || e.tags?.landuse === 'grass'))
  .map((e) => openRing(project(e.geometry))).filter((r) => r.length > 2);

fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/map.json', JSON.stringify({ bounds: BOUNDS, landmarks, buildings: all, water, green, roads, walks, elevated }));

// ---- report
console.log({ buildings: all.length, estimatedHeights: estimated.count, water: water.length, green: green.length,
  roads: roads.length, walks: walks.length, elevated: elevated.length });
console.log('styles', all.reduce((a, b) => ((a[b.s] = (a[b.s] || 0) + 1), a), {}));
console.log('landmarks', Object.fromEntries(Object.entries(landmarks).map(([k, v]) => [k, v.c])));
const nodes = new Set(roads.flatMap((r) => r.p.map(String)));
for (const name of ['延安东路隧道', '人民路隧道']) {
  console.log(name, tunnels.filter((t) => t.n === name).flatMap((t) => [
    nodes.has(String(t.p[0])) ? `ENTRY ${t.p[0]} ${riverSide(t.p[0])}` : null,
    nodes.has(String(t.p.at(-1))) ? `EXIT ${t.p.at(-1)} ${riverSide(t.p.at(-1))}` : null]).filter(Boolean));
}
// Connected components, to check the street graph is actually drivable.
const parent = new Map();
const find = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
for (const r of roads) r.p.forEach((p, i) => {
  const k = String(p);
  if (!parent.has(k)) parent.set(k, k);
  if (i) parent.set(find(k), find(String(r.p[i - 1])));
});
const comps = {};
for (const k of parent.keys()) (comps[find(k)] ||= []).push(k);
console.log('graph components', Object.values(comps).sort((a, b) => b.length - a.length).slice(0, 6)
  .map((c) => `${c.length} nodes near ${c[0]} (${riverSide(c[0].split(',').map(Number))})`));
