import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityMap, Way } from './nav';

export const places = [
  { x: -853.2, z: 317.5, name: '外滩轮渡', radius: 28 },
  { x: -155, z: 344, name: '浦东轮渡', radius: 26 },
  { x: -1152.8, z: 436.3, name: '延安高架', radius: 21 },
  { x: -1410.5, z: 560.6, name: '高架返程', radius: 17 },
  { x: -1161.9, z: -303.4, name: '春江茶室', radius: 9 },
  { x: -1145, z: -322, name: '永宁百货', radius: 9 },
  { x: -1402.3, z: -634.5, name: '和安里9号', radius: 5 },
];

/** Join the street graph at the existing junction, then pass between the
 * shop counters or around the railings on the way to the landing. */
export const approaches: Way[] = [
  { k: 'footway', w: 2, n: '和安里', p: [[-1372, -635], [places[6].x, places[6].z], [-1405.5, -634.5]] },
  { k: 'footway', w: 2, n: '浦东轮渡', p: [[-107.4, 302], [-117, 296], [-152, 326], [places[1].x, places[1].z]] },
  ...[4, 5].map(i => ({
    k: 'footway', w: 2, n: '南京东路', p: [[-1093.9, -323.3], [-1117, -322], [places[i].x, places[i].z]],
  } satisfies Way)),
];
/** A separate road surface. Only use the portion inside the playable rectangle. */
export function elevated(map: CityMap, back: boolean) {
  const links = map.elevated.filter((r) => r.k === 'trunk_link');
  const trunk = map.elevated.find((r) => r.k === 'trunk' && r.p[0][0] < map.bounds.minX === back)!;
  const link = links.find((r) => (back ? r.p[0][0] === trunk.p.at(-1)![0] : r.p.at(-1)![0] === trunk.p[0][0]))!;
  const pts = back ? [...trunk.p.slice(0, -1), ...link.p] : [...link.p.slice(0, -1), ...trunk.p];
  return new THREE.CatmullRomCurve3(pts.filter(([x]) => x > -1420).map(([x, z]) => new THREE.Vector3(x, 10.04, z)));
}

/** Small first-person interiors, built on first entry. Each room has its own
 * lights and geometry so the outdoor scene doesn't run through its walls. */
