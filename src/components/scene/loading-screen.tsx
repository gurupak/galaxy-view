"use client";

import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { cn } from "@/lib/utils";

/**
 * Covers the canvas until the 3D engine and its textures are ready, then fades away.
 * `full` shows a progress HUD (explorer); `veil` is a plain fade-in (splash, where the headline is already up).
 */
export function LoadingScreen({ variant = "full" }: { variant?: "full" | "veil" }) {
  const { active, progress, total, loaded } = useProgress();
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(false);
  const ready = total > 0 && loaded >= total && !active;

  useEffect(() => {
    if (!ready) return;
    const t1 = setTimeout(() => setDone(true), 350); // give the first frames a moment to render
    const t2 = setTimeout(() => setGone(true), 1400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [ready]);

  if (gone) return null;
  const pct = total === 0 ? 0 : Math.round(progress);
  const label = total === 0 ? "Starting the 3D engine" : pct < 100 ? "Loading planets and stars" : "Igniting the Sun";

  return (
    <div
      aria-live="polite"
      aria-busy={!done}
      className={cn(
        "pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#030407] transition-opacity duration-1000",
        done && "opacity-0"
      )}
    >
      {variant === "full" && (
        <div className="flex flex-col items-center">
          <div className="relative size-24">
            <span className="absolute inset-0 animate-[spin_6s_linear_infinite] rounded-full border border-white/10 border-t-primary/80" />
            <span className="absolute inset-3 animate-[spin_3.5s_linear_infinite_reverse] rounded-full border border-white/10 border-b-primary/60" />
            <span className="absolute inset-[38%] rounded-full bg-primary shadow-[0_0_30px_8px] shadow-primary/50" />
          </div>
          <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.4em] text-white/50">{label}</p>
          <div className="mt-4 h-px w-56 overflow-hidden bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-amber-200 via-primary to-orange-400 transition-[width] duration-300"
              style={{ width: `${total === 0 ? 8 : Math.max(8, pct)}%` }}
            />
          </div>
          <p className="mt-3 font-mono text-xs tabular-nums text-white/35">{total === 0 ? "—" : `${pct}%`}</p>
        </div>
      )}
    </div>
  );
}
