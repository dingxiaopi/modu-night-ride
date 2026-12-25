// The phone in people's hands: a slab with a camera bump, and three screens (chat, camera upright, camera sideways) in one picture.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grab } from './load';

export type Screen = 'chat' | 'upright' | 'sideways';
/** Size of the phone, held upright; the screen faces +z. */
export const PHONE = { w: 0.074, h: 0.156, t: 0.0085 };
const W = 192, H = 384, CELL: Record<Screen, number> = { chat: 0, upright: 1, sideways: 2 };

function screens() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, zh = '"PingFang SC", "Microsoft YaHei", sans-serif';
  c.width = 1024; c.height = 512; // three cells of W x H; the rest is plain white for the case
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#e9ebee'; g.fillRect(0, 0, W, H); // chat
  g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, W, 44); g.fillStyle = '#1c1e22'; g.font = `600 17px ${zh}`; g.textAlign = 'center'; g.fillText('周末去哪儿', W / 2, 32);
  g.textAlign = 'left'; g.font = `13px ${zh}`;
  ([[0, '外滩人好多', 64], [1, '我到江边了', 106], [1, '拍给你看', 148], [0, '灯都亮了吗', 236], [1, '亮了！快来', 278]] as const).forEach(([mine, t, y]) => {
    const w = 26 + t.length * 13, x = mine ? W - 40 - w : 40;
    g.fillStyle = mine ? '#8fe070' : '#fff'; g.beginPath(); g.roundRect(x, y, w, 30, 7); g.fill();
    g.fillStyle = '#16181b'; g.fillText(t, x + 13, y + 20);
    g.fillStyle = mine ? '#e0a45a' : '#5a86c8'; g.beginPath(); g.roundRect(mine ? W - 34 : 10, y, 26, 26, 6); g.fill();
  });
  g.fillStyle = '#2a3560'; g.beginPath(); g.roundRect(62, 184, 90, 44, 6); g.fill(); g.fillStyle = '#d050c0'; g.fillRect(84, 192, 3, 30); g.fillStyle = '#ffd890'; for (let i = 0; i < 9; i++) g.fillRect(100 + i * 5, 222 - (i * 37 % 19) - 6, 4, (i * 37 % 19) + 6);
  g.fillStyle = '#f7f8f9'; g.fillRect(0, H - 48, W, 48); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(34, H - 39, 112, 28, 6); g.fill();
  const camera = () => { // controls round the viewfinder, drawn upright
    g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, 0, W, 34); g.fillRect(0, H - 84, W, 84);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(W / 2, H - 40, 19, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H - 40, 25, 0, 7); g.stroke();
    g.fillStyle = '#ffd23a'; g.font = `600 13px ${zh}`; g.textAlign = 'center'; g.fillText('照片', W / 2, H - 69); g.fillStyle = '#7d8390'; g.beginPath(); g.roundRect(18, H - 54, 28, 28, 5); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; for (const k of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(W * k, 34); g.lineTo(W * k, H - 84); g.moveTo(0, 34 + (H - 118) * k); g.lineTo(W, 34 + (H - 118) * k); g.stroke(); }
  };
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const draw = (m: CanvasImageSource | null) => {
    for (const k of [1, 2]) {
      g.save(); g.translate(k * W, 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.fillStyle = '#161a38'; g.fillRect(0, 0, W, H);
      if (m && k === 1) g.drawImage(m, 0, 0, W, H, 0, 0, W, H);
      if (m && k === 2) { g.save(); g.translate(W, 0); g.rotate(Math.PI / 2); g.drawImage(m, W, 0, H, W, 0, 0, H, W); g.restore(); } // stored on its side
      camera(); g.restore();
    }
    t.needsUpdate = true;
  };
  draw(null);
  grab('tex/phone.webp').then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }))).then(draw).catch((e) => console.warn(e));
  return new THREE.MeshBasicMaterial({ map: t, vertexColors: true });
}

let kit: { mat: THREE.Material; geo: Record<Screen, THREE.BufferGeometry> } | null = null;
function build() {
  const { w, h, t } = PHONE, part = (g: THREE.BufferGeometry, k: number, cell = -1) => {
    g = g.index ? g.toNonIndexed() : g;
    const uv = g.attributes.uv, c = new Float32Array(uv.count * 3).fill(k);
    for (let i = 0; i < uv.count; i++) if (cell < 0) uv.setXY(i, 0.95, 0.05); else uv.setXY(i, ((cell + 0.004 + uv.getX(i) * 0.992) * W) / 1024, 1 - ((1 - uv.getY(i)) * H) / 512);
    return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  const flip = (g: THREE.BufferGeometry, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  const make = (s: Screen) => mergeGeometries([
    part(new RoundedBoxGeometry(w, h, t, 3, 0.0042), 0.016), part(new RoundedBoxGeometry(w + 0.0012, h - 0.012, t * 0.45, 2, 0.0018), 0.14), // case and metal rim
    part(new RoundedBoxGeometry(0.031, 0.031, 0.003, 2, 0.0014).translate(-0.0165, h / 2 - 0.022, -t / 2 - 0.001), 0.03),
    ...[[-0.0235, 0.015], [-0.0095, 0.015], [-0.0165, 0.029]].flatMap(([x, y]) => [part(flip(new THREE.CylinderGeometry(0.0062, 0.0062, 0.002, 18), -t / 2 - 0.003).translate(x, h / 2 - y, 0), 0.11), part(flip(new THREE.CylinderGeometry(0.0044, 0.0044, 0.0024, 16), -t / 2 - 0.0033).translate(x, h / 2 - y, 0), 0.004)]),
    part(new THREE.PlaneGeometry(w - 0.005, h - 0.006).translate(0, 0, t / 2 + 0.0004), s === 'chat' ? 0.62 : 0.95, CELL[s]),
  ]);
  return { mat: screens(), geo: { chat: make('chat'), upright: make('upright'), sideways: make('sideways') } };
}
export function makePhone() { kit ??= build(); const m = new THREE.Mesh(kit.geo.chat, kit.mat); m.name = 'phone'; return m; }
export function showOn(phone: THREE.Mesh, s: Screen) { phone.geometry = kit!.geo[s]; }
