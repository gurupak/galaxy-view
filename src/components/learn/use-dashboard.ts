"use client";

import { useEffect, useRef, useState } from "react";
import { fetchDashboard, onLearnEvent } from "@/lib/learn/client";
import type { Dashboard } from "@/lib/learn/types";

/**
 * The learner's dashboard data, kept live: XP and streak update the instant their events arrive,
 * then the whole record is re-read from the server (debounced) so every number is the confirmed one.
 */
export function useDashboard(initial: Dashboard) {
  const [data, setData] = useState(initial);
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => fetchDashboard().then(setData).catch(() => {}), 400);
    };
    const off = onLearnEvent((e) => {
      if (e.type === "ready") {
        setLive(true);
        refresh();
        return;
      }
      if (e.type === "xp.gained") setData((d) => ({ ...d, profile: { ...d.profile, xp_total: e.xp_total } }));
      if (e.type === "streak.updated") setData((d) => ({ ...d, profile: { ...d.profile, streak_current: e.current, streak_longest: e.longest } }));
      if (e.type === "profile.updated") setData((d) => ({ ...d, profile: { ...d.profile, title: e.title, rank: e.rank, home_body: e.home_body } }));
      refresh();
    });
    return () => {
      off();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return { data, setData, live };
}
