// A flat, level mirror: draws the scene from below into a texture. Like three's Reflector, minus its slanted clipping plane, which
// does not work with a reversed depth buffer and is not needed here, since nothing reaches below the water.
import * as THREE from 'three';

export class Mirror extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  readonly target: THREE.WebGLRenderTarget;
  private eye = new THREE.PerspectiveCamera();
  constructor(geometry: THREE.BufferGeometry, width: number, height: number, material: THREE.ShaderMaterial) {
    super(geometry, material);
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    material.uniforms.tDiffuse.value = this.target.texture;
    material.uniforms.textureMatrix.value = new THREE.Matrix4();
  }
  private previous = new THREE.Matrix4();
  private skipped = 0;
  private maxSkip = 0;
  private zoom = 0;
  private inland = false;
  /** Use a smaller texture for blurred wet roads. Hysteresis avoids reallocating at the shoreline. */
  tune(shore: number, quality: string, full: boolean) {
    this.inland = shore > (this.inland ? 125 : 165);
    const scale = full || quality === 'fine' ? 1 : (quality === 'fast' ? 0.7 : 1) * (this.inland ? 0.55 : 1);
    const w = Math.max(1, Math.round(Math.min(1440, innerWidth) * scale));
    const h = Math.max(1, Math.round(Math.min(900, innerHeight) * scale));
    if (w !== this.target.width || h !== this.target.height) {
      this.target.setSize(w, h);
      this.zoom = 0;
    }
    this.maxSkip = full || quality === 'fine' ? 0 : quality === 'fast' ? 2 : 1;
  }
  /** What to leave out of the reflection; called before and after drawing it. */
  hide: (eye: THREE.Vector3, on: boolean) => void = () => {};
  override onBeforeRender = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => {
    const cam = camera as THREE.PerspectiveCamera, e = this.eye, level = this.matrixWorld.elements[13], m = cam.matrixWorld.elements;
    if (m[13] < level) return;
    // Only reuse a still camera's last image. Keep moving reflections aligned every frame.
    if (this.skipped < this.maxSkip && this.zoom === cam.fov && this.previous.equals(cam.matrixWorld)) {
      this.skipped++;
      return;
    }
    this.skipped = 0;
    this.zoom = cam.fov;
    this.previous.copy(cam.matrixWorld);
    e.position.set(m[12], 2 * level - m[13], m[14]);
    e.up.set(m[4], -m[5], m[6]);
    e.lookAt(m[12] - m[8], e.position.y + m[9], m[14] - m[10]);
    e.near = cam.near; e.far = cam.far; e.fov = cam.fov; e.aspect = cam.aspect;
    (e as unknown as { _reversedDepth: boolean })._reversedDepth = (cam as unknown as { _reversedDepth: boolean })._reversedDepth;
    e.updateMatrixWorld();
    e.projectionMatrix.copy(cam.projectionMatrix); e.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    (this.material.uniforms.textureMatrix.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse).multiply(this.matrixWorld);
    const to = renderer.getRenderTarget();
    this.visible = false; this.hide(cam.position, true);
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true); // or the clear would not reach the depth buffer
    if (!renderer.autoClear) renderer.clear(); // the composer turns automatic clearing off
    renderer.render(scene, e);
    renderer.setRenderTarget(to);
    this.visible = true; this.hide(cam.position, false);
  };
}
