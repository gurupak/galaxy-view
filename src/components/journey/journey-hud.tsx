"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { ArrowLeft, Eye, Lock, Pause, Play, RotateCcw, Settings2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Switch } from "@/components/ui/switch";
import { GateDialog } from "@/components/gate-dialog";
import { SpacetimeDiagram } from "./spacetime-diagram";
import { JourneySetup } from "./journey-setup";
import { RATES, frame, journeyStore, launch, playback, shipYearsPerSecond, useJourney } from "@/lib/journey/store";
import { formatBeta, formatClock, formatGamma, formatHomeDate, formatLy, formatYears, nfmt } from "@/lib/journey/format";
import type { Phase, Trip } from "@/lib/journey/relativity";
import { cn } from "@/lib/utils";

// DOM nodes the animation loop writes straight into (outside React, like the flight HUD)
const el: Record<string, HTMLElement | null> = {};
const set = (k: string) => (n: HTMLElement | null) => void (el[k] = n);
const txt = (k: string, v: string) => {
  const n = el[k];
  if (n && n.textContent !== v) n.textContent = v;
};

const PHASE_LABEL: Record<Phase, string> = { accel: "Accelerating", coast: "Coasting", decel: "Braking", stay: "Exploring" };
const PHASE_COLOR: Record<Phase, string> = { accel: "bg-cyan-400/70", coast: "bg-violet-400/60", decel: "bg-amber-400/70", stay: "bg-lime-400/60" };

const v3 = new THREE.Vector3();

