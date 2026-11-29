"use client";

import { useEffect, useState } from "react";
import { AU_LIGHT_SECONDS, distanceAU, helio, nowSinceJ2000, simDate } from "@/lib/ephemeris";
import { TRAVEL_MODES, formatDistance, formatDuration, travelSeconds } from "@/lib/travel";
import { sim, useView } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Re-render on an interval, reading the mutable simulation clock. */
function useSimTime(ms = 250) {
  const [t, setT] = useState(() => sim.time);
  useEffect(() => {
    const id = setInterval(() => setT(sim.time), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

const DATE_FMT = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const TIME_FMT = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Simulated date and time; shows LIVE when it matches the real clock. */
export function SimClockReadout({ onNow }: { onNow: () => void }) {
  const t = useSimTime(250);
  const { timeScale, paused } = useView((s) => s);
  const live = !paused && timeScale === 1 && sim.live && Math.abs(t - nowSinceJ2000()) < 5;
  const d = simDate(t);
  return (
    <div className="pointer-events-auto absolute bottom-[4.25rem] right-4 flex items-center gap-3 rounded-full border border-white/10 bg-black/35 py-1 pl-4 pr-1 backdrop-blur-md sm:bottom-[4.75rem] sm:right-8">
      <div className="text-right font-mono text-[11px] leading-tight tabular-nums">
        <div className="text-white/85" suppressHydrationWarning>{DATE_FMT.format(d)}</div>
        <div className="text-white/50" suppressHydrationWarning>{TIME_FMT.format(d)}</div>
      </div>
      {live ? (
        <span className="flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-emerald-300">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" /> Live
        </span>
      ) : (
        <Button size="sm" variant="ghost" className="h-7 rounded-full px-3 text-xs" onClick={onNow}>
          Now
        </Button>
      )}
    </div>
  );
}

/** Live light-travel time from Earth and travel times, for a planet key or "sun". */
export function LightTimeFacts({ bodyKey, className }: { bodyKey: string; className?: string }) {
  const t = useSimTime(500);
  if (bodyKey === "earth") {
    return <p className={cn("mt-3 text-xs text-white/50", className)}>You are here. Light from the Sun takes {formatDuration(helio("earth", t).r * AU_LIGHT_SECONDS)} to reach you.</p>;
  }
  const earth = helio("earth", t);
  const au = bodyKey === "sun" ? earth.r : distanceAU(helio(bodyKey, t), earth);
  return (
    <div className={cn("mt-3 space-y-1.5 border-t border-white/10 pt-3 text-xs", className)}>
      <p className="text-white/80">
        <span className="text-primary">{formatDistance(au)}</span> from Earth right now
      </p>
      <p className="text-white/55">
        Its light takes <span className="text-white/85">{formatDuration(au * AU_LIGHT_SECONDS)}</span> to reach us
      </p>
      <ul className="space-y-0.5 text-white/45">
        {TRAVEL_MODES.slice(1).map((m) => (
          <li key={m.key}>
            {m.label}: <span className="text-white/70">{formatDuration(travelSeconds(au, m.kmPerS))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
