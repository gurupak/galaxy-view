// Special relativity for a trip to the stars. Pure functions, no three.js and no React, so they can
// be unit tested (npm run test:journey).
//
// Units: c = 1. Distance in light years, time in Julian years (365.25 days), so 1 ly per year IS the
// speed of light (the IAU light year is defined with the Julian year). Accelerations are in ly/yr²;
// 1 g = 1.0323 ly/yr², which is why "1 g for a year gets you close to light speed".
//
// Frames: "home" is the rest frame of the Sun and the destination (we ignore the stars' own motion of
// a few tens of km/s, which changes the answers by less than 0.01%). The ship flies along a straight
// line, x = 0 at home and x = D at the destination.
//
// Constant proper acceleration (what the crew feels as steady weight) makes the rapidity φ grow
// linearly with ship time τ: φ = φ0 + k·τ, with speed β = tanh φ and Lorentz factor γ = cosh φ.
// Integrating dt = γ dτ and dx = γβ dτ gives the exact hyperbolic-motion formulas used below:
//     t = (sinh φ − sinh φ0) / k        x = (cosh φ − cosh φ0) / k
// For a coast (k = 0): t = γ τ, x = γβ τ.

export const C_M_S = 299_792_458;
export const JULIAN_YEAR_S = 31_557_600;
export const LY_M = C_M_S * JULIAN_YEAR_S; // 9.4607304725808e15 m
export const G0_M_S2 = 9.80665;
/** 1 g in ly/yr² (= c per year gained at low speed): 1.0323 */
export const G_LY_YR2 = (G0_M_S2 * JULIAN_YEAR_S * JULIAN_YEAR_S) / LY_M;
export const AU_LY = 149_597_870.7e3 / LY_M;

/** Lorentz factor γ = 1/√(1−β²). */
export const gammaOf = (beta: number) => 1 / Math.sqrt(Math.max(0, 1 - beta * beta));
/** Speed (fraction of c) for a Lorentz factor. Written as √(γ²−1)/γ so it stays exact for huge γ. */
export const betaOfGamma = (gamma: number) => Math.sqrt(Math.max(0, gamma * gamma - 1)) / gamma;

export type TripMode = "rocket" | "cruise";

export interface TripPlan {
  distanceLy: number;
  /**
   * "rocket": constant proper acceleration `accelG` to the midpoint (or to `maxBeta`, then coast),
   * flip, and brake at the same rate. "cruise": the textbook case, a constant speed `maxBeta` with
   * instant speed changes at each end (no ship could survive those; the HUD says so).
   */
  mode: TripMode;
  accelG: number;
  /** top speed as a fraction of c; for "rocket", 1 = no limit (accelerate all the way to the midpoint) */
  maxBeta: number;
  /** twin paradox: fly back home after reaching the destination */
  roundTrip: boolean;
  /** ship-time years spent at the destination before heading home (round trip only) */
  stayYears: number;
}

export type Phase = "accel" | "coast" | "decel" | "stay";

/** One piece of the ship's worldline with constant proper acceleration (k ≠ 0) or constant speed (k = 0). */
export interface Segment {
  phase: Phase;
  /** 0 = outbound, 1 = homebound */
  leg: 0 | 1;
  /** +1 = moving away from home, −1 = toward home */
  dir: 1 | -1;
  /** rapidity (speed along `dir`) at the start, ≥ 0 */
  phi0: number;
  /** dφ/dτ: +a accelerating, −a braking, 0 coasting (1/yr; numerically the proper acceleration in ly/yr²) */
  k: number;
  /** ship time (τ) and home time (t) at the start and end, years */
  tau0: number;
  tau1: number;
  t0: number;
  t1: number;
  /** position at the start and end, ly from home */
  x0: number;
  x1: number;
}

export interface Trip {
  plan: TripPlan;
  segments: Segment[];
  /** ship time and home time for the whole trip */
  tauTotal: number;
  tTotal: number;
  /** clocks when the ship reaches the destination */
  arriveTau: number;
  arriveT: number;
  peakBeta: number;
  peakGamma: number;
  peakPhi: number;
  /** total change of rapidity over the trip (sum over every burn) */
  deltaPhi: number;
  /**
   * fuel per kilogram of ship for a perfect photon rocket (all fuel turned into a light beam, the best
   * any rocket can do): m0/m1 = e^Δφ, the relativistic rocket equation with exhaust speed c
   */
  massRatio: number;
  /** the same for the outbound leg alone (what it takes to arrive) */
  arriveMassRatio: number;
}

