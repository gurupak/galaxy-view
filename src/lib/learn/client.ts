"use client";

import type { Answer, Dashboard, LearnEvent, Progress, QuizResult } from "./types";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/learn/${path}`, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  if (!res.ok) {
    const detail = await res.json().then((j) => j.detail, () => null);
    throw new Error(typeof detail === "string" ? detail : "Something went wrong. Please try again.");
  }
  return res.json();
}

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

export const reportStep = (slug: string, step: number, steps: number) =>
  call<Progress>(`lessons/${slug}/progress`, { method: "POST", body: JSON.stringify({ step, steps, tz: tz() }) });

export const submitQuiz = (slug: string, answers: Record<string, Answer>) =>
  call<QuizResult>(`lessons/${slug}/quiz`, { method: "POST", body: JSON.stringify({ answers, tz: tz() }) });

export const fetchDashboard = () => call<Dashboard>("me");

export const updateProfile = (patch: Partial<{ title: string; home_body: string; timezone: string; settings: Record<string, unknown> }>) =>
  call<{ title: string; rank: string; home_body: string; settings: Dashboard["profile"]["settings"] }>("me", { method: "PATCH", body: JSON.stringify(patch) });

export const reportDiscovery = (body: string) => call<{ body: string; new: boolean }>("discoveries", { method: "POST", body: JSON.stringify({ body }) });

// ---------- live stream: one EventSource per tab, shared by every component that listens ----------

type Listener = (e: LearnEvent) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;
const EVENTS = ["ready", "xp.gained", "badge.earned", "level.up", "streak.updated", "progress.updated", "quiz.graded", "discovery", "profile.updated"];

function open() {
  if (source || typeof EventSource === "undefined") return;
  source = new EventSource("/api/learn/me/stream");
  for (const name of EVENTS) {
    source.addEventListener(name, (msg) => {
      let data = {};
      try {
        data = JSON.parse((msg as MessageEvent).data);
      } catch {}
      const event = { type: name, ...data } as LearnEvent;
      listeners.forEach((l) => l(event));
    });
  }
  // EventSource reconnects by itself (and the proxy mints a fresh token each time). Each reconnect
  // sends "ready" again, which tells pages to reload their numbers in case they missed something.
}

/** Subscribe to live progress events. Members only: guests have no stream. Returns an unsubscribe. */
export function onLearnEvent(l: Listener): () => void {
  listeners.add(l);
  open();
  return () => {
    listeners.delete(l);
    if (listeners.size === 0 && source) {
      source.close();
      source = null;
    }
  };
}
