import * as THREE from "three";
import { MOON_ELEMENTS } from "./moon-elements.gen";
import { MOONS, PARENT_RADIUS_KM, moonsOf, type MoonInfo } from "./moon-catalog";
import { sim } from "./store";

export { MOONS, moonsOf, type MoonInfo };

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const J2000_JD = 2451545.0;

export const MOON_TINT: Record<string, string> = {
  Phobos: "#9b8a78", Deimos: "#a89580", Io: "#f0dc84", Europa: "#efe4d2", Ganymede: "#c9bba6", Callisto: "#8f8273",
  Mimas: "#d8d4cf", Enceladus: "#ffffff", Tethys: "#ece9e4", Dione: "#e2ddd6", Rhea: "#d9d3cb", Titan: "#e0a85a",
  Hyperion: "#c2b09a", Iapetus: "#a09482", Miranda: "#d6d6d6", Ariel: "#e6e6e3", Umbriel: "#8d8c8a", Titania: "#c9c4be",
  Oberon: "#b5aba1", Proteus: "#8a8580", Triton: "#efd9d2", Nereid: "#b8b2ab", Charon: "#b3aaa2",
};

/** Scene layout of a moon around a body of scene radius `R`. Distances are log-compressed (order and eccentricity kept). */
export function moonLayout(m: MoonInfo, R: number, ringOuter?: number) {
  const ratio = m.aKm / PARENT_RADIUS_KM[m.parent];
  const base = ringOuter ? ringOuter + 0.35 : 1.6;
  const dist = R * (base + 0.6 * Math.log(Math.max(ratio, 3) / 3));
  const radius = Math.max(0.035, R * 0.55 * Math.sqrt(m.radiusKm / PARENT_RADIUS_KM[m.parent]));
  return { dist, radius, scale: dist / m.aKm };
}

/** Planet-centred position (km, J2000 ecliptic) from JPL Horizons osculating elements, written in scene axes. */
export function moonOffsetKm(name: string, t: number, out: THREE.Vector3) {
  const el = MOON_ELEMENTS[name];
  if (!el) return out.set(0, 0, 0);
  const [epoch, a, e, i, node, peri, M0, n] = el;
  const jd = J2000_JD + t / 86400;
  const M = ((((M0 + n * (jd - epoch)) % 360) + 360) % 360) * DEG;
  let E = M;
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cO = Math.cos(node * DEG), sO = Math.sin(node * DEG);
  const cw = Math.cos(peri * DEG), sw = Math.sin(peri * DEG);
  const cI = Math.cos(i * DEG), sI = Math.sin(i * DEG);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return out.set(x, z, -y); // ecliptic → scene axes
}

/** Moon offset from its parent in scene units: real orbit in the explorer, a simple circle on the cinematic splash. */
export function moonOffset(m: MoonInfo, layout: { dist: number; scale: number }, out: THREE.Vector3, t = sim.time) {
  if (!sim.realistic) {
    const a = m.id * 1.7 + (sim.cine * TAU) / (6 + 4 * Math.sqrt(Math.abs(m.periodDays)));
    return out.set(Math.cos(a) * layout.dist, Math.sin(a) * layout.dist * 0.08, -Math.sin(a) * layout.dist);
  }
  return moonOffsetKm(m.name, t, out).multiplyScalar(layout.scale);
}

/** Direction of a planet's north pole in scene axes, from the orbit plane of its innermost regular moon. */
export function poleFromMoons(parent: string): THREE.Vector3 | null {
  if (parent === "earth") {
    const eps = 23.4393 * DEG; // Earth's north pole sits at ecliptic longitude 90°, latitude 90° − obliquity
    return new THREE.Vector3(0, Math.cos(eps), -Math.sin(eps)); // ecliptic (0, sin ε, cos ε) → scene
  }
  const inner = moonsOf(parent).sort((a, b) => a.aKm - b.aKm)[0];
  const el = inner && MOON_ELEMENTS[inner.name];
  if (!el) return null;
  const i = el[3] * DEG, node = el[4] * DEG;
  const n = { x: Math.sin(i) * Math.sin(node), y: -Math.sin(i) * Math.cos(node), z: Math.cos(i) };
  // retrograde orbiters (Triton) are never the innermost here, so this normal is the planet's north pole
  return new THREE.Vector3(n.x, n.z, -n.y).normalize();
}
