// Poles, trunks and foliage that come between the camera and the rider fade away, so the rider is never hidden.
import * as THREE from 'three';

/** `eye` and `to` are the ends of the sight line; `on` 0..1 fades the effect. */
export const veil = { eye: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, on: { value: 0 } };

/** `whole`: instanced posts go as one piece, with all that hangs on them. Otherwise only the part in the way goes; `tall` ignores height. */
export function seeThrough<T extends THREE.Material>(mat: T, how: 'whole' | 'tall' | 'part' = 'whole'): T {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey() + 'veil-' + how;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    Object.assign(sh.uniforms, { veilEye: veil.eye, veilTo: veil.to, veilOn: veil.on });
    const pars = 'uniform vec3 veilEye, veilTo; uniform float veilOn; varying float vVeil;';
    const amount = (point: string, flat: boolean, lo: string, hi: string) => `vec3 vq = ${point} - veilEye, vr = veilTo - veilEye; ${flat ? 'vq.y = vr.y = 0.;' : ''}
      float vt = dot(vq, vr) / max(dot(vr, vr), .01), vd = length(vq - vr * clamp(vt, 0., 1.)), vw = mix(${lo}, ${hi}, clamp(vt, 0., 1.)); float vk = smoothstep(vw, vw * .75, vd) * smoothstep(.98, .9, vt) * veilOn;`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <begin_vertex>', `#include <begin_vertex>
      vVeil = 0.;
      #ifdef USE_INSTANCING
      ${how === 'whole' ? `{ ${amount('(modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz', true, '1.1', '.8')} vVeil = vk; }` : ''}
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (veilOn > 0.) { ${how === 'whole' ? 'float vk = vVeil;' : amount('cameraPosition - vViewPosition * mat3(viewMatrix)', how === 'tall', '.6', '1.05')}
        if (vk * 1.02 > fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) + .01) discard; }`);
  };
  return mat;
}