export function JourneyHud() {
  const member = useJourney((s) => s.member);
  const setup = useJourney((s) => s.setup);
  const playing = useJourney((s) => s.playing);
  const rate = useJourney((s) => s.rate);
  const realView = useJourney((s) => s.realView);
  const diagram = useJourney((s) => s.diagram);
  const gate = useJourney((s) => s.gate);
  const trip = useJourney((s) => s.trip);
  const dest = useJourney((s) => s.destination);
  const age = useJourney((s) => s.age);
  const launchMs = useJourney((s) => s.launchedAt);
  const [hidden, setHidden] = useState(false);
  const [done, setDone] = useState<"none" | "arrived" | "home">("none");

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const s = journeyStore.get();
      const key = e.key.toLowerCase();
      if (key === " " && !s.setup) {
        e.preventDefault();
        if (playback.tau >= s.trip.tauTotal) launch();
        else journeyStore.set({ playing: !s.playing });
      } else if (key === "r" && !s.setup) launch();
      else if (key === "[" || key === "]") {
        const i = RATES.indexOf(s.rate);
        journeyStore.set({ rate: RATES[Math.min(RATES.length - 1, Math.max(0, i + (key === "]" ? 1 : -1)))] });
      } else if (key === "v") journeyStore.set({ realView: !s.realView });
      else if (key === "p") journeyStore.set({ setup: !s.setup, playing: false });
      else if (key === "d") journeyStore.set(s.member ? { diagram: !s.diagram } : { gate: "The spacetime diagram" });
      else if (key === "h") setHidden((h) => !h);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // per-frame readouts
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let stage: "none" | "arrived" | "home" | null = null; // null: push the first value even if React already holds one
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const st = frame.state;
      const s = journeyStore.get();
      const T = s.trip;
      // labels on the destination and the Sun
      placeLabel("destLabel", frame.destDir);
      placeLabel("sunLabel", frame.sunDir);
      // scrub bar follows playback
      const bar = el.scrub as HTMLInputElement | null;
      if (bar && document.activeElement !== bar) bar.value = String(playback.tau / T.tauTotal);
      const head = el.head;
      if (head) head.style.left = `${(100 * playback.tau) / T.tauTotal}%`;

      // arrival cards
      const nextStage =
        playback.tau >= T.tauTotal - 1e-9 ? (T.plan.roundTrip ? "home" : "arrived") : T.plan.roundTrip && !s.playing && Math.abs(playback.tau - T.arriveTau) < 1e-9 ? "arrived" : "none";
      if (nextStage !== stage) {
        stage = nextStage;
        setDone(nextStage);
      }

      if (now - last < 50) return; // text 20 times a second is plenty
      last = now;
      const ms = launchMs;
      const you = formatClock(st.tau);
      const home = formatClock(st.t);
      txt("youClock", you.main);
      txt("youSub", you.sub);
      txt("youAge", nfmt(s.age + st.tau, 2));
      txt("homeClock", home.main);
      txt("homeSub", home.sub);
      txt("homeDate", formatHomeDate(ms, st.t));
      txt("twinAge", nfmt(s.age + st.t, st.t > 1000 ? 0 : 2));
      const gap = st.t - st.tau;
      txt("gap", gap < 1 / 365.25 / 24 ? "Your clocks still agree" : `Home is ${formatYears(gap)} ahead of you`);
      // what the crew sees of Earth: light that left it x years ago, ticking at the Doppler rate
      txt("seenDate", st.homeSeen <= 0 ? formatHomeDate(ms, 0) : formatHomeDate(ms, st.homeSeen));
      txt("seenRate", st.gamma < 1.0005 ? "at normal speed" : `ticking ${st.homeRate < 1 ? "slow" : "fast"}, ${st.homeRate < 0.01 || st.homeRate > 100 ? st.homeRate.toExponential(1) : st.homeRate.toFixed(2)}×`);
      txt("seenDelay", st.x < 1e-6 ? "" : `light ${formatYears(st.x)} old`);

      txt("phase", st.tau >= T.tauTotal ? "Home" : st.phase === "stay" ? `Exploring ${s.destination.name}` : `${PHASE_LABEL[st.phase]}${T.plan.mode === "rocket" && st.phase !== "coast" ? ` at ${nfmt(st.feltG, st.feltG < 10 ? 1 : 0)} g` : ""} · ${st.leg === 0 ? "outbound" : "homebound"}`);
      txt("speed", formatBeta(Math.abs(st.beta), st.oneMinusBeta));
      txt("gamma", formatGamma(st.gamma));
      txt("perDay", st.gamma < 1.0005 ? "same as home" : `${st.gamma < 100 ? st.gamma.toFixed(2) : nfmt(st.gamma)} days at home`);
      txt("felt", T.plan.mode === "cruise" ? "0 g (coasting)" : st.phase === "coast" || st.phase === "stay" ? "0 g (weightless)" : `${nfmt(st.feltG, 2)} g`);
      txt("leftHome", formatLy(st.leftHome));
      txt("leftShip", formatLy(st.leftShip));
      const goal = st.leg === 0 ? s.destination.name : "home";
      txt("goal", goal);
      txt("rateLabel", `1 s = ${formatYears(shipYearsPerSecond(s), 1)} of your time`);
      txt("capped", frame.viewCapped ? "view capped at 0.99999c (GPU precision)" : "");
      txt("skyNote", frame.skyFade < 0.5 ? "Earth's sky no longer fits out here; only home and your destination are drawn" : "");
      const dm = frame.destMag;
      txt("destMag", dm < 90 ? `mag ${dm.toFixed(1)}` : "");
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [launchMs]);

  const lockedThen = (feature: string, fn: () => void) => () => (member ? fn() : journeyStore.set({ gate: feature }));

  return (
    <>
      <div className={cn("pointer-events-none fixed inset-0 z-10 select-none text-cyan-50 transition-opacity duration-300", hidden && "opacity-0")}>
        {/* labels on the sky */}
        <SkyLabel id="destLabel" name={dest.name} sub={<span ref={set("destMag")} />} tone="amber" />
        <SkyLabel id="sunLabel" name="Sun · home" tone="sky" />

        {/* top left */}
        <div className="pointer-events-auto absolute left-4 top-4 max-w-[min(92vw,26rem)] sm:left-8 sm:top-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.45em] text-cyan-200/60">Near light speed journey</p>
          <h1 className="mt-1 text-xl font-light text-white sm:text-2xl">
            Earth → {dest.name}
            {trip.plan.roundTrip && " → Earth"}
          </h1>
          <p className="mt-0.5 text-xs text-white/50">
            {formatLy(dest.ly)} · {trip.plan.mode === "rocket" ? `${nfmt(trip.plan.accelG, trip.plan.accelG < 1 ? 2 : 1)} g rocket, flip at the midpoint` : `cruise at ${formatBeta(trip.plan.maxBeta, 1 - trip.plan.maxBeta)}`}
            {trip.plan.mode === "rocket" && trip.plan.maxBeta < 1 && `, top speed ${formatBeta(trip.plan.maxBeta, 1 - trip.plan.maxBeta)}`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-7 rounded-full border-white/15 bg-black/30 text-xs" onClick={() => journeyStore.set({ setup: true, playing: false })}>
              <Settings2 /> Plan trip <Kbd className="ml-1 hidden sm:inline-flex">P</Kbd>
            </Button>
            <Button asChild size="sm" variant="ghost" className="h-7 rounded-full text-xs text-white/60">
              <Link href="/explore">
                <ArrowLeft /> Explorer
              </Link>
            </Button>
          </div>
        </div>

        {/* left: the two clocks */}
        <div className="absolute left-4 top-40 w-[min(92vw,17.5rem)] space-y-2 sm:left-8 sm:top-44">
          <div className="rounded-xl border border-cyan-300/25 bg-black/50 p-3 backdrop-blur-md">
            <p className="font-mono text-[9px] uppercase tracking-[0.35em] text-cyan-200/70">Your clock · on board</p>
            <p className="mt-1 font-mono text-2xl tabular-nums text-white">
              <span ref={set("youClock")}>0 y 000 d</span> <span ref={set("youSub")} className="text-sm text-white/40" />
            </p>
            <p className="text-xs text-white/55">
              You are <span ref={set("youAge")} className="tabular-nums text-cyan-100" /> years old
            </p>
          </div>
          <div className="rounded-xl border border-sky-300/25 bg-black/50 p-3 backdrop-blur-md">
            <p className="font-mono text-[9px] uppercase tracking-[0.35em] text-sky-200/70">Home clock · Earth</p>
            <p className="mt-1 font-mono text-2xl tabular-nums text-white">
              <span ref={set("homeClock")}>0 y 000 d</span> <span ref={set("homeSub")} className="text-sm text-white/40" />
            </p>
            <p className="text-xs text-white/55">
              <span ref={set("homeDate")} className="text-sky-100" /> · your twin is <span ref={set("twinAge")} className="tabular-nums text-sky-100" />
            </p>
            <p ref={set("gap")} className="mt-1.5 border-t border-white/10 pt-1.5 text-xs font-medium text-amber-200" />
          </div>
          <div className="rounded-xl border border-yellow-200/15 bg-black/40 p-3 text-xs text-white/60 backdrop-blur-md">
            <p className="font-mono text-[9px] uppercase tracking-[0.35em] text-yellow-200/70">Earth through your telescope</p>
            <p className="mt-1">
              <span ref={set("seenDate")} className="text-yellow-100" /> <span ref={set("seenDelay")} className="text-white/40" />
            </p>
            <p ref={set("seenRate")} className="text-white/45" />
          </div>
        </div>

        {/* right: flight data */}
        <div className="absolute right-4 top-4 w-[min(92vw,16.5rem)] rounded-xl border border-cyan-300/15 bg-black/45 p-3 font-mono backdrop-blur-md max-sm:hidden sm:right-8 sm:top-6">
          <p ref={set("phase")} className="font-sans text-sm font-medium text-white" />
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
            <dt className="text-cyan-100/45">Speed</dt>
            <dd ref={set("speed")} className="text-right text-cyan-50" />
            <dt className="text-cyan-100/45" title="Lorentz factor γ = 1/√(1−v²/c²)">Lorentz γ</dt>
            <dd ref={set("gamma")} className="text-right text-cyan-50" />
            <dt className="text-cyan-100/45">1 day on board</dt>
            <dd ref={set("perDay")} className="text-right text-amber-100" />
            <dt className="text-cyan-100/45">You feel</dt>
            <dd ref={set("felt")} className="text-right text-cyan-50" />
            <dt className="col-span-2 mt-1 border-t border-white/10 pt-1 text-cyan-100/45">
              Left to <span ref={set("goal")} />
            </dt>
            <dt className="text-cyan-100/45">Home measures</dt>
            <dd ref={set("leftHome")} className="text-right text-cyan-50" />
            <dt className="text-cyan-100/45" title="Length contraction: along your motion, distances are shorter by γ">You measure</dt>
            <dd ref={set("leftShip")} className="text-right text-violet-200" />
          </dl>
          <p className="mt-2 font-sans text-[10px] leading-snug text-white/40">You never pass light. The trip is shorter for you because, at your speed, the distance itself is shorter (length contraction).</p>
        </div>

        {/* spacetime diagram */}
        <div className="pointer-events-auto absolute bottom-32 right-4 w-[min(92vw,19rem)] rounded-xl border border-white/10 bg-black/55 p-2.5 backdrop-blur-md max-md:hidden sm:right-8">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[9px] uppercase tracking-[0.35em] text-white/55">Spacetime diagram</p>
            {member && (
              <button className="text-[10px] text-white/40 hover:text-white" onClick={() => journeyStore.set({ diagram: !diagram })}>
                {diagram ? "Hide" : "Show"} <Kbd className="ml-0.5 h-4 min-w-4 text-[9px]">D</Kbd>
              </button>
            )}
          </div>
          {member ? (
            diagram && (
              <>
                <SpacetimeDiagram trip={trip} destName={dest.name} />
                <ul className="mt-1 space-y-0.5 text-[10px] leading-snug text-white/55">
                  <li><span className="text-cyan-300">━</span> your path through space and time</li>
                  <li><span className="text-violet-300">╍</span> &ldquo;now&rdquo; for you: it tilts with speed and swings at the turnaround</li>
                  <li><span className="text-yellow-300">┈</span> light from Earth reaching you now</li>
                </ul>
              </>
            )
          ) : (
            <div className="mt-2 rounded-lg border border-dashed border-white/15 p-3 text-center text-xs text-white/55">
              <Lock className="mx-auto mb-1 size-4 text-white/40" />
              See why the clocks disagree: your path through spacetime, your tilted &ldquo;now&rdquo; and the light from home.
              <Button size="sm" className="mt-2 h-7 w-full rounded-full text-xs" onClick={() => journeyStore.set({ gate: "The spacetime diagram" })}>
                <Sparkles /> Unlock free
              </Button>
            </div>
          )}
        </div>

        {/* bottom: timeline and playback */}
        <div className="pointer-events-auto absolute inset-x-4 bottom-4 mx-auto max-w-3xl rounded-xl border border-white/10 bg-black/50 px-3 pb-2.5 pt-2 backdrop-blur-md sm:bottom-5">
          <Timeline trip={trip} />
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label={playing ? "Pause" : "Play"} onClick={() => (playback.tau >= trip.tauTotal ? launch() : journeyStore.set({ playing: !playing }))}>
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Restart" onClick={launch}>
              <RotateCcw />
            </Button>
            <div className="flex items-center rounded-full border border-white/10 p-0.5">
              {RATES.map((r) => (
                <button key={r} onClick={() => journeyStore.set({ rate: r })} className={cn("rounded-full px-1.5 py-0.5 font-mono text-[10px] text-white/50 hover:text-white", r === rate && "bg-white/15 text-white")}>
                  {r}×
                </button>
              ))}
            </div>
            <span ref={set("rateLabel")} className="font-mono text-[10px] text-white/45" />
            <label className="ml-auto flex items-center gap-2 text-xs text-white/70" title="Aberration, Doppler colour and the searchlight effect (V)">
              <Eye className="size-3.5" /> What you&apos;d really see
              <Switch checked={realView} onCheckedChange={(c) => journeyStore.set({ realView: c })} />
            </label>
          </div>
          <p className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-[10px] text-white/35">
            <span>
              <Kbd className="h-4 min-w-4 text-[9px]">Space</Kbd> play · <Kbd className="h-4 min-w-4 text-[9px]">[</Kbd> <Kbd className="h-4 min-w-4 text-[9px]">]</Kbd> speed · <Kbd className="h-4 min-w-4 text-[9px]">V</Kbd> real view · drag to look around
            </span>
            <span ref={set("capped")} className="text-amber-200/60" />
            <span ref={set("skyNote")} className="text-white/45" />
          </p>
        </div>
      </div>

      {done !== "none" && !setup && <ArrivalCard trip={trip} stage={done} destName={dest.name} age={age} launchMs={launchMs} />}
      {setup && <JourneySetup />}
      <GateDialog open={gate !== null} onOpenChange={(o) => !o && journeyStore.set({ gate: null })} feature={gate ?? ""} next="/journey" />
      {/* guests: keep the lock visible but quiet */}
      {!member && !setup && (
        <div className="pointer-events-auto fixed left-1/2 top-4 z-10 -translate-x-1/2 max-lg:hidden">
          <button onClick={lockedThen("Other destinations and custom trips", () => {})} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] text-white/55 backdrop-blur-md hover:text-white">
            <Lock className="size-3" /> Sirius, Vega, the Galactic Centre, Andromeda… sign up free
          </button>
        </div>
      )}
    </>
  );
}

