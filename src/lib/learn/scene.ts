"use client";

import { PLANETS } from "@/lib/solar-data";
import { cosmosStore } from "@/lib/cosmos";
import { viewStore } from "@/lib/store";
import { applySceneCommand } from "@/lib/nova/scene";
import type { LessonCommand } from "./types";

/** Plays a lesson's scene command in the explorer. Same commands as Nova's, plus Pluto's moon Charon. */
export function applyLessonCommand(c: LessonCommand) {
  if (cosmosStore.get().mode !== "solar") return;
  if (c.type === "fly_to" && c.target === "charon") return viewStore.set({ focus: null, focusMoon: "Charon" });
  applySceneCommand(c);
}

export function playCommands(commands: LessonCommand[]) {
  commands.forEach((c, i) => setTimeout(() => applyLessonCommand(c), i * 250));
}

/** The scene object the camera is following right now: "sun", a planet key, or a moon name in lower case. */
export function currentTarget(): string | null {
  const v = viewStore.get();
  if (v.focusMoon) return v.focusMoon.toLowerCase();
  if (v.focus === -1) return "sun";
  if (v.focus !== null && v.focus >= 0) return PLANETS[v.focus]?.key ?? null;
  return null;
}

export function goalMet(goal: { type: "focus"; target: string } | null): boolean {
  return !!goal && currentTarget() === goal.target;
}

/** Remembers, for this browser tab, that a lesson's explorer task was done (read back by the lesson page). */
export const taskKey = (slug: string) => `gv.task.${slug}`;
export function markTaskDone(slug: string) {
  try {
    sessionStorage.setItem(taskKey(slug), "1");
  } catch {}
}
export function taskDone(slug: string) {
  try {
    return sessionStorage.getItem(taskKey(slug)) === "1";
  } catch {
    return false;
  }
}
