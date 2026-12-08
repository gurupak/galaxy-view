"use client";

import { Lock, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { DESTINATIONS } from "@/lib/journey/destinations";
import { formatBeta, formatLy, formatYears, nfmt } from "@/lib/journey/format";
import { journeyStore, launch, useJourney } from "@/lib/journey/store";
import { cn } from "@/lib/utils";

const CRUISE_PRESETS = [0.5, 0.9, 0.99, 0.999, 0.9999];
const CAP_PRESETS = [1, 0.9, 0.99, 0.999];

// cruise speed slider works in log(1 − β): 0.1c … 0.9999999c
const toSlider = (beta: number) => -Math.log10(1 - beta);
const fromSlider = (v: number) => Math.min(0.9999999, Math.max(0.1, 1 - 10 ** -v));
// acceleration slider works in log g: 0.1 g … 10 g
const gToSlider = (g: number) => Math.log10(g);

export function JourneySetup() {
  const s = useJourney((x) => x);
  const { member, trip } = s;
  const gate = (feature: string) => journeyStore.set({ gate: feature });
  const started = s.launchNonce > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center bg-black/35 p-3">
      <div className="animate-in fade-in zoom-in-95 pointer-events-auto max-h-[94dvh] w-[min(96vw,44rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#05070d]/90 p-5 text-white shadow-2xl backdrop-blur-xl">
        <p className="font-mono text-[10px] uppercase tracking-[0.45em] text-cyan-200/70">Near light speed journey</p>
        <h2 className="mt-1 text-2xl font-light">Plan a trip to the stars</h2>
        <p className="mt-1 text-sm text-white/55">
          Fly close to light speed and watch two clocks: yours on the ship, and Earth&apos;s at home. Real special relativity, no shortcuts: the only
          fiction is a rocket good enough to do it.
        </p>

        {/* destination */}
        <Label className="mt-5 block text-xs uppercase tracking-widest text-white/50">Destination</Label>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {DESTINATIONS.map((d) => {
            const locked = !member && !d.guest;
            return (
              <button
                key={d.key}
                onClick={() => (locked ? gate(`Flying to ${d.name}`) : journeyStore.set({ dest: d.key }))}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-left transition",
                  s.dest === d.key ? "border-amber-300/60 bg-amber-300/10" : "border-white/10 hover:border-white/25 hover:bg-white/5",
                  locked && "opacity-60"
                )}
              >
                <span className="flex items-center gap-1 text-sm text-white">
                  {locked && <Lock className="size-3 text-white/50" />}
                  {d.name}
                </span>
                <span className="block font-mono text-[10px] text-white/45">{formatLy(d.ly)}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-white/45">{s.destination.blurb}</p>

        {/* how to fly */}
        <Label className="mt-5 block text-xs uppercase tracking-widest text-white/50">How to fly</Label>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          <ModeButton active={s.mode === "rocket"} onClick={() => journeyStore.set({ mode: "rocket", maxBeta: 1 })} title="Realistic rocket" text="Accelerate at a steady push (1 g feels like Earth's gravity), flip half way, brake the rest of the way." />
          <ModeButton
            active={s.mode === "cruise"}
            locked={!member}
            onClick={() => (member ? journeyStore.set({ mode: "cruise", maxBeta: s.mode === "cruise" ? s.maxBeta : 0.99 }) : gate("Cruise mode and custom speeds"))}
            title="Cruise at a set speed"
            text="The textbook version: a constant speed the whole way, with instant starts and stops no one could survive."
          />
        </div>

        {s.mode === "rocket" ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/60">Acceleration</span>
                <span className="font-mono text-cyan-100">
                  {nfmt(s.accelG, s.accelG < 1 ? 2 : 1)} g {s.accelG === 1 && <span className="text-white/40">(Earth gravity)</span>}
                </span>
              </div>
              {member ? (
                <Slider className="mt-2" min={-1} max={1} step={0.01} value={[gToSlider(s.accelG)]} onValueChange={([v]) => journeyStore.set({ accelG: snapG(10 ** v) })} />
              ) : (
                <LockedRow text="Change the acceleration (0.1 g to 10 g)" onClick={() => gate("Custom acceleration")} />
              )}
            </div>
            <div>
              <span className="text-xs text-white/60">Top speed</span>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {CAP_PRESETS.map((b) => (
                  <Chip key={b} active={s.maxBeta === b} locked={!member && b !== 1} onClick={() => (member || b === 1 ? journeyStore.set({ maxBeta: b }) : gate("Custom speeds"))}>
                    {b === 1 ? "No limit" : `${b}c`}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/60">Cruise speed</span>
              <span className="font-mono text-cyan-100">{formatBeta(s.maxBeta, 1 - s.maxBeta)}</span>
            </div>
            <Slider className="mt-2" min={1} max={7} step={0.01} value={[toSlider(s.maxBeta)]} onValueChange={([v]) => journeyStore.set({ maxBeta: snapBeta(fromSlider(v)) })} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {CRUISE_PRESETS.map((b) => (
                <Chip key={b} active={s.maxBeta === b} onClick={() => journeyStore.set({ maxBeta: b })}>
                  {b}c
                </Chip>
              ))}
            </div>
          </div>
        )}

        {/* twin paradox + age */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                Round trip <span className="text-white/45">(the twin paradox)</span>
              </span>
              <Switch checked={s.roundTrip} onCheckedChange={(c) => journeyStore.set({ roundTrip: c })} />
            </label>
            {s.roundTrip && (
              <div className="mt-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/60">Stay at {s.destination.name}</span>
                  <span className="font-mono text-cyan-100">{s.stayYears === 0 ? "turn straight round" : formatYears(s.stayYears, 1)}</span>
                </div>
                <Slider className="mt-2" min={0} max={10} step={0.5} value={[s.stayYears]} onValueChange={([v]) => journeyStore.set({ stayYears: v })} />
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="journey-age" className="text-sm">
              Your age at launch <span className="text-white/45">(your twin stays home)</span>
            </Label>
            <Input id="journey-age" type="number" min={1} max={120} value={s.age} className="mt-1.5 h-8 w-24" onChange={(e) => journeyStore.set({ age: Math.min(120, Math.max(1, Number(e.target.value) || 30)) })} />
          </div>
        </div>

        {/* prediction */}
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-center sm:grid-cols-4">
          <Stat label="You age" value={formatYears(trip.tauTotal)} tone="text-cyan-100" />
          <Stat label="Earth ages" value={formatYears(trip.tTotal)} tone="text-sky-100" />
          <Stat label="Top speed" value={formatBeta(trip.peakBeta, 2 / (Math.exp(2 * trip.peakPhi) + 1))} tone="text-white" />
          <Stat label="Peak γ" value={trip.peakGamma < 1000 ? trip.peakGamma.toFixed(2) : nfmt(trip.peakGamma)} tone="text-white" />
        </div>
        {trip.tTotal - trip.tauTotal > 0.01 && (
          <p className="mt-2 text-center text-sm text-amber-200">
            {s.roundTrip ? `You come home ${formatYears(trip.tTotal - trip.tauTotal)} younger than your twin.` : `Earth will be ${formatYears(trip.tTotal - trip.tauTotal)} further ahead than you when you arrive.`}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button className="rounded-full px-6" onClick={launch}>
            <Rocket /> {started ? "Launch again" : "Launch"}
          </Button>
          {started && (
            <Button variant="outline" className="rounded-full border-white/15" onClick={() => journeyStore.set({ setup: false })}>
              Back to the trip
            </Button>
          )}
          {!member && <span className="text-xs text-white/45">Guests fly to Proxima Centauri. A free account unlocks every destination, cruise mode, custom speeds and the spacetime diagram.</span>}
        </div>
        <p className="mt-4 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/35">
          Physics: exact special relativity in the frame of the Sun and destination (stars&apos; own motions of a few tens of km/s are ignored, as are gravity
          and, for Andromeda, its 110 km/s approach). Constant proper acceleration gives rapidity φ = a·τ/c, speed v = c·tanh φ, home time t = (c/a)·sinh φ.
          Distances: HYG catalogue, Gaia DR3 for Proxima, GRAVITY for the Galactic Centre.
        </p>
      </div>
    </div>
  );
}

const snapG = (g: number) => {
  for (const n of [0.1, 0.25, 0.5, 1, 2, 3, 5, 10]) if (Math.abs(g / n - 1) < 0.04) return n;
  return Math.round(g * 100) / 100;
};
const snapBeta = (b: number) => {
  for (const n of CRUISE_PRESETS) if (Math.abs(toSlider(b) - toSlider(n)) < 0.04) return n;
  return b;
};

function ModeButton({ active, locked, onClick, title, text }: { active: boolean; locked?: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button onClick={onClick} className={cn("rounded-lg border p-2.5 text-left transition", active ? "border-cyan-300/60 bg-cyan-300/10" : "border-white/10 hover:border-white/25", locked && "opacity-60")}>
      <span className="flex items-center gap-1 text-sm font-medium">
        {locked && <Lock className="size-3 text-white/50" />}
        {title}
      </span>
      <span className="mt-0.5 block text-xs text-white/50">{text}</span>
    </button>
  );
}

function Chip({ active, locked, onClick, children }: { active: boolean; locked?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px]", active ? "border-cyan-300/60 bg-cyan-300/15 text-white" : "border-white/10 text-white/60 hover:text-white", locked && "opacity-60")}>
      {locked && <Lock className="size-2.5" />}
      {children}
    </button>
  );
}

function LockedRow({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="mt-2 flex w-full items-center gap-1.5 rounded-md border border-dashed border-white/15 px-2 py-1 text-xs text-white/50 hover:text-white">
      <Lock className="size-3" /> {text}
    </button>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-white/45">{label}</p>
      <p className={cn("mt-0.5 font-mono text-sm", tone)}>{value}</p>
    </div>
  );
}
