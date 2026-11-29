"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  GC_POS,
  GUEST_LOG_MAX,
  LG_CENTRE,
  LOG_MAX,
  LOG_MIN,
  STOPS,
  cosmosStore,
  galVecToScene,
  handoff,
  leaveCosmos,
  smooth,
} from "@/lib/cosmos";
import { advanceSim, viewStore } from "@/lib/store";
import { cview } from "./view";

/*
 * The cosmic camera. Drag to orbit, scroll to zoom (one wheel notch ≈ ×1.3 in distance),
 * keyboard + / − and arrows, 1–6 for the stops. As you zoom out:
 *   - the orbit frame turns from the ecliptic (the planets' plane) to the galactic plane,
 *   - the target slides from the Sun to Sagittarius A*, then to the Local Group's centre.
 * Zooming in past the start hands back to the Solar System view.
 */

const Q_ECL = new THREE.Quaternion();
const Q_GAL = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(galVecToScene(1, 0, 0), galVecToScene(0, 0, 1), galVecToScene(0, -1, 0))
);

function targetFor(logD: number, out: THREE.Vector3) {
  out.set(0, 0, 0).lerp(GC_POS, smooth(3.75, 4.7, logD));
  return out.lerp(LG_CENTRE, smooth(5.6, 6.35, logD));
}

