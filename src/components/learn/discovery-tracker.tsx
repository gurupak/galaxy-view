"use client";

import { useEffect } from "react";
import { viewStore } from "@/lib/store";
import { reportDiscovery } from "@/lib/learn/client";
import { currentTarget } from "@/lib/learn/scene";

const sent = new Set<string>(); // per page load; the server ignores repeats anyway

/**
 * Records the planets, moons and dwarf planets a member visits in the explorer (for XP, Grand Tour and
 * Moon Collector). A visit counts once the camera has followed the object for a moment.
 */
export function DiscoveryTracker() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last: string | null = null;
    const unsub = viewStore.subscribe(() => {
      const t = currentTarget();
      if (t === last) return;
      last = t;
      if (timer) clearTimeout(timer);
      if (!t || t === "sun" || sent.has(t)) return;
      timer = setTimeout(() => {
        if (currentTarget() !== t) return;
        sent.add(t);
        reportDiscovery(t).catch(() => sent.delete(t));
      }, 1200);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);
  return null;
}
