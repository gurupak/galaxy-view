"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { Kbd } from "@/components/ui/kbd";
import { Button } from "@/components/ui/button";
import { FLIGHT_BODIES, bodyIndex, bodyPositions, bodyVelocities } from "@/lib/flight/bodies";
import { Lock } from "lucide-react";
import { C_KM_S, G0, TIERS, TIER_ORDER, brakeInfo, standoffKm, targetSpeed, warpFactor } from "@/lib/flight/physics";
import { flight, flightStore, leaveFlight, toggleBrake, useFlight } from "@/lib/flight/store";
import { AU_KM, LIGHT_SPEED_KM_S } from "@/lib/ephemeris";
import { formatDuration } from "@/lib/travel";
import { cn } from "@/lib/utils";

// ---------- formatting ----------

const nf = (n: number, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function formatKm(km: number): string {
  if (km < 1) return `${nf(km * 1000)} m`;
  if (km < 1e6) return `${nf(km)} km`;
  if (km < 1e9) return `${nf(km / 1e6, 2)} million km`;
  return `${nf(km / 1e9, 2)} billion km`;
}

export function formatSpeed(kms: number): { value: string; unit: string } {
  if (kms >= 10 * C_KM_S * 0.999) return { value: nf(kms / C_KM_S), unit: "× c" };
  if (kms >= 0.9 * C_KM_S) {
    // enough nines to tell 0.99c from 0.9999c
    const beta = kms / C_KM_S;
    if (beta >= 0.999999) return { value: beta >= 1 ? "1" : beta.toFixed(7), unit: "c" };
    const digits = Math.min(6, Math.max(2, Math.ceil(-Math.log10(1 - beta)) + 1));
    return { value: beta.toFixed(digits), unit: "c" };
  }
  if (kms >= 0.05 * C_KM_S) return { value: (kms / C_KM_S).toFixed(3), unit: "c" };
  if (kms < 1) return { value: nf(kms * 1000), unit: "m/s" };
  if (kms < 100) return { value: nf(kms, 2), unit: "km/s" };
  return { value: nf(kms, 1), unit: "km/s" };
}

// Real speeds to compare against (km/s)
const COMPARE: [number, string][] = [
  [0.25, "a passenger jet"],
  [1.0, "a rifle bullet"],
  [7.66, "the ISS in orbit"],
  [11.2, "Earth's escape velocity"],
  [17, "Voyager 1"],
  [29.8, "Earth round the Sun"],
  [191.7, "Parker Solar Probe, the fastest spacecraft"],
];
function comparison(kms: number) {
  if (kms < 0.05) return "";
  for (const [v, label] of COMPARE) if (Math.abs(kms - v) / v < 0.08) return `About as fast as ${label}`;
  const passed = COMPARE.filter(([v]) => kms > v).pop();
  if (!passed) return `${nf(kms * 3600)} km/h`;
  return `${nf(kms / passed[0], 1)}× ${passed[1]}`;
}

/** Real trips at this speed (Earth-measured distance; "you" = ship time). */
function lightComparison(kms: number, gamma: number, photon: boolean) {
  const you = (sec: number) => (photon ? " (you: 0 s)" : gamma > 1.002 ? ` (you: ${formatDuration(sec / gamma)})` : "");
  if (kms > C_KM_S * 1.001) return `Proxima Centauri in ${formatDuration(4.0175e13 / kms)}`;
  if (kms < 0.3 * C_KM_S) return `Earth to Mars at its closest in ${formatDuration(54.6e6 / kms)}`;
  const t = 4.5e9 / kms;
  return `Sun to Neptune in ${formatDuration(t)}${you(t)}`;
}

/** Clock since launch: m:ss, h:mm:ss, then days. */
function formatClock(sec: number) {
  const t = Math.max(0, sec);
  if (t >= 86400 * 2) return `${nf(t / 86400, 1)} days`;
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = Math.floor(t % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
}

// ---------- HUD ----------

const MOON_LABEL_KM = 4e6; // show moon markers only when this close to them (or targeted)

// DOM nodes the animation loop writes to directly (60 times a second, outside React)
const el: Record<string, HTMLElement | null> = {};
const set = (k: string) => (n: HTMLElement | null) => void (el[k] = n);
const markers: (HTMLDivElement | null)[] = [];
const placed: { x: number; y: number }[] = [];
const LABEL_ORDER = FLIGHT_BODIES.map((b, i) => ({ i, moon: b.kind === "moon" ? 1 : 0 }))
  .sort((a, b) => a.moon - b.moon || a.i - b.i)
  .map((o) => o.i);

const v = new THREE.Vector3();
const fwd = new THREE.Vector3();
const rel = new THREE.Vector3();

/** A trip near light speed: clocks when it started, so dropping out can sum it up. */
let trip: { tau: number; earth: number } | null = null;
let tripShownAt = -1e9;

export function FlightHud() {
  const paused = useFlight((s) => s.paused);
  const tier = useFlight((s) => s.tier);
  const assist = useFlight((s) => s.assist);
  const camera = useFlight((s) => s.camera);
  const target = useFlight((s) => s.target);
  const launch = useFlight((s) => s.launchNonce);
  const member = useFlight((s) => s.member);
  const notice = useFlight((s) => s.notice);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && !e.metaKey && !e.ctrlKey && !e.altKey) setHidden((h) => !h);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastText = 0;
    const earthI = bodyIndex("earth");
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = flight.ship;
      const st = flightStore.get();
      const cam = flight.camera;
      const E = el;
      const W = window.innerWidth, H = window.innerHeight;

      // --- screen-space markers (every frame)
      if (cam) {
        cam.getWorldDirection(fwd);
        // the target is placed first, then the Sun and planets, then moons; a label that would land
        // on top of one already placed is hidden (from far away a planet and its moons share a pixel)
        const c = cam;
        placed.length = 0;
        placeMarker(st.target, true);
        for (const i of LABEL_ORDER) if (i !== st.target) placeMarker(i, false);
        function placeMarker(i: number, isTarget: boolean) {
          const b = FLIGHT_BODIES[i];
          const m = markers[i];
          if (!m) return;
          const dist = rel.copy(bodyPositions[i]).sub(s.pos).length();
          const show = isTarget || b.kind !== "moon" || dist < MOON_LABEL_KM;
          v.copy(flight.apparent[i]).multiplyScalar(1000).sub(c.position);
          const ahead = v.dot(fwd) > 0;
          if (!show) {
            m.style.display = "none";
            return;
          }
          v.project(c);
          let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
          const on = ahead && x > 0 && x < W && y > 0 && y < H;
          if (!on && !isTarget) {
            m.style.display = "none";
            return;
          }
          if (on && !isTarget && placed.some((p) => Math.abs(p.x - x) < 110 && Math.abs(p.y - y) < 34)) {
            m.style.display = "none";
            return;
          }
          let edge = false;
          if (!on) {
            // off-screen target: pin an arrow to the screen edge, pointing toward it
            let dx = x - W / 2, dy = y - H / 2;
            if (!ahead) { dx = -dx; dy = -dy; }
            const sc = Math.min((W / 2 - 40) / Math.abs(dx || 1e-6), (H / 2 - 40) / Math.abs(dy || 1e-6));
            x = W / 2 + dx * sc;
            y = H / 2 + dy * sc;
            edge = true;
            m.style.setProperty("--angle", `${Math.atan2(dy, dx)}rad`);
          }
          placed.push({ x, y });
          m.style.display = "block";
          m.dataset.edge = edge ? "1" : "0";
          m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          const d = m.querySelector<HTMLElement>("[data-d]");
          if (d && now - lastText > 120) d.textContent = formatKm(Math.max(0, dist - b.radiusKm));
        }
        // prograde marker: where we're actually heading
        const pro = E.pro;
        const sp = s.vel.length();
        if (pro) {
          if (sp > 0.002) {
            v.copy(s.vel).normalize().multiplyScalar(1e6).sub(cam.position);
            const ahead = v.dot(fwd) > 0;
            v.project(cam);
            const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
            pro.style.display = ahead ? "block" : "none";
            pro.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          } else pro.style.display = "none";
        }
      }
      // mouse stick indicator
      if (E.stick) {
        const r = Math.min(W, H) * 0.32;
        E.stick.style.transform = `translate(${(flight.stick.x * r).toFixed(1)}px, ${(flight.stick.y * r).toFixed(1)}px)`;
      }
      if (E.throttle) {
        const tt = flight.throttle;
        E.throttle.style.height = `${Math.abs(tt) * 100}%`;
        E.throttle.style.background = tt < 0 ? "rgb(251 191 36 / 0.8)" : "";
      }

      // --- text (about 8 times a second)
      if (now - lastText < 120) return;
      lastText = now;
      const speed = s.vel.length();
      const sp = formatSpeed(speed);
      if (E.speed) E.speed.textContent = sp.value;
      if (E.unit) E.unit.textContent = sp.unit;
      if (E.relTo) E.relTo.textContent = `relative to ${FLIGHT_BODIES[flight.ref].name}`;
      const wf = s.gamma === 1 && !s.photon ? warpFactor(speed) : 0;
      if (E.cfrac)
        E.cfrac.textContent =
          wf > 0 ? `Warp ${nf(wf, 1)}` : sp.unit === "c" ? `${nf(speed)} km/s` : `${(speed / LIGHT_SPEED_KM_S).toPrecision(2)} c`;
      if (E.compare) E.compare.textContent = speed > 500 ? lightComparison(speed, s.gamma, s.photon) : comparison(speed);

      // --- relativity panel: the two clocks
      const rel_ = s.photon || s.gamma > 1.002;
      if (E.relPanel) E.relPanel.style.display = rel_ || wf > 0 || s.earth - s.tau > 0.05 ? "block" : "none";
      if (E.gamma) E.gamma.textContent = s.photon ? "∞" : nf(s.gamma, s.gamma < 10 ? 3 : 1);
      if (E.oneSec)
        E.oneSec.textContent = s.photon
          ? "your clock has stopped"
          : wf > 0
            ? "1 s for you = 1 s on Earth"
            : `1 s for you = ${formatDuration(s.gamma)} on Earth`;
      if (E.shipClock) E.shipClock.textContent = formatClock(s.tau);
      if (E.earthClock) E.earthClock.textContent = formatClock(s.earth);
      if (E.aged) E.aged.textContent = s.earth - s.tau > 0.05 ? `Earth has aged ${formatDuration(s.earth - s.tau)} more than you` : "";
      if (E.photonNote) E.photonNote.style.display = s.photon ? "block" : "none";
      if (E.warpNote) E.warpNote.style.display = wf > 0 ? "block" : "none";
      if (E.relNote) E.relNote.style.display = rel_ && !s.photon ? "block" : "none";

      // trip summary when you drop back below 0.1c
      if ((s.photon || s.gamma > 1.15) && !trip) trip = { tau: s.tau, earth: s.earth };
      if (trip && !s.photon && speed < 0.1 * C_KM_S) {
        if (E.trip) E.trip.textContent = `Trip near light speed: you aged ${formatDuration(s.tau - trip.tau)}. Earth aged ${formatDuration(s.earth - trip.earth)}.`;
        trip = null;
        tripShownAt = now;
      }
      if (E.tripBox) E.tripBox.style.display = now - tripShownAt < 9000 ? "block" : "none";
      const tierDef = TIERS[st.tier];
      if (E.assist) {
        const always = TIERS[st.tier].drive !== "accel";
        E.assist.textContent = always ? "ON · always above Impulse" : st.assist ? "ON" : "OFF · Newtonian";
        E.assist.dataset.off = !always && !st.assist ? "1" : "0";
      }
      if (E.thr) E.thr.textContent = st.tier === "light" && flight.boost && flight.throttle > 0 ? "riding a light pulse: exactly c" : st.assist || TIERS[st.tier].drive !== "accel" ? `${Math.round(Math.max(0, flight.throttle) * 100)}% → ${formatSpeed(targetSpeed(tierDef, flight.throttle)).value} ${formatSpeed(targetSpeed(tierDef, flight.throttle)).unit}` : `${Math.round(flight.throttle * 100)}% thrust`;
      const g = s.accel / G0;
      if (E.g) {
        E.g.textContent = s.photon ? "— (idealised)" : wf > 0 ? "0 g (inside the bubble)" : g < 0.05 ? "0 g" : g < 10 ? `${nf(g, 1)} g` : g < 1e6 ? `${nf(g)} g` : `${nf(g / 1e6, 1)} million g`;
        E.g.dataset.hot = g > 6 ? "1" : "0";
      }
      if (E.damp) E.damp.style.display = g > 6 && wf === 0 ? "block" : "none";

      const earthKm = bodyPositions[earthI].distanceTo(s.pos);
      if (E.light) E.light.textContent = formatDuration(earthKm / LIGHT_SPEED_KM_S);

      if (st.target >= 0 && E.tName) {
        const b = FLIGHT_BODIES[st.target];
        rel.copy(bodyPositions[st.target]).sub(s.pos);
        const center = rel.length();
        const surf = Math.max(0, center - b.radiusKm);
        rel.divideScalar(center || 1);
        // closing speed in the Sun's frame: our velocity (relative to the reference body) + that body's motion − the target's
        v.copy(s.vel).add(bodyVelocities[flight.ref]).sub(bodyVelocities[st.target]);
        const closing = v.dot(rel);
        E.tName.textContent = b.name;
        if (E.tKind) E.tKind.textContent = b.kind === "moon" ? `Moon of ${FLIGHT_BODIES[bodyIndex(b.parent!)].name}` : b.kind === "star" ? "Star" : "Planet";
        if (E.tDist) E.tDist.textContent = formatKm(surf) + (center > 0.05 * AU_KM ? ` · ${nf(center / AU_KM, 2)} AU` : "");
        if (E.tLight) E.tLight.textContent = formatDuration(center / LIGHT_SPEED_KM_S);
        if (E.tClose) E.tClose.textContent = `${closing >= 0 ? "" : "−"}${formatSpeed(Math.abs(closing)).value} ${formatSpeed(Math.abs(closing)).unit}`;
        if (E.tEta) {
          const eta = surf / closing;
          E.tEta.textContent =
            closing <= 0.001 ? "not closing" : s.photon ? `${formatDuration(eta)} (you: 0 s)` : s.gamma > 1.002 ? `${formatDuration(eta)} (you: ${formatDuration(eta / s.gamma)})` : formatDuration(eta);
        }
        // brake to arrive: how long until the last safe moment to brake
        if (E.brake && E.brakeText && E.brakeBtn) {
          const standoff = standoffKm(b.radiusKm, b.kind === "star");
          const info = brakeInfo(s, st.tier, bodyPositions[st.target], standoff);
          const armed = flight.arrive.active;
          const parked = now - flight.arrivedAt < 7000 && flight.arrivedTarget === st.target;
          const show = armed || parked || (speed > 1 && closing > 0 && info.remaining > 0);
          E.brake.style.display = show ? "block" : "none";
          let text = "", state = "ok", btn = "Brake to arrive";
          if (parked && !armed) {
            text = `Parked ${formatKm(standoff - b.radiusKm)} above ${b.name}`;
            state = "done";
          } else if (armed) {
            const braking = info.needed >= info.remaining * 0.98;
            text = braking ? `Braking: ${formatKm(Math.max(0, info.remaining))} to go` : `Brake armed: coasting, braking starts in ${formatDuration(Math.max(0, info.secondsLeft))}`;
            state = "armed";
            btn = "Cancel brake";
          } else if (info.canBrake) {
            text = Number.isFinite(info.secondsLeft) ? `Last safe moment to brake in ${formatDuration(info.secondsLeft)}` : "Brake to stop in front of it";
            state = info.secondsLeft < 5 ? "hurry" : "ok";
          } else {
            text = now - flight.brakeDeniedAt < 2500 ? "Too late: you'll fly past it" : "Too fast to stop before it: you'll fly past";
            state = "late";
          }
          E.brakeText.textContent = text;
          E.brake.dataset.state = state;
          E.brakeBtn.textContent = btn;
          (E.brakeBtn as HTMLButtonElement).disabled = state === "late" || state === "done";
          E.brakeBtn.style.display = state === "done" ? "none" : "";
        }
        if (E.tYou) {
          // length contraction: along your motion, the distance ahead is shorter by γ for you
          const show = s.photon || s.gamma > 1.002;
          E.tYouRow!.style.display = show ? "contents" : "none";
          if (show) E.tYou.textContent = s.photon ? "0 km (at c)" : formatKm(surf / s.gamma);
        }
      }

      // --- alerts
      const sunKm = s.pos.length();
      let alert = "";
      if (now - flight.emergencyAt < 4000) alert = `Emergency stop: your path ran into ${FLIGHT_BODIES[flight.emergencyBody]?.name ?? "a body"}. The drive cut out at the safety limit.`;
      else if (flight.blockedBy === 0) alert = "Heat limit: as close to the Sun as Parker Solar Probe has ever been";
      else if (flight.blockedBy > 0) alert = `Proximity guard: holding above ${FLIGHT_BODIES[flight.blockedBy].name} (landing comes in a later phase)`;
      else if (sunKm < 0.1 * AU_KM) alert = "Caution: extreme solar heat";
      if (E.alert) {
        E.alert.textContent = alert;
        E.alert.style.display = alert ? "block" : "none";
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const t = TIERS[tier];
  return (
    <>
      {/* true-scale transition */}
      <div
        key={launch}
        className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#020306] opacity-0"
        style={{ animation: "gv-true-scale 2.6s ease-in forwards" }}
      >
        <p className="text-[10px] uppercase tracking-[0.6em] text-cyan-300/80">Flight mode</p>
        <p className="mt-3 text-2xl font-light tracking-wide text-white">Switching to true scale</p>
        <p className="mt-2 max-w-sm text-center text-sm text-white/55">Real sizes, real distances, real positions right now. Planets become tiny dots until you get close.</p>
      </div>

      <div className={cn("pointer-events-none fixed inset-0 z-10 select-none font-mono text-cyan-100 transition-opacity duration-300", hidden && "opacity-0")}>
        {/* body markers */}
        {FLIGHT_BODIES.map((b, i) => (
          <div key={b.key} ref={(n) => void (markers[i] = n)} className="group absolute left-0 top-0 hidden" data-edge="0">
            <div className={cn("-translate-x-1/2 -translate-y-1/2", "group-data-[edge=1]:hidden")}>
              <div className={cn("size-3 rotate-45 border", i === target ? "border-amber-300" : b.kind === "moon" ? "border-cyan-200/40" : "border-cyan-200/70")} />
            </div>
            <div className="absolute left-3 top-1 whitespace-nowrap text-[10px] leading-tight group-data-[edge=1]:left-4">
              <span className={cn(i === target ? "text-amber-200" : "text-cyan-100/80")}>{b.name}</span>
              <span className="block text-cyan-100/45" data-d />
            </div>
            <div
              className="absolute -left-2 -top-2 hidden size-4 group-data-[edge=1]:block"
              style={{ transform: "rotate(var(--angle))" }}
            >
              <div className="size-0 border-y-[7px] border-l-[12px] border-y-transparent border-l-amber-300" />
            </div>
          </div>
        ))}

        {/* centre: reticle, mouse stick, prograde */}
        <div className="absolute left-1/2 top-1/2">
          <div className="absolute -left-5 -top-5 size-10 rounded-full border border-cyan-200/40" />
          <div className="absolute -left-px -top-px size-0.5 rounded-full bg-cyan-100" />
          <div ref={set("stick")} className="absolute -left-1.5 -top-1.5 size-3 rounded-full border border-cyan-300/80" />
        </div>
        <div ref={set("pro")} className="absolute left-0 top-0 hidden" title="Prograde: where you're moving">
          <div className="-translate-x-1/2 -translate-y-1/2">
            <div className="relative size-5 rounded-full border-2 border-lime-300/80">
              <div className="absolute left-1/2 top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime-300" />
            </div>
          </div>
        </div>

        {/* top left: mode */}
        <div className="absolute left-4 top-4 sm:left-8 sm:top-6">
          <p className="text-[10px] uppercase tracking-[0.45em] text-cyan-200/60">Vanta-class scout</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-widest">
            <span className="rounded-full border border-cyan-300/40 bg-cyan-300/10 px-2.5 py-0.5 text-cyan-100">True scale</span>
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-white/60">Real time 1×</span>
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-white/60">{camera === "near" ? "Chase near" : "Chase far"}</span>
          </div>
        </div>

        {/* top right: target + light delay */}
        <div className="absolute right-4 top-4 w-64 rounded-lg border border-cyan-300/15 bg-black/45 p-3 backdrop-blur-md sm:right-8 sm:top-6">
          <p className="text-[9px] uppercase tracking-[0.35em] text-amber-200/70">Target · T to change</p>
          <p className="mt-1 font-sans text-lg font-medium text-white" ref={set("tName")}>—</p>
          <p className="font-sans text-[11px] text-white/45" ref={set("tKind")} />
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
            <dt className="text-cyan-100/45">Distance</dt>
            <dd className="text-right text-cyan-50" ref={set("tDist")} />
            <div ref={set("tYouRow")} className="hidden">
              <dt className="text-cyan-100/45" title="Length contraction: along your motion the distance ahead is shorter by γ">You measure</dt>
              <dd className="text-right text-violet-200" ref={set("tYou")} />
            </div>
            <dt className="text-cyan-100/45">Light time</dt>
            <dd className="text-right text-cyan-50" ref={set("tLight")} />
            <dt className="text-cyan-100/45">Closing speed</dt>
            <dd className="text-right text-cyan-50" ref={set("tClose")} />
            <dt className="text-cyan-100/45">ETA</dt>
            <dd className="text-right text-cyan-50" ref={set("tEta")} />
          </dl>
          {/* brake to arrive */}
          <div ref={set("brake")} className="group/brake mt-2 hidden border-t border-white/10 pt-2" data-state="ok">
            <p
              ref={set("brakeText")}
              className="font-sans text-[11px] text-cyan-50 group-data-[state=hurry]/brake:text-amber-200 group-data-[state=late]/brake:text-white/45 group-data-[state=done]/brake:text-lime-300 group-data-[state=armed]/brake:text-lime-200"
            />
            <button
              ref={set("brakeBtn")}
              type="button"
              onClick={toggleBrake}
              className="pointer-events-auto mt-1.5 w-full rounded-md border border-amber-300/50 bg-amber-400/15 px-2 py-1 font-sans text-xs font-medium text-amber-50 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/5 disabled:text-white/30 group-data-[state=armed]/brake:border-lime-300/50 group-data-[state=armed]/brake:bg-lime-400/10 group-data-[state=armed]/brake:text-lime-50"
            >
              Brake to arrive
            </button>
            <p className="mt-1 text-center font-sans text-[10px] text-white/35">
              or press <Kbd>B</Kbd>
            </p>
          </div>
          <div className="mt-2 border-t border-white/10 pt-2 text-[11px]">
            <span className="text-cyan-100/45">Message to Earth takes </span>
            <span className="text-cyan-50" ref={set("light")} />
          </div>
        </div>

        {/* locked tier notice */}
        {notice && (
          <p className="absolute left-1/2 top-[30%] -translate-x-1/2 rounded-md border border-cyan-300/40 bg-cyan-500/10 px-3 py-1.5 text-center font-sans text-xs text-cyan-50 backdrop-blur">
            {notice}
          </p>
        )}

        {/* trip summary after a run near light speed */}
        <div ref={set("tripBox")} className="absolute left-1/2 top-[36%] hidden -translate-x-1/2 rounded-lg border border-violet-300/30 bg-black/60 px-4 py-2.5 text-center backdrop-blur-md">
          <p className="text-[9px] uppercase tracking-[0.35em] text-violet-200/70">Time dilation</p>
          <p className="mt-1 font-sans text-sm text-white" ref={set("trip")} />
        </div>

        {/* alert */}
        <p ref={set("alert")} className="absolute left-1/2 top-[22%] hidden -translate-x-1/2 rounded-md border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 text-center font-sans text-xs text-amber-100 backdrop-blur" />

        {/* bottom left: speed, throttle, tier */}
        <div className="absolute bottom-16 left-4 flex items-end gap-3 sm:bottom-20 sm:left-8">
          <div className="relative h-36 w-2.5 overflow-hidden rounded-full border border-cyan-300/30 bg-black/40">
            <div ref={set("throttle")} className="absolute bottom-0 w-full rounded-full bg-cyan-300/80 shadow-[0_0_12px_rgba(103,232,249,0.8)]" />
          </div>
          <div className="rounded-lg border border-cyan-300/15 bg-black/45 px-4 py-3 backdrop-blur-md">
            <p className="text-[9px] uppercase tracking-[0.35em] text-cyan-200/60">Speed</p>
            <p className="mt-0.5 leading-none">
              <span className="text-4xl font-light tabular-nums text-white" ref={set("speed")}>0</span>
              <span className="ml-1.5 text-sm text-cyan-100/70" ref={set("unit")}>m/s</span>
            </p>
            <p className="mt-1 text-[10px] text-cyan-100/50">
              <span ref={set("relTo")} /> · <span ref={set("cfrac")} />
            </p>
            <p className="mt-0.5 h-3.5 font-sans text-[11px] text-white/55" ref={set("compare")} />
            <div className="mt-2.5 flex items-center gap-2 border-t border-white/10 pt-2 text-[10px] uppercase tracking-widest">
              {TIER_ORDER.map((k) => {
                const locked = TIERS[k].members && !member;
                return (
                  <span
                    key={k}
                    className={cn("flex items-center gap-1 rounded px-1.5 py-0.5", k === tier ? "bg-cyan-300/20 text-cyan-50" : locked ? "text-white/20" : "text-white/35")}
                    title={locked ? "Sign up to unlock" : undefined}
                  >
                    {locked && <Lock className="size-2.5" />}
                    {TIERS[k].label}
                  </span>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-4 text-[11px]">
              <span className="text-cyan-100/50">Throttle</span>
              <span className="tabular-nums text-cyan-50" ref={set("thr")} />
            </div>
            <div className="flex items-center justify-between gap-4 text-[11px]">
              <span className="text-cyan-100/50">Flight Assist</span>
              <span ref={set("assist")} className="text-lime-300 data-[off=1]:text-amber-300">{assist ? "ON" : "OFF · Newtonian"}</span>
            </div>
            <div className="flex items-center justify-between gap-4 text-[11px]">
              <span className="text-cyan-100/50">Acceleration</span>
              <span className="tabular-nums text-cyan-50 data-[hot=1]:text-amber-200" ref={set("g")} />
            </div>
            {/* relativity: two clocks */}
            <div ref={set("relPanel")} className="mt-2 hidden max-w-[17rem] border-t border-white/10 pt-2 text-[11px]">
              <div className="flex items-center justify-between gap-4">
                <span className="text-violet-200/70" title="Lorentz factor: how much slower your clock runs than Earth's">γ</span>
                <span className="tabular-nums text-violet-100" ref={set("gamma")} />
              </div>
              <p className="text-right font-sans text-[10px] text-violet-100/60" ref={set("oneSec")} />
              <div className="mt-1 flex items-center justify-between gap-4">
                <span className="text-cyan-100/50">Ship clock</span>
                <span className="tabular-nums text-cyan-50" ref={set("shipClock")} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-cyan-100/50">Earth clock</span>
                <span className="tabular-nums text-cyan-50" ref={set("earthClock")} />
              </div>
              <p className="mt-0.5 font-sans text-[10px] text-violet-100/70" ref={set("aged")} />
              <p ref={set("relNote")} className="mt-1 hidden font-sans text-[10px] leading-snug text-white/50">
                Real relativity: the sky crowds forward (aberration), stars ahead turn blue and those behind turn red (Doppler).
              </p>
              <p ref={set("photonNote")} className="mt-1 hidden font-sans text-[10px] leading-snug text-amber-200/80">
                Idealised: riding a light pulse at exactly c. Nothing with mass can reach c; for light itself no time passes.
              </p>
              <p ref={set("warpNote")} className="mt-1 hidden font-sans text-[10px] leading-snug text-amber-200/80">
                Beyond physics: science fiction. Space folds round the ship, so there&apos;s no time dilation and the sky doesn&apos;t distort.
              </p>
            </div>
            <p ref={set("damp")} className="mt-1 hidden max-w-[15rem] font-sans text-[10px] leading-snug text-amber-200/70">
              Inertial dampers on (science fiction). A real crew survives about 5 g;{" "}
              {t.drive === "accel" ? `at that rate ${t.label} speeds take hours to reach.` : "even at a steady 1 g, getting close to light speed takes about a year."}
            </p>
          </div>
        </div>

        {/* bottom hint bar */}
        <div className="absolute inset-x-0 bottom-4 mx-auto hidden w-fit items-center gap-3 rounded-full border border-white/10 bg-black/40 px-4 py-1.5 font-sans text-[11px] text-white/55 backdrop-blur-md md:flex">
          <span><Kbd>Mouse</Kbd> steer</span>
          <span><Kbd>Right-drag</Kbd> look</span>
          <span><Kbd>Click</Kbd> target</span>
          <span><Kbd>W</Kbd><Kbd>S</Kbd> throttle</span>
          <span><Kbd>A</Kbd><Kbd>D</Kbd> <Kbd>Space</Kbd><Kbd>C</Kbd> strafe</span>
          <span><Kbd>Q</Kbd><Kbd>E</Kbd> roll</span>
          <span><Kbd>[</Kbd><Kbd>]</Kbd> tier</span>
          <span><Kbd>B</Kbd> brake</span>
          <span><Kbd>G</Kbd> assist</span>
          <span><Kbd>V</Kbd> camera</span>
          <span><Kbd>Esc</Kbd> menu</span>
        </div>
      </div>

      {paused && <PauseMenu />}
    </>
  );
}

const CONTROLS: [string[], string][] = [
  [["Mouse"], "Steer: move away from the centre to pitch and yaw"],
  [["Right-drag"], "Look around the ship (eases back on release)"],
  [["Click"], "Target the planet, moon or Sun under the pointer"],
  [["↑", "↓", "←", "→"], "Pitch and yaw from the keyboard"],
  [["Q", "E"], "Roll left / right"],
  [["W", "S"], "Throttle up / down (wheel for fine steps)"],
  [["Z", "X"], "Full throttle / all stop"],
  [["A", "D"], "Strafe left / right"],
  [["Space", "C"], "Strafe up / down"],
  [["Shift"], "Boost (+50%); in Light, ride a light pulse at exactly c"],
  [["[", "]"], "Speed tier: Thrusters / Impulse / Cruise / Light / Warp"],
  [["G"], "Flight Assist on / off (off = real Newtonian drift)"],
  [["2", "3", "V"], "Chase near / chase far / cycle"],
  [["T"], "Next target (Shift+T previous)"],
  [["B"], "Brake to arrive: park in front of the target (press before the last safe moment)"],
  [["H"], "Hide / show HUD"],
  [["F"], "Fullscreen"],
  [["Shift", "F"], "Leave flight mode"],
  [["Esc"], "This menu"],
];

function PauseMenu() {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-xl border border-cyan-300/20 bg-[#05080d]/95 p-6 shadow-2xl">
        <p className="text-[10px] uppercase tracking-[0.5em] text-cyan-200/60">Flight paused</p>
        <h2 className="mt-1 text-xl font-light text-white">Vanta-class scout · controls</h2>
        <p className="mt-1 text-sm text-white/50">The real clock keeps running while you&apos;re paused: the planets don&apos;t wait.</p>
        <ul className="mt-4 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {CONTROLS.map(([keys, label]) => (
            <li key={label} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-white/60">{label}</span>
              <span className="flex shrink-0 gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button className="rounded-full" onClick={() => flightStore.set({ paused: false })}>
            Resume
          </Button>
          <Button variant="outline" className="rounded-full border-white/15" onClick={leaveFlight}>
            Leave flight mode
          </Button>
          <Button asChild variant="outline" className="rounded-full border-amber-300/40 text-amber-100">
            <Link href="/journey">Fly to Proxima Centauri: the twin paradox</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
