// Run with: npm run test:flight   (Node's built-in test runner; no extra dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { G0, TIERS, newShip, proximityGuard, stepShip, targetSpeed, throttleForSpeed, type ShipInput } from "../src/lib/flight/physics.ts";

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
