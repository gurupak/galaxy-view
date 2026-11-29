/*
 * Particle models of galaxies, built once on the client.
 *
 * The Milky Way follows the spiral-arm fit to maser parallaxes in Reid et al. 2019 (ApJ 885, 131):
 * each arm is a log spiral ln(R/R_ref) = −(β − β_ref)·tan ψ, with β the galactocentric azimuth
 * measured from the Sun toward the direction of rotation. On top of that: a bar about 5 kpc long
 * at ~27° to the Sun–centre line (Wegg et al. 2015), a bulge, an exponential disc (scale length
 * ~2.6 kpc), star-forming knots along the arms and dust lanes on the arms' inner edges.
 *
 * Every particle stands for millions of stars, so it has a size in light years and is drawn as a
 * soft sprite. Coordinates are light years in the galaxy's own frame: x, y in the disc, z out of it.
 * For the Milky Way the frame is the galactic one centred on Sagittarius A*: x points away from
 * the Sun… specifically a point at radius R and azimuth β sits at (−R cos β, R sin β), so the Sun is
 * at (−R0, 0) and the Galactic Centre direction from the Sun is +x.
 */

import { KPC_LY, R0_LY } from "./cosmos";

export interface ParticleSet {
  position: Float32Array; // xyz, ly
  color: Float32Array; // linear rgb, already scaled by brightness
  size: Float32Array; // ly
  count: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Builder {
  pos: number[] = [];
  col: number[] = [];
  size: number[] = [];
  rand: () => number;
  constructor(seed: number) {
    this.rand = mulberry32(seed);
  }
  gauss() {
    let u = 0;
    while (u === 0) u = this.rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rand());
  }
  push(x: number, y: number, z: number, c: [number, number, number], b: number, s: number) {
    this.pos.push(x, y, z);
    this.col.push(c[0] * b, c[1] * b, c[2] * b);
    this.size.push(s);
  }
  build(): ParticleSet {
    return { position: new Float32Array(this.pos), color: new Float32Array(this.col), size: new Float32Array(this.size), count: this.size.length };
  }
}

const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// colours (linear): young blue-white arms, sun-like disc, old orange bulge, pink H II regions
const YOUNG: [number, number, number] = [0.62, 0.74, 1.0];
const WHITE: [number, number, number] = [1.0, 0.96, 0.9];
const DISC: [number, number, number] = [1.0, 0.86, 0.68];
const OLD: [number, number, number] = [1.0, 0.72, 0.42];
const HII: [number, number, number] = [1.0, 0.32, 0.42];

export interface Arm {
  name: string;
  /** kpc */
  rRef: number;
  /** degrees */
  betaRef: number;
  /** pitch angle, degrees */
  pitch: number;
  /** azimuth range, degrees */
  from: number;
  to: number;
  /** relative number of stars */
  weight: number;
  /** half width, kpc */
  width: number;
}

/**
 * Reid et al. 2019, Table 2 (one pitch per arm), extended around the far side of the Galaxy: each
 * arm runs from where it leaves the bar region (R ≈ 3 kpc) out to R ≈ 16 kpc. Radius falls as β grows,
 * so the outer ends are at negative β.
 */
export const MW_ARMS: Arm[] = [
  { name: "Norma–Outer Arm", rRef: 4.46, betaRef: 18, pitch: 9.5, from: -419, to: 154, weight: 1.0, width: 0.3 },
  { name: "Scutum–Centaurus Arm", rRef: 4.91, betaRef: 23, pitch: 14.1, from: -246, to: 135, weight: 1.3, width: 0.33 },
  { name: "Sagittarius–Carina Arm", rRef: 6.04, betaRef: 24, pitch: 13.0, from: -218, to: 198, weight: 0.85, width: 0.27 },
  { name: "Perseus Arm", rRef: 8.87, betaRef: 40, pitch: 10.3, from: -146, to: 382, weight: 1.25, width: 0.35 },
  { name: "Orion Spur", rRef: 8.26, betaRef: 9, pitch: 11.4, from: -20, to: 32, weight: 0.1, width: 0.31 },
];

