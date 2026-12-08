"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Pause, Play, Keyboard, RotateCcw, Rewind, FastForward, Orbit, Lock, Sparkles, Galaxy, FileText, Rocket, Hourglass } from "lucide-react";
import { GateDialog } from "@/components/gate-dialog";
import { NovaPanel } from "@/components/nova/nova-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { PLANETS } from "@/lib/solar-data";
import { MOONS, type MoonInfo } from "@/lib/moon-catalog";
import { LIGHT_SPEED_KM_S } from "@/lib/ephemeris";
import { formatDuration } from "@/lib/travel";
import { goToNow, speedLabel, stepSpeed, useView, viewStore } from "@/lib/store";
import { SimClockReadout, LightTimeFacts } from "@/components/time-readouts";
import { cn } from "@/lib/utils";
import { enterFlight } from "@/lib/flight/store";
import { STOPS, enterCosmos, useCosmos } from "@/lib/cosmos";

const SHORTCUTS: { group: string; items: [string[], string][] }[] = [
  {
    group: "Move",
    items: [
      [["W", "S"], "Fly forward / back"],
      [["A", "D"], "Slide left / right"],
      [["Q", "E"], "Lower / raise"],
      [["←", "→", "↑", "↓"], "Orbit around the view"],
      [["+", "−"], "Zoom in / out"],
    ],
  },
  {
    group: "Explore",
    items: [
      [["1", "–", "8"], "Fly to Mercury … Neptune"],
      [["0"], "Fly to the Sun"],
      [["Click"], "Fly to a planet or moon and follow it"],
      [["Esc"], "Stop following"],
      [["R"], "Back to the opening view"],
      [["T"], "View from above"],
      [["L"], "Sky labels: stars, galaxies, black hole"],
      [["G"], "Zoom out to the stars / back"],
    ],
  },
  {
    group: "Time & view",
    items: [
      [["Space"], "Pause / play"],
      [["[", "]"], "Slower / faster time"],
      [["\\"], "Real-time speed"],
      [["N"], "Jump to now"],
      [["C"], "Cinematic drift on / off"],
      [["H"], "Hide / show interface"],
      [["F"], "Fullscreen"],
      [["Shift", "F"], "Fly the spaceship"],
      [["?"], "This help"],
    ],
  },
];

