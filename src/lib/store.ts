"use client";

import { useSyncExternalStore } from "react";
import type { Object3D } from "three";
import { nowSinceJ2000 } from "./ephemeris";

export interface ViewState {
  paused: boolean;
  timeScale: number;
  focus: number | null; // -1 Sun, 0..7 planets, null free camera
  focusMoon: string | null; // name of a followed moon (its planet stays in `focus`, Charon has none)
  helpOpen: boolean;
  uiHidden: boolean;
  cinematic: boolean;
  resetNonce: number;
  topNonce: number;
}

let state: ViewState = {
  paused: false,
  timeScale: 1,
  focus: null,
  focusMoon: null,
  helpOpen: false,
  uiHidden: false,
  cinematic: true,
  resetNonce: 0,
  topNonce: 0,
};

const listeners = new Set<() => void>();

export const viewStore = {
  get: () => state,
  set(patch: Partial<ViewState> | ((s: ViewState) => Partial<ViewState>)) {
    const next = { ...(typeof patch === "function" ? patch(state) : patch) };
    if ("focus" in next && !("focusMoon" in next)) next.focusMoon = null; // picking a planet/Sun or freeing the camera drops a moon
    if ((next.timeScale !== undefined && next.timeScale !== 1) || next.paused === true) sim.live = false;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export function useView<T>(selector: (s: ViewState) => T): T {
  return useSyncExternalStore(viewStore.subscribe, () => selector(state), () => selector(state));
}

// Mutable, non-React simulation clock + registry of body objects (read every frame).
export const sim = {
  /** Simulated time: seconds since J2000 (explorer). 1× speed = the real clock. */
  time: nowSinceJ2000(),
  /** Cinematic clock for the splash (seconds, always ~1 per real second). */
  cine: 0,
  /** Wall-clock seconds since the scene started (for purely visual pulses). */
  wall: 0,
  /** true in the explorer (real positions), false on the splash (cinematic row). */
  realistic: true,
  /** Locked to the real clock (true until the user pauses or changes speed). */
  live: true,
  /** 0 = low grazing view (reference 1), 1 = high top-down view (reference 2). */
  topBlend: 0,
  bodies: new Map<number, Object3D>(),
  moons: new Map<string, Object3D>(),
};

/** Time multipliers: simulated seconds per real second. */
/** pixels the pointer may move between down and up and still count as a click (not an orbit drag) */
export const CLICK_SLOP = 6;

export const SPEEDS: { value: number; label: string }[] = [
  { value: 1, label: "Real time" },
  { value: 60, label: "1 min/s" },
  { value: 3600, label: "1 hour/s" },
  { value: 86400, label: "1 day/s" },
  { value: 604800, label: "1 week/s" },
  { value: 2629800, label: "1 month/s" },
  { value: 31557600, label: "1 year/s" },
];
export const speedLabel = (v: number) => SPEEDS.find((s) => s.value === v)?.label ?? `${v}×`;
export function stepSpeed(current: number, dir: 1 | -1) {
  const i = Math.max(0, SPEEDS.findIndex((s) => s.value === current));
  return SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + dir))].value;
}
/** Explorer = real positions; splash = cinematic row. Idempotent, safe to call while rendering. */
export function setRealistic(on: boolean) {
  sim.realistic = on;
}

/** Advance the one simulation clock by a frame (pause and speed are global). */
export function advanceSim(dt: number) {
  const s = state;
  const step = Math.min(dt, 0.1);
  sim.wall += step;
  if (s.paused) return;
  sim.cine += step;
  // at 1× keep locked to the real clock (no drift from frame timing)
  sim.time = sim.live ? nowSinceJ2000() : sim.time + step * s.timeScale;
}

/** Jump the simulation back to the real current moment at real-time speed. */
export function goToNow() {
  sim.time = nowSinceJ2000();
  sim.live = true;
  viewStore.set({ timeScale: 1, paused: false });
}

// dev-only handle for debugging and browser tests
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __galaxy: unknown }).__galaxy = { sim, viewStore };
}
