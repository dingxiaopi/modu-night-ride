// Ocean liners on the Huangpu, modelled in Blender (scripts/ships/build-liner.py). Cabin fronts, names and lighting are done here.
import * as THREE from 'three';
import { vehiclePart } from './vehicles';

export const LINER = { len: 238, w: 32 };
let mats: { hull: THREE.Material; cabins: THREE.Material; glow: THREE.Material; pool: THREE.Material } | null = null;
function materials() {
  if (mats) return mats;
  const hull = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05, side: THREE.DoubleSide });
  hull.onBeforeCompile = (sh) => { // floodlit from her own decks, softer towards the water
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * mix(vec3(.17, .18, .23), vec3(.36, .32, .27), smoothstep(4., 20., vY)) * (.75 + .5 * smoothstep(40., 52., vY));')
      .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(.66, .63, .58));\n#include <opaque_fragment>');
  };
  const cabins = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  cabins.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position; vM = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vM; float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }').replace('#include <color_fragment>', `
      vec2 g = vec2((abs(vM.x) > abs(vM.z) ? vS.z : vS.x) / 2.7, (vS.y - 17.4) / 2.9), id = floor(g), f = fract(g), fw = fwidth(g) + 1e-4; float r = hs(id + 3.), sharp = 1. - smoothstep(.35, 1.1, max(fw.x, fw.y));
      vec3 warm = mix(vec3(1., .56, .24), vec3(1., .76, .48), hs(id + 9.)), wall = vec3(.4, .37, .33); float lit = step(.45, r), k = .2 + .5 * hs(id + 5.);
      // a recessed balcony: glazed door and curtain behind, a glass rail in front, white divisions between
      float door = step(.16, f.x) * step(f.x, .84) * step(.1, f.y) * step(f.y, .8), drape = step(f.x, .24 + .2 * hs(id + 1.));
      vec3 room = mix(vec3(.018, .022, .03), warm * k * mix(1., .55, drape), lit), c = mix(wall * mix(.14, .5 + .3 * k, lit), room, door);
      c = mix(c, c * .55 + vec3(.03, .045, .06), step(f.y, .4)); c = mix(c, vec3(.5), smoothstep(.02 + fw.y, .02, abs(f.y - .41)) * .7);
      c = mix(c, vec3(.5, .47, .42), max(1. - smoothstep(.05, .05 + fw.x, min(f.x, 1. - f.x)), step(.92, f.y)));
      vec3 far = mix(vec3(.11, .095, .085), warm * .34, lit * .75); diffuseColor.rgb = mix(mix(far, vec3(.22, .16, .105), smoothstep(1., 3., max(fw.x, fw.y))), c, sharp);`);
  };
  return (mats = { hull, cabins, glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.9, 1.9), side: THREE.DoubleSide }), pool: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.3, 1.3, 1.3) }) });
}
export function buildLiner(name: string, port: string) {
  const m = materials(), o = new THREE.Group(), part = (p: string, mat: THREE.Material) => new THREE.Mesh(vehiclePart(`liner/${p}`), mat);
  o.add(new THREE.LOD().addLevel(part('hull', m.hull), 0).addLevel(part('hull_far', m.hull), 750, 0.05), part('cabins', m.cabins), part('glow', m.glow), part('pool', m.pool));
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 256; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1a3a80';
  g.letterSpacing = '70px'; g.font = '800 124px "Songti SC", "PingFang SC", "Microsoft YaHei", serif'; g.fillText(name, 547, 68, 1000); g.letterSpacing = '8px'; g.font = '700 74px Georgia, serif'; g.fillText(port, 512, 194, 980);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const ink = new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.35 }), crop = (w: number, h: number, v0: number, v1: number) => { const p = new THREE.PlaneGeometry(w, h), uv = p.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i)); return p; };
  for (const s of [-1, 1]) { const a = new THREE.Mesh(crop(30, 3.6, 0.5, 1), ink), b = new THREE.Mesh(crop(24, 2.6, 0, 0.5), ink); a.rotation.y = b.rotation.y = (s * Math.PI) / 2; a.position.set(s * (LINER.w / 2 + 0.12), 12.2, 30); b.position.set(s * (LINER.w / 2 + 0.12), 12.2, -4); o.add(a, b); }
  const st = new THREE.Mesh(crop(16, 2, 0.5, 1), ink); st.rotation.y = Math.PI; st.position.set(0, 11.9, -LINER.len / 2 - 0.12); o.add(st);
  return o;
}
