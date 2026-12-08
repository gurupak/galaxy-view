"use client";

import { useSyncExternalStore } from "react";
import { planTrip, stateAtTau, type Trip, type TripMode } from "./relativity";
import { destinationByKey, type Destination } from "./destinations";

export interface JourneySettings {
  dest: string;
  mode: TripMode;
  accelG: number;
  /** cruise speed (cruise mode) or speed limit (rocket mode, 1 = none) */
  maxBeta: number;
  roundTrip: boolean;
  stayYears: number;
  /** traveller's age at launch (the twin who stays home is the same age) */
  age: number;
}

export interface JourneyView extends JourneySettings {
  member: boolean;
  /** setup panel open (before launch, or reopened) */
  setup: boolean;
  playing: boolean;
  /** playback speed multiplier on top of the trip's base rate */
  rate: number;
  /** aberration + Doppler + searchlight ("what you'd really see") */
  realView: boolean;
  diagram: boolean;
  /** members-only feature a guest tried to use (opens the sign-up dialog) */
  gate: string | null;
  trip: Trip;
  destination: Destination;
  /** bumps on every launch so the scene resets */
  launchNonce: number;
  /** wall-clock time of the launch (ms): the home calendar counts from here */
  launchedAt: number;
}

export const GUEST_SETTINGS: JourneySettings = { dest: "proxima-centauri", mode: "rocket", accelG: 1, maxBeta: 1, roundTrip: true, stayYears: 0, age: 30 };

const build = (s: JourneySettings) =>
  planTrip({ distanceLy: destinationByKey(s.dest).ly, mode: s.mode, accelG: s.accelG, maxBeta: s.maxBeta, roundTrip: s.roundTrip, stayYears: s.roundTrip ? s.stayYears : 0 });

let state: JourneyView = {
  ...GUEST_SETTINGS,
  member: false,
  setup: true,
  playing: false,
  rate: 1,
  realView: false,
  diagram: true,
  gate: null,
  trip: build(GUEST_SETTINGS),
  destination: destinationByKey(GUEST_SETTINGS.dest),
  launchNonce: 0,
  launchedAt: Date.now(),
};

const listeners = new Set<() => void>();
const SETTING_KEYS: (keyof JourneySettings)[] = ["dest", "mode", "accelG", "maxBeta", "roundTrip", "stayYears", "age"];

export const journeyStore = {
  get: () => state,
  set(patch: Partial<JourneyView> | ((s: JourneyView) => Partial<JourneyView>)) {
    const p = typeof patch === "function" ? patch(state) : patch;
    const next = { ...state, ...p };
    if (SETTING_KEYS.some((k) => k in p && p[k] !== state[k])) {
      next.trip = build(next);
      next.destination = destinationByKey(next.dest);
    }
    state = next;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export function useJourney<T>(selector: (s: JourneyView) => T): T {
  return useSyncExternalStore(journeyStore.subscribe, () => selector(state), () => selector(state));
}

/**
 * Playback clock (mutable, read every frame, never through React). The trip plays in ship time: the
 * whole thing takes about BASE_SECONDS of screen time at 1×, whatever its length, so a 7-year trip
 * and a 57-year one both fit in a sitting. The HUD always says how much ship time a second covers.
 */
export const BASE_SECONDS = 75;
export const playback = { tau: 0 };

export const shipYearsPerSecond = (s: JourneyView = state) => (s.trip.tauTotal / BASE_SECONDS) * s.rate;

export function launch() {
  playback.tau = 0;
  journeyStore.set((s) => ({ setup: false, playing: true, launchNonce: s.launchNonce + 1, launchedAt: Date.now() }));
}

export const RATES = [0.25, 0.5, 1, 2, 4, 8];


/** Per-frame values the 3D scene works out and the HUD shows (written by the scene, read by the HUD). */
export const frame = {
  state: stateAtTau(state.trip, 0),
  camera: null as import("three").PerspectiveCamera | null,
  /** apparent directions (scene axes, unit) of the destination and the Sun, and their apparent magnitudes */
  destDir: null as import("three").Vector3 | null,
  sunDir: null as import("three").Vector3 | null,
  destMag: 99,
  sunMag: 99,
  /** 0..1 how much of the Earth sky (catalogue stars, Milky Way band) is still drawn */
  skyFade: 1,
  /** the view's β was capped for the shaders (float precision), as a fraction of c */
  viewCapped: false,
};

// dev-only handle for debugging and browser tests
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __journey: unknown }).__journey = { journeyStore, playback, frame };
}