const DEG = Math.PI / 180;
export const armRadius = (a: Arm, betaDeg: number) => a.rRef * Math.exp(-(betaDeg - a.betaRef) * DEG * Math.tan(a.pitch * DEG));
/** Galactic-frame position (ly, centred on Sgr A*) of a point on the disc at radius R (kpc), azimuth β (deg). */
export const discPoint = (rKpc: number, betaDeg: number): [number, number] => [-rKpc * KPC_LY * Math.cos(betaDeg * DEG), rKpc * KPC_LY * Math.sin(betaDeg * DEG)];

interface SpiralSpec {
  seed: number;
  arms: Arm[];
  /** exponential scale length of the disc, kpc */
  rd: number;
  rMin: number;
  rMax: number;
  armStars: number;
  discStars: number;
  bulgeStars: number;
  bulgeSigma: number; // kpc
  barStars: number;
  barHalfLength: number; // kpc
  barAngle: number; // degrees, measured like β
  hii: number;
  dust: number;
  /** vertical scale height of the young disc, kpc */
  thickness: number;
  /** extra brightness factor */
  gain?: number;
}

/** A barred spiral galaxy: returns light (additive) and dust (absorbing) particle sets. */
export function buildSpiral(spec: SpiralSpec): { light: ParticleSet; dust: ParticleSet } {
  const L = new Builder(spec.seed);
  const D = new Builder(spec.seed + 1);
  const r = L.rand;
  const K = KPC_LY;
  const gain = spec.gain ?? 1;
  const totalW = spec.arms.reduce((s, a) => s + a.weight, 0);

  // a point near an arm: returns [x, y] ly or null
  const armSample = (a: Arm, spread: number, inward: number) => {
    for (let tries = 0; tries < 20; tries++) {
      const beta = a.from + (a.to - a.from) * r();
      const R = armRadius(a, beta);
      if (R < spec.rMin || R > spec.rMax) continue;
      // points per unit β ∝ R·Σ(R) with Σ ∝ e^(−R/rd): accept against the peak at R = rd
      const w = (R / spec.rd) * Math.exp(1 - R / spec.rd);
      if (r() > w) continue;
      const width = a.width * (1.05 + 0.08 * R);
      const dr = (L.gauss() * spread + inward) * width;
      const db = (L.gauss() * spread * width * 0.6) / R / DEG;
      return discPoint(R + dr / Math.cos(a.pitch * DEG), beta + db);
    }
    return null;
  };

  // spiral arms: young stars
  for (let i = 0; i < spec.armStars; i++) {
    let pick = r() * totalW;
    const a = spec.arms.find((x) => (pick -= x.weight) <= 0) ?? spec.arms[0];
    const p = armSample(a, 1, 0);
    if (!p) continue;
    const t = r();
    L.push(p[0], p[1], L.gauss() * spec.thickness * K, mix(YOUNG, WHITE, t * 0.7), gain * (0.5 + r() * 0.9), (0.12 + r() * 0.22) * K);
  }
  // star-forming knots (H II regions and young clusters) along the arm centres
  for (let i = 0; i < spec.hii; i++) {
    let pick = r() * totalW;
    const a = spec.arms.find((x) => (pick -= x.weight) <= 0) ?? spec.arms[0];
    const p = armSample(a, 0.55, 0.15);
    if (!p) continue;
    const pink = r() < 0.6;
    L.push(p[0], p[1], L.gauss() * spec.thickness * 0.6 * K, pink ? HII : YOUNG, gain * (pink ? 1.6 : 2.0) * (0.6 + r()), (0.04 + r() * 0.08) * K);
  }
  // smooth disc: older stars between the arms
  for (let i = 0; i < spec.discStars; i++) {
    const R = -spec.rd * Math.log(r() * r() + 1e-9);
    if (R > spec.rMax * 1.08) continue;
    // the inner disc is swept clear by the bar
    const inner = Math.min(1, Math.max(0, (R - spec.barHalfLength * 0.55) / (spec.barHalfLength * 0.45)));
    if (r() > 0.25 + 0.75 * inner) continue;
    const phi = r() * 360;
    const [x, y] = discPoint(R, phi);
    const thick = r() < 0.12 ? 3 : 1;
    // the outer disc is sparse: bigger, fainter sprites there keep it a smooth glow instead of dots
    const f = Math.min(3.5, Math.max(1, Math.exp((R - spec.rd * 1.5) / (2 * spec.rd))));
    L.push(x, y, L.gauss() * spec.thickness * 2.6 * thick * K, mix(DISC, WHITE, r() * 0.4), (gain * (0.3 + r() * 0.4)) / (f * f), (0.16 + r() * 0.3) * f * K);
  }
  // bar: an elongated cloud of old stars
  const ba = spec.barAngle * DEG;
  const ax = -Math.cos(ba), ay = Math.sin(ba);
  for (let i = 0; i < spec.barStars; i++) {
    const u = L.gauss() * spec.barHalfLength * 0.42;
    const v = L.gauss() * spec.barHalfLength * 0.13;
    const x = u * ax - v * ay, y = u * ay + v * ax;
    L.push(x * K, y * K, L.gauss() * spec.barHalfLength * 0.09 * K, mix(OLD, DISC, r() * 0.5), gain * (0.55 + r() * 0.5), (0.2 + r() * 0.3) * K);
  }
  // bulge: a bright, concentrated core
  for (let i = 0; i < spec.bulgeStars; i++) {
    const s = spec.bulgeSigma * (0.35 + Math.pow(r(), 2) * 1.0);
    L.push(L.gauss() * s * K, L.gauss() * s * K, L.gauss() * s * 0.75 * K, mix(OLD, WHITE, r() * 0.3), gain * (0.7 + r() * 0.6), (0.12 + r() * 0.25) * K);
  }

  // dust: lanes hugging the inner (concave) edge of each arm, a thin dusty disc, and the bar's leading edges
  for (let i = 0; i < spec.dust; i++) {
    const roll = D.rand();
    if (roll < 0.7) {
      let pick = D.rand() * totalW;
      const a = spec.arms.find((x) => (pick -= x.weight) <= 0) ?? spec.arms[0];
      const p = armSample(a, 0.5, -0.9);
      if (!p) continue;
      D.push(p[0], p[1], D.gauss() * spec.thickness * 0.45 * K, [1, 1, 1], 0.05 + D.rand() * 0.07, (0.18 + D.rand() * 0.3) * K);
    } else if (roll < 0.9) {
      const R = spec.barHalfLength * 0.8 + -spec.rd * Math.log(D.rand() + 1e-9);
      if (R > spec.rMax) continue;
      const [x, y] = discPoint(R, D.rand() * 360);
      D.push(x, y, D.gauss() * spec.thickness * 0.5 * K, [1, 1, 1], 0.025 + D.rand() * 0.03, (0.3 + D.rand() * 0.4) * K);
    } else {
      // two straight lanes offset from the bar axis on its leading sides
      const side = D.rand() < 0.5 ? 1 : -1;
      const u = (D.rand() * 2 - 1) * spec.barHalfLength * 0.95;
      const v = side * (spec.barHalfLength * 0.16 + D.gauss() * 0.06) * Math.sign(u || 1);
      const x = u * ax - v * ay, y = u * ay + v * ax;
      D.push(x * K, y * K, D.gauss() * spec.thickness * 0.4 * K, [1, 1, 1], 0.04 + D.rand() * 0.04, (0.15 + D.rand() * 0.2) * K);
    }
  }
  return { light: L.build(), dust: D.build() };
}

