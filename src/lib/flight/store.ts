"use client";

import { useSyncExternalStore } from "react";
import * as THREE from "three";
import { newShip, type TierKey } from "./physics";
import { bodyIndex } from "./bodies";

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
}

let state: FlightView = {
  active: false,
  paused: false,
  tier: "thrusters",
  assist: true,
  camera: "near",
  target: bodyIndex("Moon"),
  launchNonce: 0,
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
};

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
