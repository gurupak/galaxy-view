// One place that decides where things are and how they turn.
// Explorer: real positions (JPL elements) and real rotation, driven by sim.time = seconds since J2000.
// Splash: the cinematic row from the reference image, driven by sim.cine.
import * as THREE from "three";
import { PLANETS, angularVelocity, type MoonDef, type PlanetDef } from "./solar-data";
import { YEAR_S, helio, semiMajorAU } from "./ephemeris";
import { sim } from "./store";

const TAU = Math.PI * 2;
export const planetHeight = (p: PlanetDef) => p.radius + 0.18;

/** Scene position of a planet. Distances are compressed per planet (orbit/a); angles are real. */
export function planetPosition(def: PlanetDef, out: THREE.Vector3, t = sim.time) {
  if (sim.realistic) {
    const p = helio(def.key, t);
    const k = def.orbit / p.a; // keeps eccentricity, compresses distance
    return out.set(p.x * k, planetHeight(def), -p.y * k);
  }
  const a = def.startAngle + angularVelocity(def.orbit) * sim.cine;
  return out.set(Math.cos(a) * def.orbit, planetHeight(def), -Math.sin(a) * def.orbit);
}

/** Self-rotation angle from a sidereal period in hours. */
export function spinAngle(rotationHours: number, cinematicSpeed: number) {
  if (!sim.realistic) return sim.cine * cinematicSpeed * 0.3;
  const p = Math.abs(rotationHours) * 3600;
  return Math.sign(rotationHours) * TAU * ((sim.time % p) / p);
}

/** Moon orbital angle around its planet. Moon and Galilean moons use real mean longitudes. */
export function moonAngle(m: MoonDef) {
  if (!sim.realistic) return m.phase + (sim.cine * TAU) / m.period;
  const d = sim.time / 86400;
  const DEG = Math.PI / 180;
  switch (m.name) {
    case "Moon":
      return (218.316 + 13.176396 * d) * DEG; // mean geocentric ecliptic longitude
    case "Io":
      return (106.07719 + 203.48895579 * d) * DEG; // Meeus, Astronomical Algorithms ch. 44
    case "Europa":
      return (175.73161 + 101.374724735 * d) * DEG;
    case "Ganymede":
      return (120.55883 + 50.317609207 * d) * DEG;
    case "Callisto":
      return (84.44459 + 21.571071177 * d) * DEG;
    default:
      return m.phase + TAU * ((d % m.days) / m.days); // real period, phase not tied to a date (guess)
  }
}

// scene radius ↔ AU, piecewise linear through the planets (for dust between them)
const RADIUS_MAP: [number, number][] = [[0, 0], ...PLANETS.map((p) => [p.orbit, semiMajorAU(p.key)] as [number, number])];
function sceneToAU(r: number) {
  for (let i = 1; i < RADIUS_MAP.length; i++) {
    const [r0, a0] = RADIUS_MAP[i - 1], [r1, a1] = RADIUS_MAP[i];
    if (r <= r1) return a0 + ((r - r0) / (r1 - r0)) * (a1 - a0);
  }
  const [rl, al] = RADIUS_MAP[RADIUS_MAP.length - 1];
  return (al * r) / rl;
}

/** Rotation angle of dust/rocks at a given scene radius (real Keplerian period in the explorer). */
export function discAngle(sceneRadius: number) {
  if (!sim.realistic) return angularVelocity(sceneRadius) * sim.cine;
  const period = Math.pow(Math.max(sceneToAU(sceneRadius), 0.05), 1.5) * YEAR_S;
  return TAU * ((sim.time % period) / period);
}

/** AU → scene units: piecewise through the planets, then logarithmic beyond Neptune. */
export function auToScene(au: number) {
  for (let i = 1; i < RADIUS_MAP.length; i++) {
    const [r0, a0] = RADIUS_MAP[i - 1], [r1, a1] = RADIUS_MAP[i];
    if (au <= a1) return r0 + ((au - a0) / (a1 - a0)) * (r1 - r0);
  }
  const [rl, al] = RADIUS_MAP[RADIUS_MAP.length - 1];
  return rl + 28 * Math.log(au / al);
}
