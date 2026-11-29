"use client";

import { useSyncExternalStore } from "react";
import type { Object3D } from "three";

export interface ViewState {
  paused: boolean;
  timeScale: number;
  focus: number | null; // -1 Sun, 0..7 planets, null free camera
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
    const next = typeof patch === "function" ? patch(state) : patch;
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
  time: 0,
  /** 0 = low grazing view (reference 1), 1 = high top-down view (reference 2). */
  topBlend: 0,
  bodies: new Map<number, Object3D>(),
};

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25];
