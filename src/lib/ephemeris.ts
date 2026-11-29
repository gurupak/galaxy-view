// Planet positions from NASA/JPL "Keplerian Elements for Approximate Positions of the Major Planets"
// (E. M. Standish, JPL Solar System Dynamics). Table 1, valid 1800–2050 AD, accuracy roughly
// arc-minutes, which is plenty for a visual model. https://ssd.jpl.nasa.gov/planets/approx_pos.html

const DEG = Math.PI / 180;

/** a [AU], e, I [deg], L [deg], ϖ (long. perihelion) [deg], Ω (long. ascending node) [deg] + rates per Julian century */
type El = [number, number, number, number, number, number];
const ELEMENTS: Record<string, { base: El; rate: El }> = {
  mercury: { base: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081] },
  venus: { base: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418] },
  earth: { base: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0] },
  mars: { base: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343] },
  jupiter: { base: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106] },
  saturn: { base: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794] },
  uranus: { base: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], rate: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589] },
  neptune: { base: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], rate: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.05508612] },
};

export const AU_KM = 149_597_870.7;
export const LIGHT_SPEED_KM_S = 299_792.458;
export const AU_LIGHT_SECONDS = AU_KM / LIGHT_SPEED_KM_S; // ≈ 499 s
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
export const YEAR_S = 365.25 * 86400;

export interface HelioPos {
  x: number; // AU, ecliptic J2000, x toward vernal equinox
  y: number;
  z: number; // north of the ecliptic
  r: number;
  a: number; // semi-major axis, AU
}

/** Heliocentric ecliptic position of a planet. `t` = seconds since J2000 (TT≈UTC here). */
export function helio(key: string, t: number): HelioPos {
  const el = ELEMENTS[key];
  const T = t / (YEAR_S * 100);
  const [a, e, I, L, wbar, O] = el.base.map((b, i) => b + el.rate[i] * T) as El;
  const w = (wbar - O) * DEG;
  let M = ((L - wbar) % 360) * DEG;
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M < -Math.PI) M += 2 * Math.PI;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O * DEG), sO = Math.sin(O * DEG), cI = Math.cos(I * DEG), sI = Math.sin(I * DEG);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return { x, y, z, r: Math.hypot(x, y, z), a };
}

export const orbitalPeriodS = (key: string) => Math.pow(ELEMENTS[key].base[0], 1.5) * YEAR_S;
export const semiMajorAU = (key: string) => ELEMENTS[key].base[0];

/** Distance between two heliocentric positions, AU. */
export const distanceAU = (p: HelioPos, q: HelioPos) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

export const nowSinceJ2000 = () => (Date.now() - J2000_MS) / 1000;
export const simDate = (t: number) => new Date(J2000_MS + t * 1000);