function HelpDialog() {
  const open = useView((s) => s.helpOpen);
  return (
    <Dialog open={open} onOpenChange={(o) => viewStore.set({ helpOpen: o })}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyboard &amp; mouse</DialogTitle>
          <DialogDescription>
            Drag to orbit, right-drag to pan, scroll to zoom. Click a planet to follow it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 sm:grid-cols-3">
          {SHORTCUTS.map((g) => (
            <div key={g.group} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-primary/90">{g.group}</h3>
              <ul className="space-y-1.5">
                {g.items.map(([keys, label]) => (
                  <li key={label} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="flex shrink-0 gap-1">
                      {keys.map((k) => (k === "–" ? <span key={k} className="text-muted-foreground">–</span> : <Kbd key={k}>{k}</Kbd>))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/40">
          Planet, Moon, Sun and sky imagery:{" "}
          <a className="underline underline-offset-2 hover:text-white/70" href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a> (CC BY 4.0).
          Planet positions: NASA/JPL approximate orbital elements. Asteroids and Kuiper belt objects: NASA/JPL Small-Body Database. Stars: <a className="underline underline-offset-2 hover:text-white/70" href="https://codeberg.org/astronexus/hyg" target="_blank" rel="noreferrer">HYG database</a> v4.0 (CC BY-SA 4.0), 15,600 stars to magnitude 7 at their real positions.
          In the Solar System view distances are compressed so everything fits; directions, motion and timing are real.
          Scroll out past Neptune (or press G) for the true-scale zoom: 3D stars from HYG within 1,500 light years, the Milky Way laid out on the
          spiral arms measured by Reid et al. 2019, and the Local Group at real distances and orientations. While zoomed out, 1–6 jump between
          scales. The galaxy particles are a model: nobody has photographed the Milky Way from outside.
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function Overlay({ member = false }: { member?: boolean }) {
  const [gate, setGate] = useState<string | null>(null);
  const params = useSearchParams();
  const [novaOpen, setNovaOpen] = useState(() => member && params.get("nova") === "1"); // ?nova=1 from /learn
  const locked = (feature: string, action?: () => void) => () => (member ? action?.() : setGate(feature));
  const { paused, timeScale, focus, focusMoon, uiHidden } = useView((s) => s);
  const zoomedOut = useCosmos((s) => s.mode !== "solar");
  const moon = focusMoon ? MOONS.find((m) => m.name === focusMoon) ?? null : null;
  const focused = focus !== null && focus >= 0 ? PLANETS[focus] : null;
  const step = (d: number) => {
    viewStore.set({ timeScale: stepSpeed(timeScale, d as 1 | -1) });
  };

  return (
    <>
      <HelpDialog />
      {novaOpen && <NovaPanel onClose={() => setNovaOpen(false)} />}
      <GateDialog open={gate !== null} onOpenChange={(o) => !o && setGate(null)} feature={gate ?? ""} />
      <div className={cn("pointer-events-none fixed inset-0 z-10 transition-opacity duration-500", uiHidden && "opacity-0")}>
        {/* Solar System only: title, following cards, planet chips, top buttons */}
        <div className={cn("transition-opacity duration-700", zoomedOut && "invisible opacity-0")}>
        <header className="pointer-events-auto absolute left-4 top-4 sm:left-8 sm:top-7">
          <Link href="/" className="text-[10px] font-medium uppercase tracking-[0.45em] text-white/45 hover:text-white">Galaxy View</Link>
          <h1 className="mt-1 text-xl font-light tracking-wide text-white/90 sm:text-2xl">The Solar System</h1>
        </header>

        {moon && <MoonCard moon={moon} member={member} onLocked={locked("The full fact sheet")} />}

        {!moon && (focused || focus === -1) && (
          <div className="animate-in fade-in slide-in-from-left-2 absolute bottom-24 left-4 max-w-xs rounded-lg border border-white/10 bg-black/40 p-4 backdrop-blur-md sm:left-8">
            <p className="text-[10px] uppercase tracking-[0.3em] text-primary/80">Following</p>
            <p className="mt-1 text-lg font-medium text-white">{focused ? focused.name : "The Sun"}</p>
            <p className="mt-1 text-sm text-white/65">
              {focused ? focused.fact : "A G-type star holding 99.8% of the Solar System's mass."}
            </p>
            <LightTimeFacts bodyKey={focused ? focused.key : "sun"} />
            <Button
              size="sm"
              variant="outline"
              className="pointer-events-auto mt-3 h-7 rounded-full border-white/15 text-xs"
              onClick={locked("The full fact sheet")}
              disabled={member}
            >
              {member ? <FileText /> : <Lock />} Full fact sheet
            </Button>
            <p className="mt-2 text-xs text-white/40">
              Press <Kbd>Esc</Kbd> to stop following
            </p>
          </div>
        )}

        <nav className="pointer-events-auto absolute inset-x-0 bottom-5 mx-auto hidden w-fit items-center gap-1 rounded-full border border-white/10 bg-black/35 px-2 py-1.5 backdrop-blur-md md:flex">
          <BodyChip label="Sun" k="0" active={focus === -1} onClick={() => viewStore.set({ focus: -1 })} />
          {PLANETS.map((p, i) => (
            <BodyChip key={p.key} label={p.name} k={String(i + 1)} active={focus === i} onClick={() => viewStore.set({ focus: i })} />
          ))}
        </nav>
        </div>

        <SimClockReadout onNow={goToNow} />
        <div className="pointer-events-auto absolute bottom-4 right-4 flex items-center gap-1 rounded-full border border-white/10 bg-black/35 p-1 backdrop-blur-md sm:bottom-5 sm:right-8">
          <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => step(-1)} aria-label="Slower">
            <Rewind />
          </Button>
          <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => viewStore.set({ paused: !paused })} aria-label={paused ? "Play" : "Pause"}>
            {paused ? <Play /> : <Pause />}
          </Button>
          <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => step(1)} aria-label="Faster">
            <FastForward />
          </Button>
          <span className="w-20 text-center font-mono text-[11px] tabular-nums text-white/70">{speedLabel(timeScale)}</span>
          <Button size="icon" variant="ghost" className={cn("size-8 rounded-full", zoomedOut && "hidden")} onClick={() => viewStore.set((v) => ({ focus: null, resetNonce: v.resetNonce + 1 }))} aria-label="Reset view">
            <RotateCcw />
          </Button>
          <Button size="icon" variant="ghost" className={cn("size-8 rounded-full", zoomedOut && "hidden")} onClick={() => viewStore.set((v) => ({ focus: null, topNonce: v.topNonce + 1 }))} aria-label="View from above">
            <Orbit />
          </Button>
          <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => viewStore.set({ helpOpen: true })} aria-label="Keyboard shortcuts">
            <Keyboard />
          </Button>
        </div>

        <div className={cn("pointer-events-auto absolute right-4 top-4 flex items-center gap-2 transition-opacity duration-700 sm:right-8 sm:top-6", zoomedOut && "invisible opacity-0")}>
          <span className="mr-2 hidden text-xs text-white/40 lg:inline">
            Press <Kbd>?</Kbd> for shortcuts
          </span>
          <Button size="sm" variant="outline" className="rounded-full border-cyan-300/40 text-cyan-100" onClick={enterFlight} title="Fly the Vanta-class scout (Shift+F)">
            <Rocket /> Fly
          </Button>
          <Button asChild size="sm" variant="outline" className="rounded-full border-amber-300/40 text-amber-100" title="Fly to Proxima Centauri near light speed and watch your clock fall behind Earth's">
            <Link href="/journey">
              <Hourglass /> Light journey
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="rounded-full border-white/15"
            onClick={() => enterCosmos(member ? STOPS[4] : STOPS[3])}
            title={member ? "Zoom out to the Milky Way (G: nearest stars)" : "Zoom out to the stars around us (G)"}
          >
            <Galaxy /> {member ? "Milky Way" : "Zoom out"}
          </Button>
          <Button size="sm" className="rounded-full" onClick={locked("Nova, the AI teacher", () => setNovaOpen((o) => !o))}>
            <Sparkles /> Ask Nova
          </Button>
          {!member && (
            <Button asChild size="sm" variant="ghost" className="hidden rounded-full text-white/70 sm:inline-flex">
              <Link href="/sign-in?next=/explore">Sign in</Link>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

function BodyChip({ label, k, active, onClick }: { label: string; k: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "group flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-white/60 transition-colors hover:bg-white/10 hover:text-white",
        active && "bg-white/15 text-white"
      )}
    >
      <span className="font-mono text-[10px] text-white/35 group-hover:text-primary">{k}</span>
      {label}
    </button>
  );
}

const PARENT_NAME: Record<string, string> = { pluto: "Pluto", ...Object.fromEntries(PLANETS.map((p) => [p.key, p.name])) };

function MoonCard({ moon, member, onLocked }: { moon: MoonInfo; member: boolean; onLocked: () => void }) {
  const km = (n: number) => `${Math.round(n).toLocaleString("en-US")} km`;
  const days = Math.abs(moon.periodDays);
  const period = days < 2 ? `${(days * 24).toFixed(1)} hours` : `${days.toFixed(1)} days`;
  const stats: [string, string][] = [
    ["Diameter", km(moon.radiusKm * 2)],
    [`Distance from ${PARENT_NAME[moon.parent]}`, km(moon.aKm)],
    ["One orbit", moon.periodDays < 0 ? `${period} (backwards)` : period],
    ["Light to reach " + PARENT_NAME[moon.parent], formatDuration(moon.aKm / LIGHT_SPEED_KM_S)],
    ["Discovered", moon.discovered],
  ];
  return (
    <div className="animate-in fade-in slide-in-from-left-2 absolute bottom-24 left-4 max-w-xs rounded-lg border border-white/10 bg-black/40 p-4 backdrop-blur-md sm:left-8">
      <p className="text-[10px] uppercase tracking-[0.3em] text-primary/80">Following · Moon of {PARENT_NAME[moon.parent]}</p>
      <p className="mt-1 text-lg font-medium text-white">{moon.name}</p>
      <p className="mt-1 text-sm text-white/65">{moon.fact}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-white/10 pt-3 text-xs">
        {stats.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-white/45">{k}</dt>
            <dd className="text-white/80">{v}</dd>
          </div>
        ))}
      </dl>
      {moon.parent !== "pluto" && moon.parent !== "earth" && <LightTimeFacts bodyKey={moon.parent} />}
      <Button size="sm" variant="outline" className="pointer-events-auto mt-3 h-7 rounded-full border-white/15 text-xs" onClick={onLocked} disabled={member}>
        {member ? <FileText /> : <Lock />} Full fact sheet
      </Button>
      <p className="mt-2 text-xs text-white/40">
        Press <Kbd>Esc</Kbd> to stop following
      </p>
    </div>
  );
}
