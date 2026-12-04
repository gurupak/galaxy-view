"use client";

import { PLANETS } from "@/lib/solar-data";
import { MOONS } from "@/lib/moon-catalog";
import { SPEEDS, goToNow, viewStore } from "@/lib/store";
import { cosmosStore } from "@/lib/cosmos";
import type { SceneCommand } from "./types";

/** Plays one of Nova's scene commands on the explorer. Unknown targets are ignored (the backend validates too). */
export function applySceneCommand(c: SceneCommand) {
  if (cosmosStore.get().mode !== "solar") return; // zoomed out to the stars: commands are for the solar system
  if (c.type === "fly_to") {
    if (c.target === "sun") return viewStore.set({ focus: -1 });
    const planet = PLANETS.findIndex((p) => p.key === c.target);
    if (planet >= 0) return viewStore.set({ focus: planet });
    const moon = MOONS.find((m) => m.name.toLowerCase() === c.target);
    const parent = moon ? PLANETS.findIndex((p) => p.key === moon.parent) : -1;
    if (moon && parent >= 0) viewStore.set({ focus: parent, focusMoon: moon.name });
  } else if (c.type === "set_time") {
    if (c.speed === "now") return goToNow();
    if (c.speed === "pause") return viewStore.set({ paused: true });
    const speed = SPEEDS.find((s) => s.label.toLowerCase() === c.speed.toLowerCase());
    if (speed) viewStore.set({ timeScale: speed.value, paused: false });
  } else if (c.type === "reset_view") {
    viewStore.set((v) => ({ focus: null, resetNonce: v.resetNonce + 1 }));
  }
}

export function describeCommand(c: SceneCommand): string {
  if (c.type === "fly_to") return `Flying to ${c.target === "moon" ? "the Moon" : c.target[0].toUpperCase() + c.target.slice(1)}`;
  if (c.type === "set_time") return c.speed === "now" ? "Back to now" : c.speed === "pause" ? "Time paused" : `Time: ${c.speed}`;
  return "Back to the full view";
}
