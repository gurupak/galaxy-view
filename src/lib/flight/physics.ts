// Ship flight model. Pure functions (no React, no rendering), so they can be unit tested.
//
// Units: position km, velocity km/s, acceleration km/s², angles radians. The ship's nose is local -Z,
// its roof local +Y, its right wing local +X (the usual three.js camera convention).
import * as THREE from "three";

export const G0 = 0.00980665; // standard gravity, km/s²
export const C_KM_S = 299_792.458; // speed of light, km/s

export type TierKey = "thrusters" | "impulse" | "cruise" | "light" | "warp";

export interface Tier {
  key: TierKey;
  label: string;
  /** top speed at 100% throttle, km/s */
  maxSpeed: number;
  /** main-drive acceleration at full thrust, km/s² */
  accel: number;
  /** true when acceleration this strong is only survivable with fictional inertial dampers */
  dampened: boolean;
  /** max turn rates, rad/s: pitch, yaw, roll */
  turn: [number, number, number];
  /** slowest speed the drive holds above zero throttle, km/s */
  minSpeed: number;
  /**
   * how the drive changes speed:
   * "accel": a fixed acceleration (Thrusters, Impulse)
   * "rapidity": constant proper acceleration, the relativistic version (Cruise, Light); `rate` is dφ/dτ in 1/s
   * "warp": the warp bubble eases speed in log steps (fiction); `rate` is d(ln v)/dt in 1/s
   */
  drive: "accel" | "rapidity" | "warp";
  rate: number;
  /** guests fly Thrusters and Impulse; signing up unlocks the rest */
  members: boolean;
}

// Thrusters: real numbers, 1 g of cold-gas/ion style manoeuvring thrust.
// Impulse: real speeds (up to 500 km/s), but reaching them in seconds needs ~2,500 g, which no
// human survives; the HUD labels that as "inertial dampers (sci-fi)". At a real 5 g the ship would
// need almost 3 hours to reach 500 km/s.
// Cruise and Light: real special relativity (time dilation, aberration, Doppler). Only the spool-up is
// compressed: at a steady 1 g a real ship needs about a year to approach c.
// Warp: science fiction. Warp n = 10^n c, Warp 1 (10c) to Warp 5 (100,000c). Space folds round the
// ship, so its clock keeps pace with Earth's and the sky doesn't distort.
export const TIERS: Record<TierKey, Tier> = {
  thrusters: { key: "thrusters", label: "Thrusters", maxSpeed: 0.2, minSpeed: 0, accel: 1 * G0, dampened: false, turn: [0.9, 0.7, 1.6], drive: "accel", rate: 0, members: false },
  impulse: { key: "impulse", label: "Impulse", maxSpeed: 500, minSpeed: 0.2, accel: 25, dampened: true, turn: [0.7, 0.55, 1.3], drive: "accel", rate: 0, members: false },
  cruise: { key: "cruise", label: "Cruise", maxSpeed: 0.5 * C_KM_S, minSpeed: 500, accel: 0, dampened: true, turn: [0.5, 0.4, 1.1], drive: "rapidity", rate: 0.11, members: true },
  light: { key: "light", label: "Light", maxSpeed: 0.9999 * C_KM_S, minSpeed: 0.9 * C_KM_S, accel: 0, dampened: true, turn: [0.4, 0.32, 1.0], drive: "rapidity", rate: 0.6, members: true },
  warp: { key: "warp", label: "Warp", maxSpeed: 1e5 * C_KM_S, minSpeed: 10 * C_KM_S, accel: 0, dampened: true, turn: [0.35, 0.28, 0.9], drive: "warp", rate: 2.2, members: true },
};
export const TIER_ORDER: TierKey[] = ["thrusters", "impulse", "cruise", "light", "warp"];

/** Lorentz factor for a speed in km/s (Infinity at c). */
export const lorentz = (v: number) => 1 / Math.sqrt(Math.max(0, 1 - (v / C_KM_S) ** 2));

/** Warp factor (1..5) for a speed, or 0 below warp. */
export const warpFactor = (v: number) => (v >= 10 * C_KM_S * 0.999 ? Math.log10(v / C_KM_S) : 0);