function placeLabel(id: string, dir: THREE.Vector3 | null) {
  const n = el[id];
  const cam = frame.camera;
  if (!n || !cam || !dir) return;
  v3.copy(dir).multiplyScalar(1e5).add(cam.position).project(cam);
  const onScreen = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
  n.style.display = onScreen ? "block" : "none";
  if (onScreen) n.style.transform = `translate(${((v3.x + 1) / 2) * window.innerWidth}px, ${((1 - v3.y) / 2) * window.innerHeight}px)`;
}

function SkyLabel({ id, name, sub, tone }: { id: string; name: string; sub?: React.ReactNode; tone: "amber" | "sky" }) {
  return (
    <div ref={set(id)} className="absolute left-0 top-0 hidden">
      <div className={cn("-translate-x-1/2 -translate-y-1/2 size-5 rounded-full border", tone === "amber" ? "border-amber-300/70" : "border-sky-300/60")} />
      <div className="absolute left-4 top-1 whitespace-nowrap font-mono text-[10px] leading-tight">
        <span className={tone === "amber" ? "text-amber-200" : "text-sky-200"}>{name}</span>
        {sub && <span className="block text-white/40">{sub}</span>}
      </div>
    </div>
  );
}

/** Phases of the trip along ship time, with a draggable playhead. */
function Timeline({ trip }: { trip: Trip }) {
  return (
    <div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-white/10">
        {trip.segments.map((s, i) => (
          <div
            key={i}
            className={cn("absolute inset-y-0", PHASE_COLOR[s.phase])}
            style={{ left: `${(100 * s.tau0) / trip.tauTotal}%`, width: `${(100 * (s.tau1 - s.tau0)) / trip.tauTotal}%` }}
            title={`${PHASE_LABEL[s.phase]}: ${formatYears(s.tau1 - s.tau0)} on board, ${formatYears(s.t1 - s.t0)} at home`}
          />
        ))}
        <div ref={set("head")} className="absolute inset-y-0 w-0.5 bg-white" />
        <input
          ref={set("scrub")}
          type="range"
          min={0}
          max={1}
          step={0.0005}
          defaultValue={0}
          aria-label="Trip progress (ship time)"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(e) => {
            playback.tau = Number(e.target.value) * journeyStore.get().trip.tauTotal;
          }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-white/40">
        <span>Launch</span>
        <span className="flex gap-3">
          {(["accel", "coast", "decel", "stay"] as Phase[])
            .filter((p) => trip.segments.some((s) => s.phase === p))
            .map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className={cn("inline-block size-1.5 rounded-full", PHASE_COLOR[p])} /> {PHASE_LABEL[p]}
              </span>
            ))}
        </span>
        <span>{trip.plan.roundTrip ? "Home" : "Arrive"} · {formatYears(trip.tauTotal)} for you</span>
      </div>
    </div>
  );
}

