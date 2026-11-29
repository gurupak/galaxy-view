// Bodies the ship can fly to, at TRUE scale: real radii (km) and real positions (km) from the same
// JPL elements the explorer uses. Axes match the explorer scene: x = vernal equinox, y = ecliptic north,
// -z = ecliptic y. The Sun sits at the origin.
import * as THREE from "three";
import { AU_KM, helio, semiMajorAU } from "../ephemeris";
import { PLANETS } from "../solar-data";
import { MOONS, moonOffsetKm } from "../moons";

export type BodyKind = "star" | "planet" | "moon";

export interface FlightBody {
  key: string; // planet key, "sun", or moon name
  name: string;
  kind: BodyKind;
  radiusKm: number;
  parent?: string; // planet key for moons
  /** gravitational parameter GM, km³/s² (used from phase 3; kept here so all body data lives in one place) */
  gm: number;
  /** sphere of influence radius, km (Laplace): inside it the ship flies relative to this body */
  soiKm: number;
}

/** Mean radii, km (NASA planetary fact sheets). */
export const RADIUS_KM: Record<string, number> = {
  sun: 695_700,
  mercury: 2_439.7,
  venus: 6_051.8,
  earth: 6_371.0,
  mars: 3_389.5,
  jupiter: 69_911,
  saturn: 58_232,
  uranus: 25_362,
  neptune: 24_622,
};

/** GM, km³/s² (NASA/JPL). */
const GM: Record<string, number> = {
  sun: 1.32712440018e11,
  mercury: 22_032,
  venus: 324_859,
  earth: 398_600.4,
  mars: 42_828.4,
  jupiter: 126_686_534,
  saturn: 37_931_187,
  uranus: 5_793_939,
  neptune: 6_836_529,
};

/** GM of the large moons, km³/s² (JPL). Smaller moons are estimated from their size (density ~1.8 g/cm³). */
const MOON_GM: Record<string, number> = {
  Moon: 4_902.8, Io: 5_959.9, Europa: 3_202.7, Ganymede: 9_887.8, Callisto: 7_179.3, Titan: 8_978.1, Triton: 1_427.6,
  Rhea: 153.9, Iapetus: 120.5, Dione: 73.1, Tethys: 41.2, Titania: 228.2, Oberon: 205.3, Ariel: 83.5, Umbriel: 85.1,
};
const soi = (aKm: number, gm: number, gmParent: number) => aKm * Math.pow(gm / gmParent, 0.4);

export const FLIGHT_BODIES: FlightBody[] = [
  { key: "sun", name: "Sun", kind: "star", radiusKm: RADIUS_KM.sun, gm: GM.sun, soiKm: Infinity },
  ...PLANETS.map((p) => ({
    key: p.key, name: p.name, kind: "planet" as const, radiusKm: RADIUS_KM[p.key], gm: GM[p.key],
    soiKm: soi(semiMajorAU(p.key) * AU_KM, GM[p.key], GM.sun),
  })),
  // Charon needs Pluto's ephemeris, which the explorer doesn't model yet
  ...MOONS.filter((m) => m.parent !== "pluto").map((m) => {
    const gm = MOON_GM[m.name] ?? 5.03e-7 * m.radiusKm ** 3;
    return { key: m.name, name: m.name, kind: "moon" as const, radiusKm: m.radiusKm, parent: m.parent, gm, soiKm: soi(m.aKm, gm, GM[m.parent]) };
  }),
];

export const bodyIndex = (key: string) => FLIGHT_BODIES.findIndex((b) => b.key === key);

const tmp = new THREE.Vector3();

/** Heliocentric position in km (scene axes) at `t` seconds since J2000. */
export function bodyPositionKm(b: FlightBody, t: number, out: THREE.Vector3): THREE.Vector3 {
  if (b.kind === "star") return out.set(0, 0, 0);
  if (b.kind === "planet") {
    const p = helio(b.key, t);
    return out.set(p.x * AU_KM, p.z * AU_KM, -p.y * AU_KM);
  }
  const parent = helio(b.parent!, t);
  moonOffsetKm(b.key, t, tmp);
  return out.set(parent.x * AU_KM + tmp.x, parent.z * AU_KM + tmp.y, -parent.y * AU_KM + tmp.z);
}

/** Positions of every flight body, refreshed once per frame (they move ~30 km/s, so per-frame is plenty). */
export const bodyPositions: THREE.Vector3[] = FLIGHT_BODIES.map(() => new THREE.Vector3());
export function updateBodyPositions(t: number) {
  FLIGHT_BODIES.forEach((b, i) => bodyPositionKm(b, t, bodyPositions[i]));
}

/** Previous frame's positions and the bodies' velocities (km/s), by finite difference. */
const prevPositions: THREE.Vector3[] = FLIGHT_BODIES.map(() => new THREE.Vector3());
export const bodyVelocities: THREE.Vector3[] = FLIGHT_BODIES.map(() => new THREE.Vector3());
let lastT: number | null = null;

/** Refresh positions for time `t`; returns how far each body moved since the last call (in prevPositions terms). */
export function advanceBodies(t: number) {
  FLIGHT_BODIES.forEach((_, i) => prevPositions[i].copy(bodyPositions[i]));
  updateBodyPositions(t);
  const dt = lastT === null ? 0 : t - lastT;
  if (lastT === null) FLIGHT_BODIES.forEach((_, i) => prevPositions[i].copy(bodyPositions[i]));
  if (dt > 0) FLIGHT_BODIES.forEach((_, i) => bodyVelocities[i].copy(bodyPositions[i]).sub(prevPositions[i]).divideScalar(dt));
  lastT = t;
}
export function resetBodies() {
  lastT = null;
}
/** How far body i moved in the last advanceBodies call, km. */
export const bodyDisplacement = (i: number, out: THREE.Vector3) => out.copy(bodyPositions[i]).sub(prevPositions[i]);

/**
 * The body whose sphere of influence the ship is in: the innermost one (a moon inside its planet's,
 * a planet inside the Sun's). The ship's velocity is measured relative to it, so hovering near Earth
 * means moving with Earth at ~30 km/s around the Sun, as a real spacecraft does.
 */
export function referenceBody(posKm: THREE.Vector3): number {
  let best = 0;
  let bestSoi = Infinity;
  for (let i = 1; i < FLIGHT_BODIES.length; i++) {
    const b = FLIGHT_BODIES[i];
    if (b.soiKm < bestSoi && posKm.distanceTo(bodyPositions[i]) < b.soiKm) {
      best = i;
      bestSoi = b.soiKm;
    }
  }
  return best;
}