/** Light tier: throttle → how far below c, on a log scale (0.9c at the bottom, 0.9999c at the top). */
const lightSpeed = (t: number) => C_KM_S * (1 - 0.1 * Math.pow(1e-3, t));

/** Throttle (0..1) → target speed (km/s). Everything above Thrusters is logarithmic so small speeds stay controllable. */
export function targetSpeed(tier: Tier, throttle: number): number {
  const t = Math.min(1, Math.max(0, throttle));
  if (tier.key === "thrusters") return t * tier.maxSpeed;
  if (t <= 0) return 0;
  if (tier.key === "light") return lightSpeed(t);
  return tier.minSpeed * Math.pow(tier.maxSpeed / tier.minSpeed, t);
}

/** Inverse of targetSpeed, so switching tier keeps the current speed where possible. */
export function throttleForSpeed(tier: Tier, speed: number): number {
  if (speed <= 0) return 0;
  if (tier.key === "thrusters") return Math.min(1, speed / tier.maxSpeed);
  if (speed <= tier.minSpeed) return 0.001;
  if (tier.key === "light") return Math.min(1, Math.log((1 - speed / C_KM_S) / 0.1) / Math.log(1e-3));
  return Math.min(1, Math.log(speed / tier.minSpeed) / Math.log(tier.maxSpeed / tier.minSpeed));
}

// ---------- brake to arrive ----------

/** Warp bubbles collapse faster than they form: braking eases speed down at this rate (d ln v / dt). */
const WARP_BRAKE_RATE = 10;

/** Where to park in front of a body: three radii from its centre (at least 1,500 km above the surface). */
export const standoffKm = (radiusKm: number, isSun = false) => Math.max(radiusKm * 3, radiusKm + 1500, isSun ? SUN_MIN_DISTANCE_KM * 1.3 : 0);

/**
 * Distance (km, measured from home) the ship needs to stop from `speed` with this tier's drive.
 * Warp: speed falls exponentially, so v / rate. Cruise and Light: constant proper deceleration,
 * (c/k)(γ − 1). Thrusters and Impulse: v² / 2a.
 */
export function brakingDistance(tierKey: TierKey, speed: number): number {
  const t = TIERS[tierKey];
  if (speed <= 0) return 0;
  if (t.drive === "warp") return speed / WARP_BRAKE_RATE;
  if (t.drive === "rapidity") return (C_KM_S / t.rate) * (lorentz(Math.min(speed, C_KM_S * 0.99999999)) - 1);
  return (speed * speed) / (2 * t.accel);
}

/** Inverse of brakingDistance: the fastest speed that can still stop within `km`. */
export function brakingSpeed(tierKey: TierKey, km: number): number {
  const t = TIERS[tierKey];
  if (km <= 0) return 0;
  if (t.drive === "warp") return WARP_BRAKE_RATE * km;
  if (t.drive === "rapidity") {
    const g = 1 + (t.rate * km) / C_KM_S;
    return C_KM_S * Math.sqrt(1 - 1 / (g * g));
  }
  return Math.sqrt(2 * t.accel * km);
}

export interface BrakeInfo {
  /** km left to the parking point */
  remaining: number;
  /** km needed to stop from the current speed */
  needed: number;
  /** braking now still parks in time */
  canBrake: boolean;
  /** ship-time seconds until the last safe moment to brake (Infinity when not closing) */
  secondsLeft: number;
}

const toward = new THREE.Vector3();
/** How the brake-to-arrive looks right now for a target at `center` (km) with parking distance `standoff`. */
export function brakeInfo(s: ShipState, tierKey: TierKey, center: THREE.Vector3, standoff: number): BrakeInfo {
  toward.copy(center).sub(s.pos);
  const dist = toward.length();
  const remaining = dist - standoff;
  const speed = s.vel.length();
  const needed = brakingDistance(tierKey, speed);
  const closing = dist > 0 ? s.vel.dot(toward) / dist : 0;
  const perSecond = closing * (s.photon ? 1 : s.gamma); // home-measured km covered per second of ship time
  const canBrake = remaining > 0 && needed <= remaining && speed > 0.01;
  const secondsLeft = perSecond > 1e-9 ? (remaining - needed) / perSecond : Infinity;
  return { remaining, needed, canBrake, secondsLeft };
}