export function buildMilkyWay() {
  return buildSpiral({
    seed: 2019,
    arms: MW_ARMS,
    rd: 2.6,
    rMin: 3.0,
    rMax: 17,
    armStars: 170_000,
    discStars: 150_000,
    bulgeStars: 30_000,
    bulgeSigma: 0.9,
    barStars: 38_000,
    barHalfLength: 5.0,
    barAngle: 27,
    hii: 4_500,
    dust: 42_000,
    thickness: 0.09,
  });
}

/** A two-armed grand-design spiral with a ring, used for Andromeda (no bar to speak of). */
export function buildAndromeda() {
  const arms: Arm[] = [
    { name: "a", rRef: 10, betaRef: 0, pitch: 8, from: -200, to: 300, weight: 1, width: 0.9 },
    { name: "b", rRef: 10, betaRef: 180, pitch: 8, from: -20, to: 480, weight: 1, width: 0.9 },
  ];
  return buildSpiral({
    seed: 31, arms, rd: 5.3, rMin: 3, rMax: 30, armStars: 34_000, discStars: 34_000, bulgeStars: 14_000, bulgeSigma: 1.6,
    barStars: 3_000, barHalfLength: 2.0, barAngle: 40, hii: 900, dust: 9_000, thickness: 0.15, gain: 1.4,
  });
}