/** One leg from rest to rest over `d` ly, starting at (tau, t, x), as a list of segments. */
function leg(d: number, plan: TripPlan, legNo: 0 | 1, start: { tau: number; t: number; x: number }): Segment[] {
  const dir: 1 | -1 = legNo === 0 ? 1 : -1;
  const out: Segment[] = [];
  let { tau, t, x } = start;
  const push = (phase: Phase, phi0: number, k: number, dTau: number) => {
    const seg: Segment = { phase, leg: legNo, dir, phi0, k, tau0: tau, tau1: tau + dTau, t0: t, t1: 0, x0: x, x1: 0 };
    const phi1 = phi0 + k * dTau;
    if (k === 0) {
      seg.t1 = t + Math.cosh(phi0) * dTau;
      seg.x1 = x + dir * Math.sinh(phi0) * dTau;
    } else {
      seg.t1 = t + (Math.sinh(phi1) - Math.sinh(phi0)) / k;
      seg.x1 = x + (dir * (Math.cosh(phi1) - Math.cosh(phi0))) / k;
    }
    out.push(seg);
    tau = seg.tau1;
    t = seg.t1;
    x = seg.x1;
  };
  const capPhi = plan.maxBeta >= 1 ? Infinity : Math.atanh(plan.maxBeta);

  if (plan.mode === "cruise") {
    push("coast", capPhi, 0, d / Math.sinh(capPhi));
  } else {
    const a = plan.accelG * G_LY_YR2;
    // speed at the midpoint if we accelerate all the way there: γ = 1 + a(d/2)
    const phiMid = Math.acosh(1 + (a * d) / 2);
    if (phiMid <= capPhi) {
      push("accel", 0, a, phiMid / a);
      push("decel", phiMid, -a, phiMid / a);
    } else {
      const xBurn = (Math.cosh(capPhi) - 1) / a; // distance covered while speeding up (and again while braking)
      push("accel", 0, a, capPhi / a);
      push("coast", capPhi, 0, (d - 2 * xBurn) / Math.sinh(capPhi));
      push("decel", capPhi, -a, capPhi / a);
    }
  }
  // land exactly on the target (removes rounding of ~1e-12 ly)
  out[out.length - 1].x1 = legNo === 0 ? d : 0;
  return out;
}

export function planTrip(plan: TripPlan): Trip {
  const d = plan.distanceLy;
  const segments = leg(d, plan, 0, { tau: 0, t: 0, x: 0 });
  const arrive = segments[segments.length - 1];
  if (plan.roundTrip) {
    let start = { tau: arrive.tau1, t: arrive.t1, x: d };
    if (plan.stayYears > 0) {
      const s = plan.stayYears;
      segments.push({ phase: "stay", leg: 1, dir: -1, phi0: 0, k: 0, tau0: start.tau, tau1: start.tau + s, t0: start.t, t1: start.t + s, x0: d, x1: d });
      start = { tau: start.tau + s, t: start.t + s, x: d };
    }
    segments.push(...leg(d, plan, 1, start));
  }
  const last = segments[segments.length - 1];
  const peakPhi = Math.max(...segments.map((s) => Math.max(s.phi0, s.phi0 + s.k * (s.tau1 - s.tau0))));
  // burns: |Δφ| of each accelerating segment, plus the instant speed changes at each end of a cruise leg
  const burns = (list: Segment[]) => list.reduce((sum, s) => sum + Math.abs(s.k * (s.tau1 - s.tau0)), 0) + (plan.mode === "cruise" ? 2 * peakPhi * new Set(list.map((s) => s.leg)).size : 0);
  const deltaPhi = burns(segments);
  return {
    plan,
    segments,
    tauTotal: last.tau1,
    tTotal: last.t1,
    arriveTau: arrive.tau1,
    arriveT: arrive.t1,
    peakPhi,
    peakBeta: Math.tanh(peakPhi),
    peakGamma: Math.cosh(peakPhi),
    deltaPhi,
    massRatio: Math.exp(deltaPhi),
    arriveMassRatio: Math.exp(burns(segments.filter((s) => s.leg === 0))),
  };
}

