// Run with: npm run test:flight   (Node's built-in test runner; no extra dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { C_KM_S, G0, TIERS, lorentz, newShip, proximityGuard, stepShip, targetSpeed, throttleForSpeed, warpFactor, type ShipInput } from "../src/lib/flight/physics.ts";

const input = (p: Partial<ShipInput> = {}): ShipInput => ({ pitch: 0, yaw: 0, roll: 0, strafeX: 0, strafeY: 0, throttle: 0, boost: false, assist: true, tier: "thrusters", ...p });
const run = (s: ReturnType<typeof newShip>, i: ShipInput, seconds: number) => {
  for (let n = 0; n < Math.round(seconds * 120); n++) stepShip(s, i, 1 / 120);
  return s;
};
const close = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} ± ${tol}, got ${a}`);

test("throttle maps to the tier's real speed range", () => {
  close(targetSpeed(TIERS.thrusters, 1), 0.2, 1e-12);
  close(targetSpeed(TIERS.impulse, 1), 500, 1e-9);
  close(targetSpeed(TIERS.impulse, 0.0001), 0.2, 0.01);
  assert.equal(targetSpeed(TIERS.impulse, 0), 0);
  for (const v of [0.5, 17, 191.7]) close(targetSpeed(TIERS.impulse, throttleForSpeed(TIERS.impulse, v)), v, 1e-9);
});

test("thrusters accelerate at a real 1 g", () => {
  const s = run(newShip(), input({ throttle: 1 }), 5);
  close(s.vel.length(), 5 * G0, 0.002, "speed after 5 s at 1 g");
  close(s.accel / G0, 1, 0.01);
});

test("assist reaches and holds the target speed along the nose", () => {
  const s = run(newShip(), input({ throttle: 1, tier: "impulse" }), 30);
  close(s.vel.length(), 500, 1e-6);
  close(s.vel.z, -500, 1e-6); // nose is -Z
  run(s, input({ throttle: 1, tier: "impulse" }), 2);
  close(s.accel, 0, 1e-9, "no thrust needed to hold speed");
});

test("Newtonian: no thrust means the ship keeps drifting", () => {
  const s = newShip();
  s.vel.set(0, 0, -3);
  run(s, input({ assist: false, throttle: 0, yaw: 1 }), 4); // turning doesn't change the drift
  close(s.vel.length(), 3, 1e-12);
  close(s.pos.z, -12, 1e-9);
});

test("assist cancels drift when the nose turns", () => {
  const s = newShip();
  s.vel.set(0.1, 0, 0); // sliding sideways
  run(s, input({ throttle: 0 }), 20);
  close(s.vel.length(), 0, 1e-9);
});

test("turning: full yaw stick turns the nose left at the tier rate", () => {
  const s = run(newShip(), input({ yaw: 1 }), 3);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat);
  assert.ok(fwd.x < -0.5, "nose swung toward -X (left)");
});

test("proximity guard keeps the ship above the surface and stops inward motion", () => {
  const s = newShip();
  s.pos.set(6371 + 5, 0, 0);
  s.vel.set(-2, 1, 0);
  const hit = proximityGuard(s, [{ center: new THREE.Vector3(), radiusKm: 6371 }], () => 6371 + 130);
  assert.equal(hit, 0);
  close(s.pos.length(), 6501, 1e-9);
  close(s.vel.x, 0, 1e-12);
  close(s.vel.y, 1, 1e-12);
});

test("fast tiers map throttle to real fractions of c and warp factors", () => {
  close(targetSpeed(TIERS.cruise, 1), 0.5 * C_KM_S, 1e-6);
  close(targetSpeed(TIERS.cruise, 0.0001), 500, 1);
  close(targetSpeed(TIERS.light, 0.0001) / C_KM_S, 0.9, 1e-4);
  close(targetSpeed(TIERS.light, 1) / C_KM_S, 0.9999, 1e-12);
  close(warpFactor(targetSpeed(TIERS.warp, 0.0001)), 1, 1e-3);
  close(warpFactor(targetSpeed(TIERS.warp, 1)), 5, 1e-9);
  for (const k of ["cruise", "light", "warp"] as const)
    for (const t of [0.2, 0.5, 0.9]) close(throttleForSpeed(TIERS[k], targetSpeed(TIERS[k], t)), t, 1e-9, k);
  close(lorentz(0.99 * C_KM_S), 7.0888, 1e-3);
  close(lorentz(0.9999 * C_KM_S), 70.712, 1e-2);
});

test("at 0.99c Earth's clock runs about 7 times faster than the ship's", () => {
  const s = run(newShip(), input({ throttle: throttleForSpeed(TIERS.light, 0.99 * C_KM_S), tier: "light" }), 30);
  close(s.vel.length() / C_KM_S, 0.99, 1e-9, "speed");
  const tau0 = s.tau, earth0 = s.earth, x0 = s.pos.length();
  run(s, input({ throttle: throttleForSpeed(TIERS.light, 0.99 * C_KM_S), tier: "light" }), 10);
  close((s.earth - earth0) / (s.tau - tau0), 7.0888, 1e-3, "clock ratio");
  // Earth-frame distance covered in 10 s of ship time: γ·v·τ
  close((s.pos.length() - x0) / (7.0888 * 0.99 * C_KM_S * 10), 1, 1e-3, "distance");
});

test("riding a light pulse at exactly c stops the ship's clock", () => {
  const s = run(newShip(), input({ throttle: 1, tier: "light", boost: true }), 2);
  close(s.vel.length(), C_KM_S, 1e-6);
  assert.equal(s.tau, 0);
  close(s.earth, 2, 1e-9);
});

test("warp has no time dilation and slows back down to a stop", () => {
  const s = run(newShip(), input({ throttle: 1, tier: "warp" }), 20);
  close(warpFactor(s.vel.length()), 5, 1e-6);
  close(s.earth, s.tau, 1e-9, "clocks match in the warp bubble");
  run(s, input({ throttle: 0, tier: "warp" }), 15);
  assert.equal(s.vel.length(), 0);
});

test("a light-speed jump can't pass through a planet", () => {
  const s = newShip();
  const from = new THREE.Vector3(-100_000, 0, 0);
  s.pos.set(100_000, 0, 0); // one frame jumped right past a body at the origin
  s.vel.set(C_KM_S, 0, 0);
  const hit = proximityGuard(s, [{ center: new THREE.Vector3(), radiusKm: 6371 }], () => 6391, from);
  assert.equal(hit, 0);
  close(s.pos.x, -6391, 1e-3, "stopped where it would have hit");
});

test("aberration crowds the sky forward and Doppler blue-shifts ahead, red-shifts behind", async () => {
  const { aberrate } = await import("../src/lib/flight/relativity.ts");
  const beta = new THREE.Vector3(0.99, 0, 0);
  const out = new THREE.Vector3();
  // a star straight ahead stays ahead, blue-shifted by sqrt((1+β)/(1−β))
  close(aberrate(new THREE.Vector3(1, 0, 0), beta, out), Math.sqrt(1.99 / 0.01), 1e-6);
  close(out.x, 1, 1e-9);
  // a star at 90° appears at cos θ′ = β (about 8° from the nose) with D = γ
  const d90 = aberrate(new THREE.Vector3(0, 1, 0), beta, out);
  close(out.x, 0.99, 1e-9);
  close(d90, lorentz(0.99 * C_KM_S), 1e-6);
  // straight behind: red-shifted by sqrt((1−β)/(1+β))
  close(aberrate(new THREE.Vector3(-1, 0, 0), beta, out), Math.sqrt(0.01 / 1.99), 1e-6);
});

test("brake to arrive parks the ship at the standoff distance, if pressed before the last safe point", async () => {
  const { brakeInfo, brakingDistance, brakingSpeed, standoffKm } = await import("../src/lib/flight/physics.ts");
  for (const k of ["impulse", "cruise", "light", "warp"] as const)
    for (const v of [100, 0.3 * C_KM_S, 0.999 * C_KM_S, 500 * C_KM_S]) {
      if (k !== "warp" && v >= C_KM_S) continue;
      close(brakingSpeed(k, brakingDistance(k, v)) / v, 1, 1e-6, k);
    }
  const center = new THREE.Vector3(0, 0, -5e7); // a Moon-sized target 50 million km ahead
  const standoff = standoffKm(1737.4);
  for (const [tier, beta] of [["cruise", 0.5], ["light", 0.999], ["warp", 30]] as const) {
    const s = newShip();
    s.vel.set(0, 0, -beta * C_KM_S);
    s.gamma = beta < 1 ? lorentz(beta * C_KM_S) : 1;
    const info = brakeInfo(s, tier, center, standoff);
    assert.ok(info.canBrake, `${tier} can brake from 50 million km`);
    const i = input({ tier, throttle: 1, arrive: { center, standoff } });
    for (let n = 0; n < 120 * 600 && !s.arrived; n++) stepShip(s, i, 1 / 120);
    assert.ok(s.arrived, `${tier} arrived`);
    close(s.pos.distanceTo(center), standoff, 1, `${tier} parked at the standoff`);
    assert.equal(s.vel.length(), 0);
  }
  // too late: closer than the braking distance
  const s = newShip();
  s.vel.set(0, 0, -0.9999 * C_KM_S);
  s.gamma = lorentz(0.9999 * C_KM_S);
  assert.equal(brakeInfo(s, "light", new THREE.Vector3(0, 0, -1e6), standoff).canBrake, false);
});
