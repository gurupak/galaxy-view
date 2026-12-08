// Run with: npm run test:journey   (Node's built-in test runner; no extra dependencies)
// Expected values are worked out independently from the closed-form textbook results
// (e.g. Gourgoulhon, "Special Relativity in General Frames", ch. 12; the Usenet Physics FAQ "Relativistic Rocket").
import { test } from "node:test";
import assert from "node:assert/strict";
import { G_LY_YR2, LY_M, betaOfGamma, gammaOf, planTrip, stateAtT, stateAtTau, worldline, type TripPlan } from "../src/lib/journey/relativity.ts";

const close = (a: number, b: number, tol: number, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);
const rel = (a: number, b: number, tol: number, msg = "") => assert.ok(Math.abs(a / b - 1) <= tol, `${msg} expected ${b} (±${tol * 100}%), got ${a}`);
const plan = (p: Partial<TripPlan>): TripPlan => ({ distanceLy: 4.2465, mode: "rocket", accelG: 1, maxBeta: 1, roundTrip: false, stayYears: 0, ...p });

test("constants", () => {
  close(LY_M, 9.4607304725808e15, 1); // IAU light year
  close(G_LY_YR2, 1.032295, 1e-6); // 1 g in ly/yr²
  close(gammaOf(0.99), 7.0888, 1e-4);
  close(gammaOf(0.6), 1.25, 1e-12);
  close(betaOfGamma(1.25), 0.6, 1e-12);
});

test("cruise at 0.99c: the design doc's worked examples", () => {
  const a = planTrip(plan({ distanceLy: 10, mode: "cruise", maxBeta: 0.99 }));
  close(a.tTotal, 10 / 0.99, 1e-9, "home time");
  close(a.tauTotal, 10 / 0.99 / gammaOf(0.99), 1e-9, "ship time = t/γ");
  close(a.tauTotal, 1.425, 0.001);
  const b = planTrip(plan({ distanceLy: 70, mode: "cruise", maxBeta: 0.99 }));
  close(b.tauTotal, 9.975, 0.001);
  close(b.tTotal, 70.707, 0.001);
});

test("1 g to Proxima Centauri: flip at the midpoint", () => {
  const d = 4.2465;
  const a = G_LY_YR2;
  const trip = planTrip(plan({ distanceLy: d }));
  // closed form: τ = (2/a) acosh(1 + a d/2), t = (2/a) sinh(acosh(1 + a d/2))
  const g = 1 + (a * d) / 2;
  close(trip.tauTotal, (2 / a) * Math.acosh(g), 1e-12);
  close(trip.tTotal, (2 / a) * Math.sqrt(g * g - 1), 1e-12);
  close(trip.tauTotal, 3.55, 0.01, "ship years");
  close(trip.tTotal, 5.88, 0.01, "home years");
  close(trip.peakGamma, g, 1e-12);
  close(trip.peakBeta, 0.94966, 1e-4);
  // midpoint really is half way, at the top speed
  const mid = stateAtTau(trip, trip.tauTotal / 2);
  close(mid.x, d / 2, 1e-12);
  close(mid.gamma, g, 1e-9);
  // arrives at rest, exactly at the star
  const end = stateAtTau(trip, trip.tauTotal);
  close(end.x, d, 1e-12);
  close(end.beta, 0, 1e-12);
  close(end.feltG, 1, 1e-12);
});

test("twin paradox round trip to Proxima at 1 g", () => {
  const trip = planTrip(plan({ roundTrip: true }));
  close(trip.tauTotal, 7.1, 0.02, "traveller ages");
  close(trip.tTotal, 11.745, 0.002, "twin at home ages");
  const home = stateAtTau(trip, trip.tauTotal);
  close(home.x, 0, 1e-12);
  close(home.beta, 0, 1e-12);
  // symmetric: the turnaround is at half of both clocks
  close(trip.arriveTau, trip.tauTotal / 2, 1e-12);
  close(trip.arriveT, trip.tTotal / 2, 1e-12);
  // a stay at the star adds the same time to both clocks (both at rest)
  const stay = planTrip(plan({ roundTrip: true, stayYears: 1 }));
  close(stay.tauTotal - trip.tauTotal, 1, 1e-12);
  close(stay.tTotal - trip.tTotal, 1, 1e-12);
});

test("galactic centre and Andromeda at 1 g", () => {
  const gc = planTrip(plan({ distanceLy: 26_670 }));
  close(gc.tauTotal, 19.8, 0.1);
  rel(gc.tTotal, 26_672, 1e-3);
  const m31 = planTrip(plan({ distanceLy: 2.5e6 }));
  close(m31.tauTotal, 28.6, 0.1);
  rel(m31.tTotal, 2.5e6, 1e-5);
  // still slower than light, with 1 − β resolved instead of rounding to 0
  const mid = stateAtTau(m31, m31.tauTotal / 2);
  assert.ok(mid.oneMinusBeta > 0 && mid.oneMinusBeta < 1e-11, `1 − β = ${mid.oneMinusBeta}`);
  close(mid.oneMinusBeta, 1 - betaOfGamma(mid.gamma), 1e-14);
});

