import * as THREE from "three";
import { LOG_MIN } from "@/lib/cosmos";

/**
 * The cosmic camera, shared by every layer and updated first in each frame by CosmicRig.
 * World units in the cosmic canvas are D light years; the camera sits 1 unit from the target.
 */
export const cview = {
  logD: LOG_MIN,
  D: Math.pow(10, LOG_MIN),
  /** target, light years from the Sun (scene frame, double precision) */
  target: new THREE.Vector3(),
  /** camera position, light years from the Sun */
  camLy: new THREE.Vector3(),
  /** viewport height in CSS px and the vertical field of view, for sizing */
  heightPx: 800,
  fov: 50,
};

/** Place a layer whose contents are in light years, with its origin at `originLy` (from the Sun). */
export function placeLayer(g: THREE.Object3D, originLy: THREE.Vector3) {
  const k = 1 / cview.D;
  g.position.set((originLy.x - cview.target.x) * k, (originLy.y - cview.target.y) * k, (originLy.z - cview.target.z) * k);
  g.scale.setScalar(k);
}

const ORIGIN = new THREE.Vector3();
export const SUN_ORIGIN = ORIGIN;

/** Three.js objects are an external, mutable system: these helpers update them from frame loops. */
export function setOpacity(m: THREE.Material | THREE.Material[], v: number) {
  (Array.isArray(m) ? m : [m]).forEach((x) => (x.opacity = v));
}
export function setUniforms(m: THREE.ShaderMaterial, values: Record<string, number>) {
  for (const k in values) m.uniforms[k].value = values[k];
}

/** Pixels per light year at the target's distance. */
export const pxPerLy = () => cview.heightPx / (2 * Math.tan((cview.fov * Math.PI) / 360) * cview.D);