const qLook = new THREE.Quaternion();
const mLook = new THREE.Matrix4();
const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The slowest tier whose drive is rated for this speed (used to slow down from a faster tier). */
export function tierForSpeed(speed: number): TierKey {
  for (const k of TIER_ORDER) if (speed <= TIERS[k].maxSpeed * 1.25) return k;
  return "warp";
}

export interface ShipState {
  pos: THREE.Vector3; // km, heliocentric
  vel: THREE.Vector3; // km/s
  quat: THREE.Quaternion;
  angVel: THREE.Vector3; // rad/s, ship-local (x pitch, y yaw, z roll)
  /** last step's acceleration magnitude, km/s² (for the g-meter) */
  accel: number;
  /** 0..1 how hard the main engines are pushing (drives the flame) */
  thrust: number;
  /** clocks since launch, s: the ship's own (proper) time and Earth's (coordinate) time */
  tau: number;
  earth: number;
  /** Lorentz factor of the last step (1 inside the warp bubble) */
  gamma: number;
  /** riding a light pulse at exactly c (the idealised Light-tier demo) */
  photon: boolean;
  /** set by stepShip when a brake-to-arrive has parked the ship */
  arrived: boolean;
}

export interface ShipInput {
  pitch: number; // -1..1, + = nose up
  yaw: number; // -1..1, + = nose left
  roll: number; // -1..1, + = roll left
  strafeX: number; // -1..1, + = right
  strafeY: number; // -1..1, + = up
  throttle: number; // -0.5..1 (negative = reverse thrust, Assist off only)
  /** Shift: +50% in the lower tiers; in Light it rides a light pulse at exactly c (idealised) */
  boost: boolean;
  assist: boolean;
  tier: TierKey;
  /** brake to arrive: fly to `center` (km) and park `standoff` km from it, braking at the last safe moment */
  arrive?: { center: THREE.Vector3; standoff: number } | null;
}

export const newShip = (): ShipState => ({
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  quat: new THREE.Quaternion(),
  angVel: new THREE.Vector3(),
  accel: 0,
  thrust: 0,
  tau: 0,
  earth: 0,
  gamma: 1,
  photon: false,
  arrived: false,
});

const BOOST = 1.5;
const TURN_RESPONSE = 5; // 1/s: how quickly rotation follows the stick (rotation stabilisers are always on)

const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const desired = new THREE.Vector3();
const dv = new THREE.Vector3();
const dq = new THREE.Quaternion();
const axis = new THREE.Vector3();

/** Unit vectors of the ship's nose, right wing and roof in world space. */
export function shipAxes(q: THREE.Quaternion, outFwd: THREE.Vector3, outRight?: THREE.Vector3, outUp?: THREE.Vector3) {
  outFwd.set(0, 0, -1).applyQuaternion(q);
  outRight?.set(1, 0, 0).applyQuaternion(q);
  outUp?.set(0, 1, 0).applyQuaternion(q);
}

/**
 * Advance the ship by `dt` seconds of SHIP time (the pilot's clock, which is the screen's clock).
 * Below about 0.01c that is the same as Earth time. In Cruise and Light, Earth's clock runs γ times
 * faster, and the ship covers γ·v of Earth-measured distance per second of its own time (the distance
 * ahead looks shorter by γ: length contraction). Mutates and returns `s`.
 */
