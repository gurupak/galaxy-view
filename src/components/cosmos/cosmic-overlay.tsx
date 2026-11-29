"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { GateDialog } from "@/components/gate-dialog";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  AU_PER_LY,
  STOPS,
  cosmosStore,
  enterCosmos,
  formatDistance,
  leaveCosmos,
  niceScale,
  scaleName,
  smooth,
  useCosmos,
} from "@/lib/cosmos";
import { useView } from "@/lib/store";
import { cn } from "@/lib/utils";

const FOV = 50;

/** Title, scale bar, distance readouts and the stops, shown while zoomed out. */
export function CosmicOverlay({ member }: { member: boolean }) {
  const mode = useCosmos((s) => s.mode);
  const logD = useCosmos((s) => s.logD);
  const fromSun = useCosmos((s) => s.camFromSun);
  const gateOpen = useCosmos((s) => s.gateOpen);
  const uiHidden = useView((s) => s.uiHidden);
  const [h, setH] = useState(800);
  useEffect(() => {
    const r = () => setH(window.innerHeight);
    r();
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);

  const active = mode === "cosmos" || mode === "entering";
  const D = Math.pow(10, logD);
  // how many light years one CSS pixel spans at the target's distance
  const lyPerPx = (2 * Math.tan((FOV * Math.PI) / 360) * D) / h;
  const bar = niceScale(lyPerPx * 180);
  const barPx = bar.ly / lyPerPx;

  // where the view is centred, and how far the camera is from the Sun
  const towardGC = smooth(3.75, 4.7, logD);
  const towardLG = smooth(5.6, 6.35, logD);
  const centred = towardLG > 0.5 ? "the Local Group's centre" : towardGC > 0.5 ? "Sagittarius A*" : "the Sun";
  const lightTravel =
    fromSun * AU_PER_LY < 2000
      ? null
      : fromSun < 1
        ? `${(fromSun * 365.25).toFixed(0)} days`
        : fromSun >= 1e6
          ? `${(fromSun / 1e6).toFixed(1)} million years`
          : `${Math.round(fromSun).toLocaleString("en-US")} years`;

  return (
    <>
      <GateDialog open={gateOpen} onOpenChange={(o) => cosmosStore.set({ gateOpen: o })} feature="The Milky Way and other galaxies" />
      <div
        className={cn(
          "pointer-events-none fixed inset-0 z-10 transition-opacity duration-700",
          (!active || uiHidden) && "opacity-0",
          !active && "invisible"
        )}
      >
        <header className="absolute left-4 top-4 sm:left-8 sm:top-7">
          <Link href="/" className="pointer-events-auto text-[10px] font-medium uppercase tracking-[0.45em] text-white/45 hover:text-white">
            Galaxy View
          </Link>
          <h1 className="mt-1 text-xl font-light tracking-wide text-white/90 sm:text-2xl">{scaleName(logD)}</h1>
          <p className="mt-1 text-xs text-white/45">
            Camera {formatDistance(fromSun)} from the Sun{centred !== "the Sun" ? ` · centred on ${centred}` : ""}
          </p>
          {lightTravel && <p className="text-xs text-white/35">Light from the Sun takes {lightTravel} to get here</p>}
        </header>

        <div className="pointer-events-auto absolute right-4 top-4 sm:right-8 sm:top-6">
          <Button size="sm" variant="outline" className="rounded-full border-white/15" onClick={() => leaveCosmos()}>
            <ArrowLeft /> Solar System
          </Button>
        </div>

        {/* stops */}
        <nav className="pointer-events-auto absolute inset-x-0 bottom-5 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-1 rounded-full border border-white/10 bg-black/35 px-2 py-1.5 backdrop-blur-md">
          {STOPS.map((s, i) => {
            const locked = s.members && !member;
            const here = Math.abs(logD - s.logD) < 0.35;
            return (
              <button
                key={s.key}
                onClick={() => (locked ? cosmosStore.set({ gateOpen: true }) : s.key === "solar" ? leaveCosmos() : enterCosmos(s))}
                className={cn(
                  "group flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-white/60 transition-colors hover:bg-white/10 hover:text-white",
                  here && "bg-white/15 text-white"
                )}
              >
                <span className="font-mono text-[10px] text-white/35 group-hover:text-primary">{i + 1}</span>
                {s.label}
                {locked && <Lock className="size-3 text-white/40" />}
              </button>
            );
          })}
        </nav>

        {/* scale bar */}
        <div className="absolute bottom-20 left-4 sm:bottom-6 sm:left-8">
          <div className="h-2 border-x border-b border-white/60" style={{ width: barPx }} />
          <p className="mt-1 font-mono text-[11px] text-white/70">{bar.label}</p>
          <p className="mt-2 hidden text-[11px] text-white/35 sm:block">
            Scroll or <Kbd>+</Kbd> <Kbd>−</Kbd> to zoom · drag to turn · <Kbd>G</Kbd> back
          </p>
        </div>
      </div>
    </>
  );
}
