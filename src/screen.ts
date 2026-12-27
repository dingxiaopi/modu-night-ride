// The last step on the way to the screen. The scene is drawn at `scale` pixels per CSS pixel and enlarged here to the
// screen's own resolution with a sharp filter, so a slower machine loses a little detail instead of turning blocky.
import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Bicubic enlargement and gentle sharpening, on compressed values so that lamps neither ring nor bleed. */
export function sharpOutput() {
  const pass = new OutputPass(), m = pass.material as THREE.RawShaderMaterial;
  m.uniforms.grid = { value: new THREE.Vector2(1, 1) };
  const from = 'gl_FragColor = texture2D( tDiffuse, vUv );', body = m.fragmentShader;
  if (!body.includes(from)) throw new Error('OutputPass has changed');
  m.fragmentShader = body.replace(from, 'gl_FragColor = vec4( sharp( vUv ), 1. );').replace('void main() {', `
    uniform vec2 grid;
    vec3 tap( vec2 u ) { vec3 c = max( texture2D( tDiffuse, u ).rgb, 0. ); return c / ( 1. + max( c.r, max( c.g, c.b ) ) ); }
    vec3 sharp( vec2 uv ) {
      vec2 p = uv * grid - .5, f = fract( p ), i = floor( p ) + .5, f2 = f * f, f3 = f2 * f;
      vec2 w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1., w2 = -1.5 * f3 + 2. * f2 + .5 * f, w3 = .5 * f3 - .5 * f2, w = w1 + w2;
      vec2 a = ( i - 1. ) / grid, b = ( i + w2 / w ) / grid, d = ( i + 2. ) / grid;
      vec3 n = tap( vec2( b.x, a.y ) ), s = tap( vec2( b.x, d.y ) ), l = tap( vec2( a.x, b.y ) ), r = tap( vec2( d.x, b.y ) ), o = tap( b );
      float wn = w.x * w0.y, ws = w.x * w3.y, wl = w0.x * w.y, wr = w3.x * w.y, wo = w.x * w.y;
      vec3 c = ( n * wn + s * ws + l * wl + r * wr + o * wo ) / ( wn + ws + wl + wr + wo );
      vec3 lo = min( o, min( min( n, s ), min( l, r ) ) ), hi = max( o, max( max( n, s ), max( l, r ) ) );
      c += ( c - ( n + s + l + r ) * .25 ) * .22;
      c = clamp( c, lo, hi );
      return c / max( 1. - max( c.r, max( c.g, c.b ) ), 1e-3 );
    }
    void main() {`);
  pass.setSize = (w: number, h: number) => m.uniforms.grid.value.set(w, h);
  return pass;
}

/** Keeps the picture as sharp as the machine can manage: tries more pixels while there is time to spare, and backs off if that costs smoothness. */
export function steadyScale(start: number, most: number, resize: () => void) {
  let scale = Math.min(start, most), top = most, good = 0, bad = 0, calm = 0, wait = 15, tried = false;
  const set = (v: number) => { scale = v; resize(); good = bad = 0; };
  let ceiling = most;
  return {
    quality(mode: string) {
      ceiling = mode === 'fast' ? Math.min(1, most) : most;
      top = ceiling; calm = 0; tried = false; wait = 15;
      set(mode === 'fast' ? 0.85 : mode === 'fine' ? most : Math.min(start, most));
    },
    get scale() { return scale; },
    set,
    /** Once a second with the frame rate; `steady` is false while the page is in the background. */
    note(fps: number, steady: boolean) {
      if (!steady) { good = bad = 0; return; }
      bad = fps < 45 ? bad + 1 : 0; good = fps > 56 ? good + 1 : 0;
      if (++calm > wait) { calm = 0; top = Math.min(ceiling, top + 0.25); } // whatever slowed the machine down may be over
      if (bad >= 3 && scale > (fps < 28 ? 0.8 : 1)) { top = Math.max(fps < 28 ? 0.8 : 1, scale - 0.25); calm = 0; if (tried) wait = Math.min(900, wait * 2); tried = false; set(top); } // each failed attempt makes the next one wait longer
      else if (good >= 5 && scale < top) { tried = true; set(Math.min(top, scale + 0.25)); }
    },
  };
}