/** Triangulum (M33): a small, loosely wound spiral. */
export function buildTriangulum() {
  const arms: Arm[] = [
    { name: "a", rRef: 3, betaRef: 0, pitch: 20, from: -120, to: 260, weight: 1, width: 0.45 },
    { name: "b", rRef: 3, betaRef: 180, pitch: 20, from: 60, to: 440, weight: 1, width: 0.45 },
  ];
  return buildSpiral({
    seed: 33, arms, rd: 1.6, rMin: 0.8, rMax: 9, armStars: 11_000, discStars: 7_000, bulgeStars: 1_200, bulgeSigma: 0.3,
    barStars: 0, barHalfLength: 0.6, barAngle: 0, hii: 700, dust: 2_500, thickness: 0.1, gain: 1.2,
  });
}

/** Irregular / dwarf galaxies: an off-centre bar plus a lumpy disc (Magellanic Clouds) or a smooth spheroid. */
export function buildIrregular(seed: number, radiusKpc: number, count: number, barred: boolean, young = 0.5): ParticleSet {
  const B = new Builder(seed);
  const r = B.rand;
  const K = KPC_LY;
  const clumps = Array.from({ length: 14 }, () => [B.gauss() * radiusKpc * 0.45, B.gauss() * radiusKpc * 0.45] as const);
  for (let i = 0; i < count; i++) {
    const roll = r();
    let x: number, y: number, z: number;
    let c = mix(DISC, YOUNG, r() * young);
    let s = (0.08 + r() * 0.15) * radiusKpc;
    if (barred && roll < 0.35) {
      x = B.gauss() * radiusKpc * 0.4 + radiusKpc * 0.12;
      y = B.gauss() * radiusKpc * 0.1;
      z = B.gauss() * radiusKpc * 0.08;
      c = mix(OLD, DISC, r());
    } else if (roll < 0.6) {
      const k = clumps[(r() * clumps.length) | 0];
      x = k[0] + B.gauss() * radiusKpc * 0.12;
      y = k[1] + B.gauss() * radiusKpc * 0.12;
      z = B.gauss() * radiusKpc * 0.06;
      if (r() < 0.15) {
        c = HII;
        s *= 0.4;
      }
    } else {
      const R = -radiusKpc * 0.35 * Math.log(r() * r() + 1e-9);
      const a = r() * Math.PI * 2;
      x = R * Math.cos(a);
      y = R * Math.sin(a);
      z = B.gauss() * radiusKpc * 0.1;
    }
    B.push(x * K, y * K, z * K, c, 0.6 + r() * 0.6, s * K);
  }
  return B.build();
}

export function buildSpheroid(seed: number, radiusKpc: number, count: number, flattening = 0.8): ParticleSet {
  const B = new Builder(seed);
  const r = B.rand;
  const K = KPC_LY;
  for (let i = 0; i < count; i++) {
    const s = radiusKpc * 0.4 * (0.4 + r());
    B.push(B.gauss() * s * K, B.gauss() * s * K, B.gauss() * s * flattening * K, mix(OLD, DISC, r() * 0.6), 0.6 + r() * 0.5, (0.1 + r() * 0.2) * radiusKpc * K);
  }
  return B.build();
}

/** The Sun's orbit around the Galactic Centre, as a ring of points (ly, galactic frame centred on Sgr A*). */
export function sunOrbit(n = 256) {
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(-R0_LY * Math.cos(a), R0_LY * Math.sin(a), 0);
  }
  return new Float32Array(pts);
}
