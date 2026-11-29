"use client";

import { useSyncExternalStore } from "react";
import * as THREE from "three";
import { AU_KM, LIGHT_SPEED_KM_S, YEAR_S } from "./ephemeris";
import { GAL_TO_SCENE, raDecToScene } from "./sky";

/*
 * The zoom out from the Solar System to the Local Group.
 *
 * One number drives everything: the camera's distance from its target, D, in light years
 * (stored as log10). The cosmic scene renders with 1 world unit = D light years, so the camera is
 * always 1 unit from the target and every layer (true-scale Solar System, Oort cloud, nearby
 * stars, Milky Way, Local Group) is a group scaled by 1/D and offset by (origin − target)/D,
 * worked out in double precision on the CPU. Nothing on the GPU ever sees a big number, which is
 * the "floating origin" that keeps 1 AU and 2.5 million light years in the same view.
 */

export const LY_KM = LIGHT_SPEED_KM_S * YEAR_S; // Julian light year
export const AU_PER_LY = LY_KM / AU_KM; // ≈ 63,241
export const auToLy = (au: number) => au / AU_PER_LY;

/** Distance from the Sun to Sagittarius A* (GRAVITY Collaboration 2019), light years. */
export const R0_LY = 26_670;
/** The Sun sits about 20 parsecs (65 ly) above the galactic mid-plane (Bennett & Bovy 2019). */
export const SUN_Z_LY = 65;
export const KPC_LY = 3261.56;

/** Galactic-frame vector (x → Galactic Centre, y → direction of rotation l=90°, z → north galactic pole) → scene. */
export const GAL_MATRIX4 = new THREE.Matrix4().setFromMatrix3(GAL_TO_SCENE);
export const galVecToScene = (x: number, y: number, z: number, out = new THREE.Vector3()) => out.set(x, y, z).applyMatrix3(GAL_TO_SCENE);

/** The Galactic Centre in scene coordinates (light years from the Sun). */
export const GC_POS = galVecToScene(R0_LY, 0, -SUN_Z_LY);
/** Andromeda (M31), and the Local Group's barycentre (roughly 40% of the way from the Milky Way to M31). */
export const M31_POS = raDecToScene(10.6847, 41.269).multiplyScalar(2_500_000);
export const LG_CENTRE = GC_POS.clone().lerp(M31_POS, 0.4);

/** where the zoom starts: the Solar System view handing over at its widest (≈ 220 AU across the view). */
export const LOG_MIN = Math.log10(auToLy(220));
export const LOG_MAX = Math.log10(9e6);

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 → 1 → 0 window: fades in over [a,b], out over [c,d]. */
export const band = (x: number, a: number, b: number, c: number, d: number) => smooth(a, b, x) * (1 - smooth(c, d, x));

export interface Stop {
  key: string;
  label: string;
  logD: number;
  /** polar angle of the view from the frame's north (radians), optional */
  tilt?: number;
  members?: boolean;
}
export const STOPS: Stop[] = [
  { key: "solar", label: "Solar System", logD: LOG_MIN },
  { key: "helio", label: "Heliosphere", logD: Math.log10(auToLy(900)), tilt: 1.0 },
  { key: "oort", label: "Oort Cloud", logD: Math.log10(4.5), tilt: 1.0 },
  { key: "stars", label: "Nearest stars", logD: Math.log10(45), tilt: 1.05 },
  { key: "milkyway", label: "Milky Way", logD: Math.log10(150_000), tilt: 0.75, members: true },
  { key: "local", label: "Local Group", logD: Math.log10(3_600_000), tilt: 0.9, members: true },
];
/** Guests can fly out to the stars around us; the Milky Way and beyond are for members. */
export const GUEST_LOG_MAX = Math.log10(2_500);

export function scaleName(logD: number) {
  if (logD < Math.log10(auToLy(2_500))) return "The Solar System · true scale";
  if (logD < Math.log10(12)) return "The Oort Cloud";
  if (logD < 3.6) return "The Solar Neighbourhood";
  if (logD < 5.55) return "The Milky Way";
  return "The Local Group";
}