export function stepShip(s: ShipState, input: ShipInput, dt: number): ShipState {
  const tier = TIERS[input.tier];
  const speed = s.vel.length();
  // the drive that handles the current speed: the selected tier, or a faster one while slowing down from it
  const driveKey = TIER_ORDER.indexOf(tierForSpeed(speed)) > TIER_ORDER.indexOf(tier.key) ? tierForSpeed(speed) : tier.key;
  const drive = TIERS[driveKey];
  const fast = drive.drive !== "accel";
  const boost = input.boost && !fast && tier.key !== "light" ? BOOST : 1;

  // --- rotation: stick sets a target turn rate, stabilisers ease toward it
  const k = 1 - Math.exp(-TURN_RESPONSE * dt);
  s.angVel.x += (input.pitch * tier.turn[0] - s.angVel.x) * k;
  s.angVel.y += (input.yaw * tier.turn[1] - s.angVel.y) * k;
  s.angVel.z += (input.roll * tier.turn[2] - s.angVel.z) * k;
  const w = s.angVel.length();
  if (w > 1e-9) {
    axis.copy(s.angVel).divideScalar(w);
    dq.setFromAxisAngle(axis, w * dt);
    s.quat.multiply(dq).normalize(); // local-space rotation
  }

  shipAxes(s.quat, fwd, right, up);
  const before = dv.copy(s.vel);
  s.photon = false;

  s.arrived = false;
  if (input.arrive) {
    // brake to arrive: head for the target, coast until the braking curve, then follow it down to a stop
    const a = input.arrive;
    desired.copy(a.center).sub(s.pos);
    const dist = desired.length();
    const rem = dist - a.standoff;
    desired.divideScalar(dist || 1);
    // nose swings round to face the target
    mLook.lookAt(ORIGIN, desired, Math.abs(desired.y) > 0.99 ? right : UP);
    qLook.setFromRotationMatrix(mLook);
    s.quat.slerp(qLook, 1 - Math.exp(-2.5 * dt));
    s.angVel.multiplyScalar(Math.exp(-5 * dt));
    const g = speed < C_KM_S ? lorentz(speed) : 1;
    let v = Math.min(speed, brakingSpeed(input.tier, Math.max(0, rem)), Math.max(0, rem) / (g * dt));
    if (rem <= 0.5 || v < 0.002) {
      v = 0;
      s.arrived = true;
    }
    s.vel.copy(desired).multiplyScalar(v);
    s.thrust = speed > v + 1e-9 ? 0.9 : 0.15;
  } else if (input.tier === "light" && input.boost && input.throttle > 0) {
    // idealised: ride a light pulse. No ship with mass can do this; the HUD says so.
    s.photon = true;
    s.vel.copy(fwd).multiplyScalar(C_KM_S);
    s.thrust = 1;
  } else if (fast) {
    // Cruise / Light / Warp always fly assisted: the velocity swings round to follow the nose and the
    // speed eases toward the throttle's target (in rapidity for real relativity, in log speed for warp)
    const vt = targetSpeed(tier, Math.max(0, input.throttle));
    if (speed > 1e-9) desired.copy(s.vel).divideScalar(speed);
    else desired.copy(fwd);
    desired.lerp(fwd, 1 - Math.exp(-3 * dt)).normalize();
    let v: number;
    if (drive.drive === "rapidity") {
      const phi = Math.atanh(Math.min(speed / C_KM_S, 0.99999999));
      const phiT = Math.atanh(Math.min(vt / C_KM_S, 0.99999999));
      const step = drive.rate * dt;
      v = C_KM_S * Math.tanh(phi + Math.max(-step, Math.min(step, phiT - phi)));
      // drop out at the bottom: hand over to Impulse once slow enough
      if (vt === 0 && v < TIERS.impulse.maxSpeed) v = Math.max(0, v - TIERS.impulse.accel * dt);
    } else {
      const L = Math.log(Math.max(speed, 1)), Lt = Math.log(Math.max(vt, 1));
      const step = drive.rate * dt;
      v = Math.exp(L + Math.max(-step, Math.min(step, Lt - L)));
      if (vt === 0 && v < 2) v = 0;
    }
    s.vel.copy(desired).multiplyScalar(v);
    s.thrust = Math.min(1, Math.abs(v - speed) / Math.max(speed * 0.02, 1)) * 0.5 + Math.max(0, input.throttle) * 0.5;
  } else {
    const accel = drive.accel * boost;
    if (input.assist) {
      // Flight Assist: throttle = target speed along the nose; thrusters cancel drift and hold it
      const vt = targetSpeed(tier, Math.max(0, input.throttle)) * boost;
      const strafe = 0.05 + vt * 0.05;
      desired.copy(fwd).multiplyScalar(vt).addScaledVector(right, input.strafeX * strafe).addScaledVector(up, input.strafeY * strafe);
      const diff = desired.sub(s.vel);
      const need = diff.length();
      const can = accel * dt;
      if (need > 0) s.vel.addScaledVector(diff, Math.min(1, can / need));
      s.thrust = Math.min(1, need / Math.max(can, 1e-12)) * 0.6 + Math.max(0, input.throttle) * 0.4;
    } else {
      // Newtonian: throttle is pure thrust; the ship keeps drifting until you burn the other way
      s.vel.addScaledVector(fwd, input.throttle * accel * dt);
      s.vel.addScaledVector(right, input.strafeX * accel * 0.25 * dt);
      s.vel.addScaledVector(up, input.strafeY * accel * 0.25 * dt);
      // the drive can't push past its rated top speed (a governor, so the tier still means something)
      const cap = tier.maxSpeed * boost;
      const v = s.vel.length();
      if (v > cap && input.throttle > 0) s.vel.multiplyScalar(Math.max(cap, speed) / v);
      s.thrust = Math.abs(input.throttle);
    }
  }

  // proper acceleration felt by the crew (what the g-meter shows): d(γv)/dτ
  const v1 = s.vel.length();
  const warped = drive.drive === "warp" && !s.photon; // inside the warp bubble space itself moves: no dilation
  if (fast && !warped && !s.photon) s.accel = Math.abs(lorentz(v1) * v1 - lorentz(speed) * speed) / Math.max(dt, 1e-9);
  else s.accel = warped || s.photon ? 0 : before.sub(s.vel).length() / Math.max(dt, 1e-9);

  // clocks and distance
  if (s.photon) {
    // at exactly c no time passes on board: show the trip on Earth's clock
    s.gamma = Infinity;
    s.earth += dt;
    s.pos.addScaledVector(s.vel, dt);
  } else {
    s.gamma = warped ? 1 : lorentz(v1);
    s.tau += dt;
    s.earth += dt * s.gamma;
    s.pos.addScaledVector(s.vel, dt * s.gamma);
  }
  return s;
}