export interface TripState {
  /** ship clock (proper time) and home clock (coordinate time), years since launch */
  tau: number;
  t: number;
  /** ly from home */
  x: number;
  /** velocity as a fraction of c, signed: + = away from home */
  beta: number;
  /** speed's distance below c, 1 − |β|, computed without rounding (0.99999999c is 1e-8 here, not 0) */
  oneMinusBeta: number;
  gamma: number;
  /** what the crew feels, in g (Infinity at a cruise trip's instant speed changes is not shown: 0 while coasting) */
  feltG: number;
  phase: Phase;
  leg: 0 | 1;
  segment: number;
  /**
   * Home's clock "right now" in the ship's own frame: the home time on the ship's line of
   * simultaneity, t − βx. It jumps forward when the ship turns round (the heart of the twin paradox).
   */
  homeNow: number;
  /** Home's clock as seen through a telescope on the ship: light left Earth x years ago, so t − x. */
  homeSeen: number;
  /** The destination's clock seen through a telescope (light from it travels D − x). */
  destSeen: number;
  /** how fast home's clock appears to tick on the ship's screen (relativistic Doppler factor) */
  homeRate: number;
  /** distance left to this leg's goal, measured at home (ly) and by the crew (length contracted, ly) */
  leftHome: number;
  leftShip: number;
}

function evalSegment(trip: Trip, i: number, phi: number, sTau: number): TripState {
  const seg = trip.segments[i];
  let t: number, x: number;
  if (seg.k === 0) {
    t = seg.t0 + Math.cosh(seg.phi0) * sTau;
    x = seg.x0 + seg.dir * Math.sinh(seg.phi0) * sTau;
  } else {
    t = seg.t0 + (Math.sinh(phi) - Math.sinh(seg.phi0)) / seg.k;
    x = seg.x0 + (seg.dir * (Math.cosh(phi) - Math.cosh(seg.phi0))) / seg.k;
  }
  const d = trip.plan.distanceLy;
  const speed = Math.tanh(phi);
  const beta = seg.dir * speed;
  const gamma = Math.cosh(phi);
  // 1 − tanh φ = 2 / (e^{2φ} + 1): no catastrophic cancellation at huge φ
  const oneMinusBeta = 2 / (Math.exp(2 * phi) + 1);
  const left = seg.leg === 0 ? d - x : x;
  // receding from home (β > 0): home light is redshifted, its clock looks slow; approaching: blueshifted, fast
  const homeRate = beta >= 0 ? Math.exp(-phi) : Math.exp(phi);
  return {
    tau: seg.tau0 + sTau,
    t,
    x,
    beta,
    oneMinusBeta,
    gamma,
    feltG: Math.abs(seg.k) / G_LY_YR2,
    phase: seg.phase,
    leg: seg.leg,
    segment: i,
    homeNow: t - beta * x,
    homeSeen: t - x,
    destSeen: t - (d - x),
    homeRate,
    leftHome: Math.max(0, left),
    leftShip: Math.max(0, left) / gamma,
  };
}

/** Everything about the trip at ship time `tau` (clamped to the trip). */
export function stateAtTau(trip: Trip, tau: number): TripState {
  const T = Math.min(Math.max(tau, 0), trip.tauTotal);
  let i = trip.segments.findIndex((s) => T <= s.tau1);
  if (i < 0) i = trip.segments.length - 1;
  const seg = trip.segments[i];
  const s = T - seg.tau0;
  return evalSegment(trip, i, seg.phi0 + seg.k * s, s);
}

/** Everything about the trip at home time `t` (clamped to the trip). */
export function stateAtT(trip: Trip, t: number): TripState {
  const T = Math.min(Math.max(t, 0), trip.tTotal);
  let i = trip.segments.findIndex((s) => T <= s.t1);
  if (i < 0) i = trip.segments.length - 1;
  const seg = trip.segments[i];
  if (seg.k === 0) {
    const s = (T - seg.t0) / Math.cosh(seg.phi0);
    return evalSegment(trip, i, seg.phi0, s);
  }
  // invert t − t0 = (sinh φ − sinh φ0)/k
  const phi = Math.asinh(Math.sinh(seg.phi0) + seg.k * (T - seg.t0));
  return evalSegment(trip, i, phi, (phi - seg.phi0) / seg.k);
}

/** Points along the worldline for a spacetime diagram, [x, t] in ly and years, evenly spread in both clocks. */
export function worldline(trip: Trip, n = 240): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = stateAtT(trip, (trip.tTotal * i) / n);
    pts.push([a.x, a.t]);
    const b = stateAtTau(trip, (trip.tauTotal * i) / n);
    pts.push([b.x, b.t]);
  }
  return pts.sort((p, q) => p[1] - q[1]);
}