export function CosmicRig({ member }: { member: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const st = useRef({
    logD: LOG_MIN,
    goal: LOG_MIN + 0.3,
    theta: 0,
    phi: 1,
    goalTheta: 0,
    goalPhi: 1,
    lastPublish: 0,
    held: new Set<string>(),
    gated: false,
  });
  const q = useRef(new THREE.Quaternion());
  const sph = useRef(new THREE.Spherical());
  const dir = useRef(new THREE.Vector3());

  // start where the Solar System camera handed over
  useEffect(() => {
    const s = st.current;
    sph.current.setFromVector3(handoff.dir);
    s.theta = s.goalTheta = sph.current.theta;
    s.phi = s.goalPhi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.current.phi));
  }, []);

  const clampGoal = (g: number) => {
    const s = st.current;
    const max = member ? LOG_MAX : GUEST_LOG_MAX;
    if (g > max) {
      if (!member && !s.gated) {
        s.gated = true;
        cosmosStore.set({ gateOpen: true });
      }
      return max;
    }
    return g;
  };

  // react to entering, leaving and stop requests
  useEffect(() => {
    // first run: treat the current state as a fresh hand-over (the canvas mounts after the request)
    let prev: ReturnType<typeof cosmosStore.get> = { ...cosmosStore.get(), mode: "solar", flyNonce: -1 };
    const apply = () => {
      const c = cosmosStore.get();
      const s = st.current;
      if (c.mode === "entering" && prev.mode !== "entering") {
        // fresh hand-over: restart at the Solar System's edge, facing the same way
        s.logD = LOG_MIN;
        sph.current.setFromVector3(handoff.dir);
        s.theta = s.goalTheta = sph.current.theta;
        s.phi = s.goalPhi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.current.phi));
        s.goal = LOG_MIN + 0.3;
        s.gated = false;
      }
      if (c.flyNonce !== prev.flyNonce && c.flyTo && c.mode !== "leaving") {
        if (c.flyTo.key === "solar") leaveCosmos();
        else {
          s.goal = clampGoal(c.flyTo.logD);
          if (c.flyTo.tilt !== undefined) s.goalPhi = c.flyTo.tilt;
        }
      }
      prev = c;
    };
    apply();
    return cosmosStore.subscribe(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member]);

  // mouse / touch: drag to orbit, wheel to zoom
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      if (cosmosStore.get().mode !== "cosmos" && cosmosStore.get().mode !== "entering") return;
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const s = st.current;
      s.goalTheta -= (e.clientX - drag.x) * 0.005;
      s.goalPhi = Math.min(Math.PI - 0.05, Math.max(0.05, s.goalPhi - (e.clientY - drag.y) * 0.005));
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => {
      drag = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const mode = cosmosStore.get().mode;
      if (mode !== "cosmos" && mode !== "entering") return;
      const s = st.current;
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      s.goal = clampGoal(s.goal + Math.max(-120, Math.min(120, px)) * 0.0011);
      if (s.goal < LOG_MIN - 0.04) {
        s.goal = LOG_MIN;
        handoff.returnDir = dir.current.clone();
        leaveCosmos();
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, member]);

  // keyboard (only while the cosmic view is active)
  useEffect(() => {
    const keys = new Set(["+", "=", "-", "_", "arrowleft", "arrowright", "arrowup", "arrowdown", "w", "s"]);
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || viewStore.get().helpOpen) return;
      if (cosmosStore.get().mode !== "cosmos") return;
      const k = e.key.toLowerCase();
      if (keys.has(k)) {
        st.current.held.add(k);
        e.preventDefault();
      } else if (/^[1-6]$/.test(k)) {
        const stop = STOPS[Number(k) - 1];
        cosmosStore.set((c) => ({ flyTo: stop, flyNonce: c.flyNonce + 1 }));
      } else if (k === "g" || k === "r") {
        handoff.returnDir = dir.current.clone();
        leaveCosmos();
      }
    };
    const up = (e: KeyboardEvent) => st.current.held.delete(e.key.toLowerCase());
    const blur = () => st.current.held.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = st.current;
    const mode = cosmosStore.get().mode;
    // the Solar System canvas is asleep while we're fully out here, so keep the clock running
    if (mode === "cosmos") advanceSim(dt);

    const h = s.held;
    if (h.size) {
      if (h.has("+") || h.has("=") || h.has("w")) s.goal = Math.max(LOG_MIN - 0.05, s.goal - 1.2 * dt);
      if (h.has("-") || h.has("_") || h.has("s")) s.goal = clampGoal(s.goal + 1.2 * dt);
      if (h.has("arrowleft")) s.goalTheta += 1.2 * dt;
      if (h.has("arrowright")) s.goalTheta -= 1.2 * dt;
      if (h.has("arrowup")) s.goalPhi = Math.max(0.05, s.goalPhi - 0.8 * dt);
      if (h.has("arrowdown")) s.goalPhi = Math.min(Math.PI - 0.05, s.goalPhi + 0.8 * dt);
      if (s.goal < LOG_MIN - 0.04) {
        s.goal = LOG_MIN;
        handoff.returnDir = dir.current.clone();
        leaveCosmos();
      }
    }

    // ease toward the goals (long flights move fast at first, then settle)
    const k = 1 - Math.exp(-dt * 2.4);
    s.logD += (s.goal - s.logD) * k;
    s.theta += (s.goalTheta - s.theta) * (1 - Math.exp(-dt * 6));
    s.phi += (s.goalPhi - s.phi) * (1 - Math.exp(-dt * (Math.abs(s.goalPhi - s.phi) > 0.2 ? 2 : 6)));

    // orbit frame: ecliptic near the Sun → galactic plane by a few thousand light years
    q.current.slerpQuaternions(Q_ECL, Q_GAL, smooth(1.4, 3.7, s.logD));
    dir.current.setFromSphericalCoords(1, s.phi, s.theta).applyQuaternion(q.current);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q.current);

    cview.logD = s.logD;
    cview.D = Math.pow(10, s.logD);
    targetFor(s.logD, cview.target);
    cview.camLy.copy(dir.current).multiplyScalar(cview.D).add(cview.target);
    cview.heightPx = size.height;
    cview.fov = camera.fov;

    camera.position.copy(dir.current);
    camera.up.copy(up);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // wall clock, not state.clock: R3F resets its clock whenever frameloop changes
    const now = performance.now() / 1000;
    if (now - s.lastPublish > 0.1) {
      s.lastPublish = now;
      if (Math.abs(cosmosStore.get().logD - s.logD) > 0.003) cosmosStore.set({ logD: s.logD, camFromSun: cview.camLy.length() });
    }
  }, -1);

  return null;
}
