// Artistic (not to scale) layout tuned to match the opening reference shot.
// Distances and sizes are compressed so every planet fits in one frame.

export interface MoonDef {
  name: string;
  radius: number;
  dist: number; // from planet center (scene units)
  period: number; // seconds per orbit in the cinematic splash
  days: number; // real orbital period, days
  phase: number;
}

export type PlanetKind = "rocky" | "earth" | "gas" | "ice";

export interface PlanetDef {
  key: string;
  name: string;
  orbit: number; // scene units from the Sun's center
  radius: number;
  startAngle: number; // radians, ~0 keeps them in a row for the opening shot
  tilt: number; // axial tilt, radians
  spin: number; // self-rotation speed in the cinematic splash
  rotationHours: number; // real sidereal rotation period (negative = retrograde)
  kind: PlanetKind;
  palette: string[];
  ring?: { inner: number; outer: number; palette: string[] };
  moons?: MoonDef[];
  fact: string;
}

export const SUN_RADIUS = 6;
export const SUN_ROTATION_HOURS = 609.12; // 25.38 days at the equator

export const PLANETS: PlanetDef[] = [
  { key: "mercury", rotationHours: 1407.6, name: "Mercury", orbit: 10, radius: 0.32, startAngle: 0.1, tilt: 0.0, spin: 0.2, kind: "rocky", palette: ["#5b5550", "#8a8178", "#b0a79d"], fact: "Smallest planet; a year lasts 88 days." },
  { key: "venus", rotationHours: -5832.5, name: "Venus", orbit: 13.5, radius: 0.55, startAngle: 0.02, tilt: 3.09, spin: -0.1, kind: "rocky", palette: ["#a8743f", "#d9a86a", "#f0d3a0"], fact: "Hottest planet, wrapped in thick acid clouds." },
  { key: "earth", rotationHours: 23.9345, name: "Earth", orbit: 17.5, radius: 0.6, startAngle: 0.16, tilt: 0.41, spin: 0.5, kind: "earth", palette: ["#1d4f8f", "#2f6f3a", "#e9eef2"], moons: [{ name: "Moon", days: 27.321661, radius: 0.16, dist: 1.45, period: 14, phase: 1.2 }], fact: "Home. The only known world with life." },
  { key: "mars", rotationHours: 24.6229, name: "Mars", orbit: 21.5, radius: 0.42, startAngle: -0.05, tilt: 0.44, spin: 0.48, kind: "rocky", palette: ["#7a2f16", "#b5532a", "#d98a5a"], moons: [{ name: "Phobos", days: 0.31891, radius: 0.05, dist: 0.75, period: 5, phase: 0 }, { name: "Deimos", days: 1.26244, radius: 0.04, dist: 1.05, period: 9, phase: 2 }], fact: "Home of Olympus Mons, the tallest volcano known." },
  { key: "jupiter", rotationHours: 9.925, name: "Jupiter", orbit: 30, radius: 1.75, startAngle: 0.0, tilt: 0.05, spin: 1.2, kind: "gas", palette: ["#e8dccb", "#c9a27c", "#a8714b", "#f3eee6", "#b98a63"], moons: [{ name: "Io", days: 1.769138, radius: 0.13, dist: 2.6, period: 6, phase: 0.3 }, { name: "Europa", days: 3.551181, radius: 0.12, dist: 3.2, period: 10, phase: 2.1 }, { name: "Ganymede", days: 7.154553, radius: 0.18, dist: 4.0, period: 18, phase: 4 }, { name: "Callisto", days: 16.689017, radius: 0.16, dist: 5.0, period: 30, phase: 5.3 }], fact: "Biggest planet; its Great Red Spot is a centuries-old storm." },
  { key: "saturn", rotationHours: 10.656, name: "Saturn", orbit: 39.5, radius: 1.45, startAngle: 0.0, tilt: 0.47, spin: 1.1, kind: "gas", palette: ["#efe0bd", "#d8bd8a", "#c4a26c", "#f4ead3"], moons: [{ name: "Titan", days: 15.945421, radius: 0.17, dist: 4.4, period: 22, phase: 3 }], ring: { inner: 1.24, outer: 2.27, palette: ["#cbb48a", "#e8d9b5", "#9e8a66"] }, fact: "Its rings are mostly ice, yet only ~10 m thick." },
  { key: "uranus", rotationHours: -17.24, name: "Uranus", orbit: 47.5, radius: 0.85, startAngle: 0.01, tilt: 1.71, spin: 0.7, kind: "ice", palette: ["#b5e3ea", "#9fd3df", "#d2f0f3"], fact: "Rolls around the Sun on its side." },
  { key: "neptune", rotationHours: 16.11, name: "Neptune", orbit: 54, radius: 0.82, startAngle: -0.02, tilt: 0.49, spin: 0.75, kind: "ice", palette: ["#3f68cc", "#5482e0", "#86a8f0"], fact: "Windiest world: storms reach 2,000 km/h." },
];

// Cinematic (splash) angular velocity: ω ∝ r^-1.5, Earth orbits in ~120 s.
// The explorer uses real positions and real time instead (see lib/motion.ts).
const EARTH_PERIOD_S = 120;
const K = ((2 * Math.PI) / EARTH_PERIOD_S) * Math.pow(17.5, 1.5);
export const angularVelocity = (r: number) => K * Math.pow(Math.max(r, 1), -1.5);

export const DISC_INNER = 5;
export const DISC_OUTER = 82;