/** Human distance: AU while it is small, then light hours/days, then light years. */
export function formatDistance(ly: number) {
  const au = ly * AU_PER_LY;
  if (au < 400) return `${fmt(au)} AU`;
  const hours = ly * 365.25 * 24;
  if (hours < 48) return `${fmt(hours)} light hours`;
  if (ly < 0.08) return `${fmt(ly * 365.25)} light days`;
  if (ly < 1e6) return `${fmt(ly)} light year${ly >= 0.995 && ly < 1.005 ? "" : "s"}`;
  return `${fmt(ly / 1e6)} million light years`;
}
function fmt(v: number) {
  if (v >= 100) return Math.round(v).toLocaleString("en-US");
  if (v >= 10) return v.toFixed(0);
  if (v >= 1) return v.toFixed(1).replace(/\.0$/, "");
  return v.toPrecision(2);
}

/** A round length (1, 2, 5 × 10ⁿ in a sensible unit) that fits in maxLy, for the scale bar. */
export function niceScale(maxLy: number): { ly: number; label: string } {
  const units: [number, string, string][] = [
    [1 / AU_PER_LY, "AU", "AU"],
    [1 / (365.25 * 24), "light hour", "light hours"],
    [1 / 365.25, "light day", "light days"],
    [1, "light year", "light years"],
    [1e6, "million light years", "million light years"],
  ];
  // AU up to ~500 AU, then light hours, light days, light years, millions of light years
  const unit =
    maxLy < 500 / AU_PER_LY ? units[0] : maxLy < 2 / 365.25 ? units[1] : maxLy < 60 / 365.25 ? units[2] : maxLy < 2e6 ? units[3] : units[4];
  const v = maxLy / unit[0];
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p >= 5 ? 5 : v / p >= 2 ? 2 : 1;
  const n = m * p;
  return { ly: n * unit[0], label: `${n.toLocaleString("en-US")} ${n === 1 ? unit[1] : unit[2]}` };
}

// ── store ──────────────────────────────────────────────────────────────────────
export type CosmosMode = "solar" | "entering" | "cosmos" | "leaving";
interface CosmosState {
  mode: CosmosMode;
  /** label + scale readouts, refreshed a few times a second by the scene */
  logD: number;
  /** camera distance from the Sun, light years */
  camFromSun: number;
  /** request a fly to a stop (nonce bumps) */
  flyTo: Stop | null;
  flyNonce: number;
  gateOpen: boolean;
}
let state: CosmosState = { mode: "solar", logD: LOG_MIN, camFromSun: Math.pow(10, LOG_MIN), flyTo: null, flyNonce: 0, gateOpen: false };
const listeners = new Set<() => void>();
export const cosmosStore = {
  get: () => state,
  set(patch: Partial<CosmosState> | ((s: CosmosState) => Partial<CosmosState>)) {
    state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
export function useCosmos<T>(selector: (s: CosmosState) => T): T {
  return useSyncExternalStore(cosmosStore.subscribe, () => selector(state), () => selector(state));
}

/** Mutable hand-over data between the two canvases (read every frame, never rendered by React). */
export const handoff = {
  /** unit vector from the Solar System camera's target to the camera, scene frame */
  dir: new THREE.Vector3(0.3, 0.75, 0.6).normalize(),
  /** current Solar System camera distance and its maximum */
  solarDist: 0,
  solarMax: 400,
  /** set by the cosmic scene when zooming back in: where the solar camera should appear */
  returnDir: null as THREE.Vector3 | null,
};

export function enterCosmos(stop?: Stop) {
  const s = cosmosStore.get();
  if (s.mode === "cosmos" || s.mode === "entering") {
    if (stop) cosmosStore.set((c) => ({ flyTo: stop, flyNonce: c.flyNonce + 1 }));
    return;
  }
  cosmosStore.set((c) => ({ mode: "entering", flyTo: stop ?? null, flyNonce: c.flyNonce + 1 }));
}
export function leaveCosmos() {
  const s = cosmosStore.get();
  if (s.mode === "solar" || s.mode === "leaving") return;
  cosmosStore.set({ mode: "leaving" });
}