test("rocket with a speed limit: accelerate, coast, brake", () => {
  const d = 10, a = 1 * G_LY_YR2, beta = 0.9;
  const trip = planTrip(plan({ distanceLy: d, maxBeta: beta }));
  assert.deepEqual(trip.segments.map((s) => s.phase), ["accel", "coast", "decel"]);
  const phi = Math.atanh(beta), gm = gammaOf(beta);
  const xBurn = (gm - 1) / a;
  const tau = (2 * phi) / a + (d - 2 * xBurn) / (gm * beta);
  const t = (2 * Math.sinh(phi)) / a + (d - 2 * xBurn) / beta;
  close(trip.tauTotal, tau, 1e-12);
  close(trip.tTotal, t, 1e-12);
  close(trip.peakBeta, beta, 1e-12);
  close(stateAtTau(trip, trip.tauTotal).x, d, 1e-12);
});

test("photon-rocket fuel: m0/m1 = e^Δφ", () => {
  const trip = planTrip(plan({}));
  close(trip.massRatio, Math.exp(2 * trip.peakPhi), 1e-9);
  close(trip.massRatio, 38.73, 0.01); // per kg of ship, one way to Proxima at 1 g
  close(trip.arriveMassRatio, trip.massRatio, 1e-9);
  const round = planTrip(plan({ roundTrip: true, stayYears: 1 }));
  close(round.massRatio, trip.massRatio ** 2, 1e-6);
  close(round.arriveMassRatio, trip.massRatio, 1e-9);
  const cruise = planTrip(plan({ mode: "cruise", maxBeta: 0.6, roundTrip: true }));
  close(cruise.massRatio, Math.exp(4 * Math.atanh(0.6)), 1e-9); // 4 instant speed changes
});

test("state by home time and by ship time agree", () => {
  for (const p of [plan({ roundTrip: true, stayYears: 0.5 }), plan({ mode: "cruise", maxBeta: 0.8, roundTrip: true }), plan({ distanceLy: 20, maxBeta: 0.95 })]) {
    const trip = planTrip(p);
    for (let i = 0; i <= 50; i++) {
      const a = stateAtTau(trip, (trip.tauTotal * i) / 50);
      const b = stateAtT(trip, a.t);
      close(b.tau, a.tau, 1e-9, "τ");
      close(b.x, a.x, 1e-9, "x");
    }
  }
});

test("proper time is the integral of dt/γ along the worldline", () => {
  const trip = planTrip(plan({ distanceLy: 12, maxBeta: 0.97, roundTrip: true }));
  let tau = 0;
  const n = 200_000;
  for (let i = 0; i < n; i++) {
    const s = stateAtT(trip, ((i + 0.5) / n) * trip.tTotal);
    tau += trip.tTotal / n / s.gamma;
  }
  close(tau, trip.tauTotal, 1e-6);
});

test("clocks seen from the ship", () => {
  const trip = planTrip(plan({ distanceLy: 10, mode: "cruise", maxBeta: 0.6, roundTrip: true }));
  // out at 0.6c (γ = 1.25): 16.67 years at home, 13.33 on board
  close(trip.arriveT, 10 / 0.6, 1e-9);
  close(trip.arriveTau, 10 / 0.6 / 1.25, 1e-9);
  const out = stateAtTau(trip, 5);
  close(out.homeRate, 0.5, 1e-12, "receding at 0.6c: Doppler √(0.4/1.6)");
  close(out.homeSeen, out.t - out.x, 1e-12);
  close(out.homeNow, out.t - 0.6 * out.x, 1e-12);
  // in the ship's frame, home's clock runs slow by γ on the way out too (it's symmetric)...
  close(out.homeNow, out.tau / 1.25, 1e-9);
  const back = stateAtTau(trip, trip.arriveTau + 1e-9);
  close(back.homeRate, 2, 1e-9, "approaching at 0.6c");
  // ...and the turnaround makes home's "now" jump forward by 2βx = 12 years
  const before = stateAtTau(trip, trip.arriveTau - 1e-9);
  close(back.homeNow - before.homeNow, 2 * 0.6 * 10, 1e-6);
  // length contraction: the crew measures the remaining distance shorter by γ
  close(out.leftShip, out.leftHome / 1.25, 1e-12);
});

test("worldline stays inside the light cone", () => {
  const pts = worldline(planTrip(plan({ roundTrip: true })));
  for (let i = 1; i < pts.length; i++) {
    const dx = Math.abs(pts[i][0] - pts[i - 1][0]), dt = pts[i][1] - pts[i - 1][1];
    assert.ok(dt >= 0 && dx <= dt + 1e-12, "timelike");
  }
});
