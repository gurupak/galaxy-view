"use client";

import { useSyncExternalStore } from "react";
import * as THREE from "three";
import { brakeInfo, newShip, standoffKm, type TierKey } from "./physics";
import { FLIGHT_BODIES, bodyIndex, bodyPositions } from "./bodies";

export type FlightCamera = "near" | "far";

export interface FlightView {
  active: boolean;
  paused: boolean; // Esc menu open (physics stops; the real clock keeps running)
  tier: TierKey;
  assist: boolean;
  camera: FlightCamera;
  target: number; // index into FLIGHT_BODIES, -1 = none
  /** bumps when flight starts, so the scene re-spawns the ship */
  launchNonce: number;
  /** signed-in member: Cruise, Light and Warp unlocked */
  member: boolean;
  /** short message about a locked tier, cleared after a few seconds */
  notice: string;
}

let state: FlightView = {
  active: false,
  paused: false,
  tier: "thrusters",
  assist: true,
  camera: "near",
  target: bodyIndex("Moon"),
  launchNonce: 0,
  member: false,
  notice: "",
};

const listeners = new Set<() => void>();

export const flightStore = {
  get: () => state,
  set(patch: Partial<FlightView> | ((s: FlightView) => Partial<FlightView>)) {
    state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export function useFlight<T>(selector: (s: FlightView) => T): T {
  return useSyncExternalStore(flightStore.subscribe, () => selector(state), () => selector(state));
}

/** Mutable per-frame flight data (never put through React). */
export const flight = {
  ship: newShip(),
  /** -0.5..1; W/S and the mouse wheel move it, Z/X jump to full/zero */
  throttle: 0,
  boost: false,
  /** virtual stick from the mouse, -1..1 */
  stick: { x: 0, y: 0 },
  /** right-mouse free look: camera arm angles around the ship (radians), eases back to 0 on release */
  look: { yaw: 0, pitch: 0, active: false },
  /** body the ship's velocity is measured against (the innermost sphere of influence it is in) */
  ref: 0,
  /** body index the proximity guard stopped us at this frame (-1 = clear) */
  blockedBy: -1,
  /** the camera the flight scene renders with, for the HUD's screen projection */
  camera: null as THREE.PerspectiveCamera | null,
  /** Earth's clock minus the real clock, s: grows while time dilation makes Earth age faster than you */
  timeOffset: 0,
  /**
   * where each body APPEARS from the ship (km, body − ship, bent by aberration near light speed):
   * the scene draws bodies here and the HUD puts markers here
   */
  apparent: FLIGHT_BODIES.map(() => new THREE.Vector3()),
  /** Doppler factor for each body's light (1 = no shift) */
  doppler: FLIGHT_BODIES.map(() => 1),
  /** performance.now() of the last emergency stop (a fast flight path that would have hit a body) */
  emergencyAt: -1e9,
  emergencyBody: -1,
  /** brake to arrive: armed for this target, parking `standoff` km from its centre */
  arrive: { active: false, target: -1, standoff: 0 },
  /** performance.now() of the last park, and of the last brake press that came too late */
  arrivedAt: -1e9,
  arrivedTarget: -1,
  brakeDeniedAt: -1e9,
};

/** B / the Brake button: arm a brake-to-arrive on the current target (or cancel one). Too late = nothing happens. */
export function toggleBrake() {
  if (flight.arrive.active) {
    flight.arrive.active = false;
    return;
  }
  const st = flightStore.get();
  if (st.target < 0) return;
  const b = FLIGHT_BODIES[st.target];
  const standoff = standoffKm(b.radiusKm, b.kind === "star");
  if (!brakeInfo(flight.ship, st.tier, bodyPositions[st.target], standoff).canBrake) {
    flight.brakeDeniedAt = performance.now();
    return;
  }
  flight.arrive = { active: true, target: st.target, standoff };
}

export function enterFlight() {
  flightStore.set((s) => ({ active: true, paused: false, launchNonce: s.launchNonce + 1 }));
}
export function leaveFlight() {
  flightStore.set({ active: false, paused: false });
}

// dev-only handle for debugging and browser tests
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __flight: unknown }).__flight = { flight, flightStore };
}
