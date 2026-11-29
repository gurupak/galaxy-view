// Artistic (not to scale) layout tuned to match the opening reference shot.
// Distances and sizes are compressed so every planet fits in one frame.

export interface MoonDef {
  name: string;
  radius: number;
  dist: number; // from planet center
  period: number; // seconds per orbit at 1x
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
  spin: number; // self-rotation speed
  kind: PlanetKind;
  palette: string[];
  ring?: { inner: number; outer: number; palette: string[] };
  moons?: MoonDef[];
  fact: string;
}

export const SUN_RADIUS = 6;

export const PLANETS: PlanetDef[] = [
  { key: "mercury", name: "Mercury", orbit: 10, radius: 0.32, startAngle: 0.1, tilt: 0.0, spin: 0.2, kind: "rocky", palette: ["#5b5550", "#8a8178", "#b0a79d"], fact: "Smallest planet; a year lasts 88 days." },
  { key: "venus", name: "Venus", orbit: 13.5, radius: 0.55, startAngle: 0.02, tilt: 3.09, spin: -0.1, kind: "rocky", palette: ["#a8743f", "#d9a86a", "#f0d3a0"], fact: "Hottest planet, wrapped in thick acid clouds." },
  { key: "earth", name: "Earth", orbit: 17.5, radius: 0.6, startAngle: 0.16, tilt: 0.41, spin: 0.5, kind: "earth", palette: ["#1d4f8f", "#2f6f3a", "#e9eef2"], moons: [{ name: "Moon", radius: 0.16, dist: 1.45, period: 14, phase: 1.2 }], fact: "Home. The only known world with life." },
  { key: "mars", name: "Mars", orbit: 21.5, radius: 0.42, startAngle: -0.05, tilt: 0.44, spin: 0.48, kind: "rocky", palette: ["#7a2f16", "#b5532a", "#d98a5a"], moons: [{ name: "Phobos", radius: 0.05, dist: 0.75, period: 5, phase: 0 }, { name: "Deimos", radius: 0.04, dist: 1.05, period: 9, phase: 2 }], fact: "Home of Olympus Mons, the tallest volcano known." },
  { key: "jupiter", name: "Jupiter", orbit: 30, radius: 1.75, startAngle: 0.0, tilt: 0.05, spin: 1.2, kind: "gas", palette: ["#e8dccb", "#c9a27c", "#a8714b", "#f3eee6", "#b98a63"], moons: [{ name: "Io", radius: 0.13, dist: 2.6, period: 6, phase: 0.3 }, { name: "Europa", radius: 0.12, dist: 3.2, period: 10, phase: 2.1 }, { name: "Ganymede", radius: 0.18, dist: 4.0, period: 18, phase: 4 }, { name: "Callisto", radius: 0.16, dist: 5.0, period: 30, phase: 5.3 }], fact: "Biggest planet; its Great Red Spot is a centuries-old storm." },
  { key: "saturn", name: "Saturn", orbit: 39.5, radius: 1.45, startAngle: 0.0, tilt: 0.47, spin: 1.1, kind: "gas", palette: ["#efe0bd", "#d8bd8a", "#c4a26c", "#f4ead3"], moons: [{ name: "Titan", radius: 0.17, dist: 4.4, period: 22, phase: 3 }], ring: { inner: 1.35, outer: 2.4, palette: ["#cbb48a", "#e8d9b5", "#9e8a66"] }, fact: "Its rings are mostly ice, yet only ~10 m thick." },
  { key: "uranus", name: "Uranus", orbit: 47.5, radius: 0.85, startAngle: 0.01, tilt: 1.71, spin: 0.7, kind: "ice", palette: ["#b5e3ea", "#9fd3df", "#d2f0f3"], fact: "Rolls around the Sun on its side." },
  { key: "neptune", name: "Neptune", orbit: 54, radius: 0.82, startAngle: -0.02, tilt: 0.49, spin: 0.75, kind: "ice", palette: ["#3f68cc", "#5482e0", "#86a8f0"], fact: "Windiest world: storms reach 2,000 km/h." },
];

// Keplerian-ish angular velocity: ω ∝ r^-1.5. Earth completes an orbit in ~120 s at 1×.
const EARTH_PERIOD_S = 120;
const K = ((2 * Math.PI) / EARTH_PERIOD_S) * Math.pow(17.5, 1.5);
export const angularVelocity = (r: number) => K * Math.pow(Math.max(r, 1), -1.5);

export const DISC_INNER = 5;
export const DISC_OUTER = 82;
