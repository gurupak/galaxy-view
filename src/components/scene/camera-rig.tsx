"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import * as THREE from "three";
import { PLANETS } from "@/lib/solar-data";
import { moonViewDistance } from "./moons";
import { goToNow, sim, stepSpeed, viewStore } from "@/lib/store";
import { enterFlight } from "@/lib/flight/store";
import { STOPS, cosmosStore, enterCosmos, handoff } from "@/lib/cosmos";

// Opening shot: low, grazing angle with the Sun on the left edge.
export const OPENING = {
  position: new THREE.Vector3(27, 9.5, 44),
  target: new THREE.Vector3(27, 0, -4),
};
// High, angled view over the Sun (second reference).
export const TOP = {
  position: new THREE.Vector3(-6, 78, 52),
  target: new THREE.Vector3(2, 0, 4),
};
const INTRO_FROM = new THREE.Vector3(70, 26, 70);

const MAX_DISTANCE = 400;
const atEdge = (c: CameraControls) => c.distance >= MAX_DISTANCE * 0.97;

const MOVE_KEYS = new Set(["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "+", "=", "-", "_"]);

export function CameraRig({ mode = "explore" }: { mode?: "explore" | "splash" }) {
  const splash = mode === "splash";
  const controls = useRef<CameraControls>(null);
  const held = useRef(new Set<string>());
  const lastInput = useRef(0);
  const swayPrev = useRef(0);
  const tmp = useRef(new THREE.Vector3());
  const tmpTarget = useRef(new THREE.Vector3());

  // cinematic intro: drift in from far away to the opening composition
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.setLookAt(INTRO_FROM.x, INTRO_FROM.y, INTRO_FROM.z, OPENING.target.x, OPENING.target.y, OPENING.target.z, false);
    c.smoothTime = 2.2;
    c.setLookAt(OPENING.position.x, OPENING.position.y, OPENING.position.z, OPENING.target.x, OPENING.target.y, OPENING.target.z, true).then(() => {
      if (controls.current) controls.current.smoothTime = 0.45;
    });
  }, []);

  // react to store-driven actions (reset, focus changes)
  useEffect(() => {
    let prev = viewStore.get();
    return viewStore.subscribe(() => {
      const s = viewStore.get();
      const c = controls.current;
      if (!c) return;
      if (s.resetNonce !== prev.resetNonce) {
        c.setLookAt(OPENING.position.x, OPENING.position.y, OPENING.position.z, OPENING.target.x, OPENING.target.y, OPENING.target.z, true);
      }
      if (s.topNonce !== prev.topNonce) {
        c.setLookAt(TOP.position.x, TOP.position.y, TOP.position.z, TOP.target.x, TOP.target.y, TOP.target.z, true);
      }
      if (s.focusMoon !== prev.focusMoon && s.focusMoon !== null) {
        const g = sim.moons.get(s.focusMoon);
        if (g) {
          const p = g.getWorldPosition(new THREE.Vector3());
          const dist = moonViewDistance(g.userData.radius ?? 0.05);
          const dir = c.camera.position.clone().sub(p).setY(0).normalize();
          const cam = p.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, dist * 0.3, 0));
          c.setLookAt(cam.x, cam.y, cam.z, p.x, p.y, p.z, true);
        }
      } else if (s.focus !== prev.focus && s.focus !== null && s.focusMoon === null) {
        const body = s.focus === -1 ? null : sim.bodies.get(s.focus);
        const p = s.focus === -1 ? new THREE.Vector3(0, 1, 0) : body?.getWorldPosition(new THREE.Vector3());
        if (p) {
          const dist = s.focus === -1 ? 24 : Math.max(PLANETS[s.focus].radius * 7, 3.2);
          // approach from the camera's current side, slightly above
          const dir = c.camera.position.clone().sub(p).setY(0).normalize();
          const cam = p.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, dist * 0.28, 0));
          c.setLookAt(cam.x, cam.y, cam.z, p.x, p.y, p.z, true);
        }
      }
      prev = s;
    });
  }, []);

  // keyboard
  useEffect(() => {
    if (splash) return;
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const s = viewStore.get();
      lastInput.current = performance.now();

      if (k === "?" || (k === "/" && e.shiftKey)) {
        viewStore.set({ helpOpen: !s.helpOpen });
        e.preventDefault();
        return;
      }
      if (s.helpOpen) return; // dialog handles Esc itself
      if (cosmosStore.get().mode !== "solar") return; // the zoom-out view has its own keys
      if (k === "g") {
        enterCosmos(STOPS[3]); // fly out to the nearest stars
        return;
      }

      if (MOVE_KEYS.has(k)) {
        held.current.add(k);
        if ((s.focus !== null || s.focusMoon !== null) && "wasdqe".includes(k)) viewStore.set({ focus: null });
        e.preventDefault();
        return;
      }
      if (k === " ") {
        viewStore.set({ paused: !s.paused });
        e.preventDefault();
      } else if (/^[0-8]$/.test(k)) {
        viewStore.set({ focus: k === "0" ? -1 : Number(k) - 1 });
      } else if (k === "escape") {
        viewStore.set({ focus: null });
      } else if (k === "r") {
        viewStore.set((v) => ({ focus: null, resetNonce: v.resetNonce + 1 }));
      } else if (k === "t") {
        viewStore.set((v) => ({ focus: null, topNonce: v.topNonce + 1 }));
      } else if (k === "[" || k === "]") {
        viewStore.set({ timeScale: stepSpeed(s.timeScale, k === "]" ? 1 : -1) });
      } else if (k === "\\") {
        viewStore.set({ timeScale: 1 });
      } else if (k === "n") {
        goToNow();
      } else if (k === "c") {
        viewStore.set({ cinematic: !s.cinematic });
      } else if (k === "h") {
        viewStore.set({ uiHidden: !s.uiHidden });
      } else if (k === "f" && e.shiftKey) {
        enterFlight();
      } else if (k === "f") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
      }
    };
    const up = (e: KeyboardEvent) => held.current.delete(e.key.toLowerCase());
    const blur = () => held.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [splash]);

  // scrolling out past the Solar System's edge starts the zoom to the stars
  useEffect(() => {
    if (splash) return;
    const wheel = (e: WheelEvent) => {
      const c = controls.current;
      if (!c || e.deltaY <= 0 || cosmosStore.get().mode !== "solar" || viewStore.get().helpOpen) return;
      if (atEdge(c)) enterCosmos();
    };
    window.addEventListener("wheel", wheel, { passive: true });
    return () => window.removeEventListener("wheel", wheel);
  }, [splash]);

  // coming back from the zoom out: appear at the edge, looking the same way, and ease in
  useEffect(() => {
    if (splash) return;
    let prev = cosmosStore.get().mode;
    return cosmosStore.subscribe(() => {
      const mode = cosmosStore.get().mode;
      const c = controls.current;
      if (c && mode === "leaving" && prev !== "leaving") {
        viewStore.set({ focus: null });
        const t = c.getTarget(new THREE.Vector3());
        const d = (handoff.returnDir ?? handoff.dir).clone().normalize();
        const from = t.clone().addScaledVector(d, MAX_DISTANCE * 0.98);
        c.setLookAt(from.x, from.y, from.z, t.x, t.y, t.z, false);
        const to = t.clone().addScaledVector(d, MAX_DISTANCE * 0.55);
        c.setLookAt(to.x, to.y, to.z, t.x, t.y, t.z, true);
        handoff.returnDir = null;
      }
      prev = mode;
    });
  }, [splash]);

  useFrame((state, dt) => {
    const c = controls.current;
    if (!c) return;
    const s = viewStore.get();
    const h = held.current;
    dt = Math.min(dt, 0.05);

    // splash: a slow, endless glide along the planet row (no user control)
    if (splash) {
      const t = state.clock.elapsedTime;
      if (t < 3.5) return; // let the fly-in finish
      const u = (t - 3.5) * 0.035;
      const sway = Math.sin(u);
      c.setLookAt(
        OPENING.position.x + sway * 9,
        OPENING.position.y + Math.sin(u * 0.7) * 1.4,
        OPENING.position.z + Math.cos(u * 0.8) * 3,
        OPENING.target.x + sway * 6,
        OPENING.target.y,
        OPENING.target.z,
        true
      );
      sim.topBlend = 0;
      return;
    }

    if (h.size) {
      const dist = c.distance;
      const move = Math.max(4, dist * 0.9) * dt;
      if (h.has("w")) c.forward(move, true);
      if (h.has("s")) c.forward(-move, true);
      if (h.has("a")) c.truck(-move, 0, true);
      if (h.has("d")) c.truck(move, 0, true);
      if (h.has("q")) c.elevate(-move, true);
      if (h.has("e")) c.elevate(move, true);
      const rot = 1.2 * dt;
      if (h.has("arrowleft")) c.rotate(rot, 0, true);
      if (h.has("arrowright")) c.rotate(-rot, 0, true);
      if (h.has("arrowup")) c.rotate(0, rot * 0.6, true);
      if (h.has("arrowdown")) c.rotate(0, -rot * 0.6, true);
      if (h.has("+") || h.has("=")) c.dolly(dist * 1.4 * dt, true);
      if (h.has("-") || h.has("_")) {
        if (atEdge(c) && cosmosStore.get().mode === "solar") enterCosmos();
        c.dolly(-dist * 1.4 * dt, true);
      }
    }

    // follow a focused body as it orbits
    if (s.focusMoon !== null || (s.focus !== null && s.focus >= 0)) {
      const body = s.focusMoon !== null ? sim.moons.get(s.focusMoon) : sim.bodies.get(s.focus!);
      if (body) {
        body.getWorldPosition(tmp.current);
        c.moveTo(tmp.current.x, tmp.current.y, tmp.current.z, true);
      }
    }

    // how far above the disc we are: blends grazing look (0) → top-down look (1)
    c.getTarget(tmpTarget.current);
    const camPos = c.camera.position;
    // hand-over data for the zoom out
    handoff.dir.copy(camPos).sub(tmpTarget.current).normalize();
    handoff.solarDist = c.distance;
    const elev = (camPos.y - tmpTarget.current.y) / Math.max(0.001, camPos.distanceTo(tmpTarget.current));
    const x = Math.min(1, Math.max(0, (elev - 0.3) / 0.45));
    sim.topBlend = x * x * (3 - 2 * x);

    // gentle cinematic sway when idle
    const idle = performance.now() - lastInput.current > 6000 && !c.active;
    const t = state.clock.elapsedTime;
    const sway = s.cinematic && idle && s.focus === null ? Math.sin(t * 0.05) * 0.08 : swayPrev.current * 0.98;
    c.rotate(sway - swayPrev.current, 0, false);
    swayPrev.current = sway;
  });

  return (
    <CameraControls
      ref={controls}
      makeDefault
      enabled={!splash}
      minDistance={1.2}
      maxDistance={MAX_DISTANCE}
      dollyToCursor
      draggingSmoothTime={0.12}
      onStart={() => {
        lastInput.current = performance.now();
      }}
    />
  );
}
