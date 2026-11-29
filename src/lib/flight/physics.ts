// Ship flight model. Pure functions (no React, no rendering), so they can be unit tested.
//
// Units: position km, velocity km/s, acceleration km/s², angles radians. The ship's nose is local -Z,
// its roof local +Y, its right wing local +X (the usual three.js camera convention).
import * as THREE from "three";

export const G0 = 0.00980665; // standard gravity, km/s²

export type TierKey = "thrusters" | "impulse";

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
}

// Thrusters: real numbers, 1 g of cold-gas/ion style manoeuvring thrust.
// Impulse: real speeds (up to 500 km/s), but reaching them in seconds needs ~2,500 g, which no
// human survives; the HUD labels that as "inertial dampers (sci-fi)". At a real 5 g the ship would
// need almost 3 hours to reach 500 km/s.
export const TIERS: Record<TierKey, Tier> = {
  thrusters: { key: "thrusters", label: "Thrusters", maxSpeed: 0.2, accel: 1 * G0, dampened: false, turn: [0.9, 0.7, 1.6] },
  impulse: { key: "impulse", label: "Impulse", maxSpeed: 500, accel: 25, dampened: true, turn: [0.7, 0.55, 1.3] },
};
export const TIER_ORDER: TierKey[] = ["thrusters", "impulse"];

/** Slowest speed the Impulse drive holds; below this the throttle is linear. */
const IMPULSE_MIN = 0.2;

/** Throttle (0..1) → target speed (km/s). Impulse is logarithmic so small speeds stay controllable. */
export function targetSpeed(tier: Tier, throttle: number): number {
  const t = Math.min(1, Math.max(0, throttle));
  if (tier.key === "thrusters") return t * tier.maxSpeed;
  if (t <= 0) return 0;
  return IMPULSE_MIN * Math.pow(tier.maxSpeed / IMPULSE_MIN, t);
}

/** Inverse of targetSpeed, so switching tier keeps the current speed where possible. */
export function throttleForSpeed(tier: Tier, speed: number): number {
  if (speed <= 0) return 0;
  if (tier.key === "thrusters") return Math.min(1, speed / tier.maxSpeed);
  if (speed <= IMPULSE_MIN) return 0.001;
  return Math.min(1, Math.log(speed / IMPULSE_MIN) / Math.log(tier.maxSpeed / IMPULSE_MIN));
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
}

export interface ShipInput {
  pitch: number; // -1..1, + = nose up
  yaw: number; // -1..1, + = nose left
  roll: number; // -1..1, + = roll left
  strafeX: number; // -1..1, + = right
  strafeY: number; // -1..1, + = up
  throttle: number; // -0.5..1 (negative = reverse thrust, Assist off only)
  boost: boolean;
  assist: boolean;
  tier: TierKey;
}

export const newShip = (): ShipState => ({
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  quat: new THREE.Quaternion(),
  angVel: new THREE.Vector3(),
  accel: 0,
  thrust: 0,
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

/** Advance the ship by `dt` seconds. Mutates and returns `s`. */
export function stepShip(s: ShipState, input: ShipInput, dt: number): ShipState {
  const tier = TIERS[input.tier];
  const boost = input.boost ? BOOST : 1;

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
  const speed = s.vel.length();
  // braking from Impulse speeds uses the main drive, even when the Thrusters tier is selected
  const accel = (speed > TIERS.thrusters.maxSpeed * 1.25 ? Math.max(tier.accel, TIERS.impulse.accel) : tier.accel) * boost;
  const before = dv.copy(s.vel);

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

  s.accel = before.sub(s.vel).length() / Math.max(dt, 1e-9);
  s.pos.addScaledVector(s.vel, dt);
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
/**
 * Keep the ship outside every body. Returns the index of the body it was stopped at, or -1.
 * `minDist` lets the caller set the Sun's larger keep-out distance.
 */
export function proximityGuard(s: ShipState, bodies: Obstacle[], minDist: (i: number) => number): number {
  let hit = -1;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    n.copy(s.pos).sub(b.center);
    const d = n.length();
    const limit = minDist(i);
    if (d < limit && d > 0) {
      n.divideScalar(d);
      s.pos.copy(b.center).addScaledVector(n, limit);
      const inward = s.vel.dot(n);
      if (inward < 0) s.vel.addScaledVector(n, -inward); // stop the motion into the body, keep the sideways slide
      hit = i;
    }
  }
  return hit;
}