export function interior(index: number) {
  const home = index === 6,
    store = index === 5,
    room = new THREE.Scene();
  const timber = home ? 0x5b3021 : store ? 0x21334a : 0x185046;
  const ivory = home ? 0xe3c99d : 0xece2cd,
    gold = 0xbc8d48;
  const objects: THREE.BufferGeometry[] = [];
  function add(g: THREE.BufferGeometry, color: number) {
    const c = new THREE.Color(color),
      n = g.attributes.position.count,
      tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(tint, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    objects.push(g);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, col: number) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
  const cyl = (x: number, y: number, z: number, r: number, h: number, col: number) => add(new THREE.CylinderGeometry(r, r, h, 20).translate(x, y, z), col);
  const paper = (text: string, x: number, y: number, z: number, w: number, h: number, bg: string, ink: string) => {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')!;
    canvas.width = w < 1 ? 128 : 1024;
    canvas.height = Math.round((canvas.width * h) / w);
    const scale = canvas.width / 1024;
    ctx.scale(scale, scale);
    const height = canvas.height / scale;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(11, 11, 1002, height - 22);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = 'bold ' + Math.floor(height * 0.58) + 'px "Songti SC",serif';
    ctx.fillText(text, 512, height * 0.5, 920);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    room.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x, y, z), new THREE.MeshBasicMaterial({ map: t })));
  };
  for (let i = -5; i < 5; i++)
    for (let j = -5; j < 5; j++)
      box(i + 0.5, -0.052, j + 0.5, 0.996, 0.1, 0.996, home ? ((i + j) % 2 ? 0x905838 : 0x845132) : (i + j) % 2 ? 0xcbbfac : 0xd7cdbf);
  box(0, 4.1, 0, 10, 0.2, 10, ivory);
  for (const s of [-1, 1]) {
    box(0, 2, s * 5, 10, 4, 0.1, ivory);
    box(5 * s, 2, 0, 0.1, 4, 10, ivory);
    box(4.89 * s, 0.61, 0, 0.1, 1.22, 10, timber);
    box(4.82 * s, 1.25, 0, 0.14, 0.055, 10, gold);
    for (let j = -4; j <= 4; j += 2) {
      box(4.83 * s, 2, j, 0.2, 4, 0.17, timber);
      box(0, 3.9, j, 10, 0.18, 0.18, timber);
    }
    for (let j = -3; j <= 3; j += 2) {
      box(4.9 * s, 2.45, j, 0.08, 1.74, 1.52, 0x182640);
      for (let k = -1; k <= 1; k++) box(4.8 * s, 2.45, j + k * 0.48, 0.08, 1.8, 0.05, gold);
      box(4.8 * s, 2.5, j, 0.08, 0.05, 1.62, gold);
    }
    if (home && s > 0) {
      // A painted cupboard with a small television and brass drawer pulls.
      box(3.15, 0.62, -4.26, 2.45, 1.22, 1, timber);
      for (let j = 0; j < 3; j++) {
        box(3.15, 0.23 + j * 0.38, -3.72, 2.28, 0.33, 0.07, 0x824327);
        for (const x of [2.55, 3.75]) box(x, 0.23 + j * 0.38, -3.65, 0.17, 0.04, 0.09, gold);
      }
      box(3.12, 1.8, -4.24, 1.7, 1.15, 0.86, 0x282424);
      box(3, 1.8, -3.79, 1.29, 0.99, 0.05, 0x455560);
      for (const y of [1.6, 1.91]) add(new THREE.CylinderGeometry(0.075, 0.075, 0.1).rotateX(Math.PI / 2).translate(3.8, y, -3.77), gold);
      for (const k of [-1, 1]) add(new THREE.CylinderGeometry(0.014, 0.014, 0.98).rotateZ(k * 0.52).translate(3.12 - k * 0.23, 2.78, -4.24), gold);
      continue;
    }
    box(3.2 * s, 1.65, -4.56, 2.22, 3.3, 0.65, timber);
    for (let j = 0; j < 5; j++) {
      const y = 0.36 + j * 0.56;
      box(3.2 * s, y, -4.22, 2.1, 0.07, 0.65, gold);
      for (let k = 0; k < 8; k++) {
        const x = 3.2 * s + (k - 3.5) * 0.24,
          h = 0.25 + ((k * 7 + j * 3) % 5) * 0.04;
        const col = [0xd8b36d, 0xa54228, 0xffe8bc, 0x467967][(j + k) % 4];
        if (store || home) box(x, y + h / 2 + 0.03, -4.06, 0.21, h, 0.32, col);
        else {
          cyl(x, y + 0.18, -4.06, 0.096, 0.28, col);
          cyl(x, y + 0.33, -4.06, 0.1, 0.035, gold);
        }
      }
    }
    for (const z of [-2, 1.4]) {
      cyl(s * 2.7, 3.7, z, 0.022, 0.6, timber);
      cyl(s * 2.7, 3.32, z, 0.33, 0.24, gold);
      room.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 1) }))
          .translateX(s * 2.7)
          .translateY(3.18)
          .translateZ(z)
      );
      const light = new THREE.PointLight(0xffdeae, 5.2, 7);
      light.position.set(s * 2.7, 3, z);
      room.add(light);
    }
  }
  box(0, 1.9, -4.79, 4, 3.8, 0.22, timber);
  for (let j = -11; j <= 11; j++) box(j * 0.17, 1.86, -4.65, 0.026, 3.7, 0.05, gold);
  if (home) {
    // Old pendulum clock and couplets.
    box(0, 2.57, -4.53, 0.72, 1.64, 0.2, timber);
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 40).rotateX(Math.PI / 2).translate(0, 3, -4.39), 0xf4dcad);
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      box(0.246 * Math.sin(a), 3 + 0.246 * Math.cos(a), -4.34, 0.022, 0.044, 0.02, timber);
    }
    box(0.078, 3, -4.33, 0.16, 0.024, 0.02, timber);
    box(0, 3.105, -4.33, 0.024, 0.21, 0.02, timber);
    box(0, 2.36, -4.4, 0.025, 0.59, 0.04, gold);
    add(new THREE.CylinderGeometry(0.136, 0.136, 0.04, 24).rotateX(Math.PI / 2).translate(0, 2.05, -4.38), gold);
    for (const s of [-1, 1]) {
      const text = s === 1 ? '岁岁皆如意' : '年年有余庆';
      for (let j = 0; j < 5; j++) paper(text[j], s * 1.25, 3.4 - j * 0.39, -4.59, 0.39, 0.39, '#861b16', '#ffda8c');
    }
    box(0, 0.47, -2.53, 3.44, 0.12, 1.37, 0x744020);
    for (const x of [-1.37, 1.37]) for (const z of [-2.06, -3]) box(x, 0.22, z, 0.16, 0.46, 0.16, timber);
    for (const x of [-0.55, -0.22, 0.15, 0.55]) {
      cyl(x, 0.62, -2.47, 0.094, 0.18, ivory);
      cyl(x, 0.712, -2.47, 0.082, 0.008, 0x70351d);
    }
    box(0, 0.31, -3.84, 3.93, 0.51, 1.12, timber);
    box(0, 0.63, -3.77, 3.75, 0.16, 1, 0x977559);
    box(0, 1.06, -4.24, 3.9, 0.89, 0.19, 0x805e4a);
    for (const x of [-1.72, 1.72]) box(x, 0.78, -3.81, 0.25, 0.38, 1.1, timber);
    for (const x of [-1.12, 0.92]) box(x, 1.02, -4.01, 0.65, 0.64, 0.26, 0x9b3e30);
    box(0, 0.005, -2, 4.83, 0.01, 3.32, 0x883129);
    box(0, 0.012, -2, 4.55, 0.012, 3.07, 0xb98154);
    box(0, 0.02, -2, 4.36, 0.01, 2.92, 0x64231c);
  } else {
    paper(places[index].name, 0, 2.81, -4.59, 3.52, 0.83, store ? '#14283d' : '#13322c', '#ffdfa2');
    paper(store ? '一层　·　礼品与香氛' : '龙井　·　碧螺春　·　祁红', 0, 1.96, -4.58, 3.04, 0.44, '#30251e', '#ffedcd');
    if (store) {
      for (const side of [-1, 1]) {
        const x = side * 1.8;
        box(x, 0.45, -2.86, 2.63, 0.9, 1.2, timber);
        box(x, 0.94, -2.86, 2.7, 0.09, 1.25, gold);
        for (let i = -2; i <= 2; i++) {
          const col = [0x984831, 0x6952b4, 0x2e5f62, 0xa57064, 0x3a659a][i + 2];
          box(x + i * 0.45, 1.18, -2.82, 0.29, 0.39, 0.26, col);
          box(x + i * 0.45, 1.424, -2.82, 0.165, 0.1, 0.17, gold);
          box(x + i * 0.45, 1.18, -2.68, 0.18, 0.12, 0.01, ivory);
        }
        for (const s of [-1, 1]) box(x + s * 1.27, 1.33, -2.32, 0.032, 0.75, 0.032, gold);
        box(x, 1.72, -2.86, 2.63, 0.03, 1.2, gold);
        paper(side === 1 ? '东方香氛' : '甄选礼盒', x, 0.5, -2.24, 1.6, 0.38, '#102639', '#dbb477');
      }
    } else {
      box(0, 0.53, -2.48, 7.7, 1.06, 1.04, timber);
      box(0, 1.09, -2.48, 7.95, 0.12, 1.22, ivory);
      for (let j = -30; j <= 30; j++) box(j * 0.125, 0.53, -1.94, 0.04, 0.99, 0.045, gold);
    }
  }
  for (const s of [-1, 1]) {
    if (!store && !home) {
      cyl(s * 2.9, 1.32, -2.46, 0.2, 0.34, 0xb38554);
      for (let i = -2; i < 3; i++)
        add(
          new THREE.SphereGeometry(0.17, 10, 8)
            .scale(0.56, 2, 0.65)
            .rotateZ(i * 0.45)
            .translate(2.9 * s - i * 0.11, 1.67, -2.46),
          0x346038
        );
    }
    for (let j = 0; j < 2; j++) {
      const z = 0.1 + 2.35 * j,
        x = 3.55 * s;
      cyl(x, 0.37, z, 0.12, 0.74, gold);
      cyl(x, 0.77, z, 0.72, 0.1, timber);
      if (store) {
        box(x, 1.04, z, 0.55, 0.43, 0.55, 0xd6a86e);
        box(x, 1.27, z, 0.58, 0.07, 0.58, 0x6d2734);
      } else
        for (const side of [-1, 1]) {
          cyl(x, 0.91, z + side * 0.28, 0.093, 0.17, ivory);
          cyl(x, 0.997, z + side * 0.28, 0.08, 0.005, 0x513922);
          cyl(x, 0.24, z + side * 0.91, 0.19, 0.46, timber);
          cyl(x, 0.49, z + side * 0.91, 0.32, 0.08, 0x9d5334);
        }
    }
  }
  room.add(new THREE.Mesh(mergeGeometries(objects), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 })));
  room.add(new THREE.HemisphereLight(0xffefd8, 0xb59583, 1.12));
  return room;
}