function ArrivalCard({ trip, stage, destName, age, launchMs }: { trip: Trip; stage: "arrived" | "home"; destName: string; age: number; launchMs: number }) {
  const tau = stage === "home" ? trip.tauTotal : trip.arriveTau;
  const t = stage === "home" ? trip.tTotal : trip.arriveT;
  const d = trip.plan.distanceLy;
  const fuel = stage === "home" ? trip.massRatio : trip.arriveMassRatio;
  const ms = launchMs;
  const title = stage === "home" ? "Welcome home" : `Arrived at ${destName}`;
  return (
    <div className="animate-in fade-in zoom-in-95 pointer-events-auto fixed left-1/2 top-1/2 z-20 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-amber-200/25 bg-black/75 p-5 text-white shadow-2xl backdrop-blur-xl">
      <p className="font-mono text-[10px] uppercase tracking-[0.4em] text-amber-200/80">{stage === "home" ? "Twin paradox" : "Destination reached"}</p>
      <h2 className="mt-1 text-2xl font-light">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl border border-cyan-300/25 bg-cyan-300/5 p-3">
          <p className="text-[10px] uppercase tracking-widest text-cyan-200/70">You aged</p>
          <p className="mt-1 text-xl font-medium text-cyan-50">{formatYears(tau)}</p>
          <p className="text-[11px] text-white/45">now {nfmt(age + tau, 1)}</p>
        </div>
        <div className="rounded-xl border border-sky-300/25 bg-sky-300/5 p-3">
          <p className="text-[10px] uppercase tracking-widest text-sky-200/70">Earth aged</p>
          <p className="mt-1 text-xl font-medium text-sky-50">{formatYears(t)}</p>
          <p className="text-[11px] text-white/45">{formatHomeDate(ms, t)}</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-white/75">
        {stage === "home"
          ? t - tau > 1e-3
            ? `Your twin is now ${formatYears(t - tau)} older than you. You both started the same age. Neither clock was wrong: you took a shorter path through spacetime, because you turned round and they didn't.`
            : "Your clocks still agree."
          : `A message you radio home now reaches Earth ${formatYears(d)} later, on ${formatHomeDate(ms, t + d)}.`}
      </p>
      <p className="mt-2 text-xs text-white/45">
        Fuel: even a perfect photon rocket (all fuel turned into light) needs {fuel < 1e6 ? nfmt(fuel, fuel < 100 ? 1 : 0) : fuel.toExponential(1)} kg of fuel for every kg that {stage === "home" ? "comes home" : "arrives"}.
      </p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" className="flex-1 rounded-full" onClick={() => journeyStore.set({ playing: true })} disabled={stage === "home"}>
          {stage === "home" ? "Trip complete" : "Head home"}
        </Button>
        <Button size="sm" variant="outline" className="flex-1 rounded-full border-white/15" onClick={() => journeyStore.set({ setup: true, playing: false })}>
          Plan another trip
        </Button>
      </div>
    </div>
  );
}