export interface Obstacle {
  center: THREE.Vector3; // km
  radiusKm: number;
}

/** Closest a ship may get to a body's surface, km. Phase 1 has no terrain, so keep a margin above the mesh. */
export const guardAltitude = (radiusKm: number) => Math.max(20, radiusKm * 0.02);
/** The Sun is too hot to approach closer than Parker Solar Probe's record (~6.9 million km from its centre). */
export const SUN_MIN_DISTANCE_KM = 6.9e6;

const n = new THREE.Vector3();
const seg = new THREE.Vector3();
const rel = new THREE.Vector3();
/**
 * Keep the ship outside every body. Returns the index of the body it was stopped at, or -1.
 * `minDist` lets the caller set the Sun's larger keep-out distance. `from` (optional) is where the ship
 * was before this frame's move: at light speed one frame can jump clean through a planet, so the whole
 * path is checked and the ship stops where it would have entered.
 */
export function proximityGuard(s: ShipState, bodies: Obstacle[], minDist: (i: number) => number, from?: THREE.Vector3): number {
  let hit = -1;
  if (from) {
    seg.copy(s.pos).sub(from);
    const len2 = seg.lengthSq();
    let first = 1;
    for (let i = 0; i < bodies.length && len2 > 0; i++) {
      const limit = minDist(i);
      rel.copy(from).sub(bodies[i].center);
      const c = rel.lengthSq() - limit * limit;
      if (c <= 0) continue; // already inside: handled below
      const b = rel.dot(seg);
      const disc = b * b - len2 * c;
      if (b >= 0 || disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / len2;
      if (t < first) {
        first = t;
        hit = i;
      }
    }
    if (hit >= 0) s.pos.copy(from).addScaledVector(seg, Math.max(0, first - 1e-9));
  }
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    n.copy(s.pos).sub(b.center);
    const d = n.length();
    const limit = minDist(i);
    if (d < limit * (1 - 1e-9) && d > 0) {
      n.divideScalar(d);
      s.pos.copy(b.center).addScaledVector(n, limit);
      const inward = s.vel.dot(n);
      if (inward < 0) s.vel.addScaledVector(n, -inward); // stop the motion into the body, keep the sideways slide
      hit = i;
    } else if (i === hit) {
      const inward = s.vel.dot(n.divideScalar(d || 1));
      if (inward < 0) s.vel.addScaledVector(n, -inward);
    }
  }
  return hit;
}
