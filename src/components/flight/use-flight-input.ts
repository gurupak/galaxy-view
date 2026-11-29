"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { FLIGHT_BODIES, bodyPositions } from "@/lib/flight/bodies";
import { TIERS, TIER_ORDER, throttleForSpeed, type ShipInput } from "@/lib/flight/physics";
import { flight, flightStore, leaveFlight, toggleBrake } from "@/lib/flight/store";

const THROTTLE_RATE = 0.5; // per second while W/S is held
const DEAD_ZONE = 0.08; // fraction of the stick radius where the mouse does nothing

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// reused every frame (no per-frame allocation)
const input: ShipInput = { pitch: 0, yaw: 0, roll: 0, strafeX: 0, strafeY: 0, throttle: 0, boost: false, assist: true, tier: "thrusters", arrive: null };
const arriveSpec = { center: new THREE.Vector3(), standoff: 0 };

const pv = new THREE.Vector3();
/** Body whose on-screen position (or disc) is nearest the pointer, within 48 px; -1 if none. */
function pickBody(px: number, py: number): number {
  const cam = flight.camera;
  if (!cam) return -1;
  const W = window.innerWidth, H = window.innerHeight;
  const fwd = cam.getWorldDirection(new THREE.Vector3());
  let best = -1, bestD = 48;
  FLIGHT_BODIES.forEach((b, i) => {
    pv.copy(flight.apparent[i]); // where it appears (aberration bends it near light speed)
    const dist = pv.length();
    pv.multiplyScalar(1000).sub(cam.position);
    if (pv.dot(fwd) <= 0) return;
    pv.add(cam.position).project(cam);
    const x = (pv.x * 0.5 + 0.5) * W, y = (-pv.y * 0.5 + 0.5) * H;
    // apparent radius in pixels, so a click anywhere on a big nearby planet counts
    const rPx = (Math.atan(b.radiusKm / Math.max(dist, 1)) / ((cam.fov * Math.PI) / 360)) * (H / 2);
    const d = Math.max(0, Math.hypot(x - px, y - py) - rPx);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** Keyboard + mouse → flight controls. Returns a function that builds this frame's ShipInput. */
export function useFlightInput() {
  const held = useRef(new Set<string>());

  useEffect(() => {
    const h = held.current;
    const down = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const s = flightStore.get();
      if (e.repeat && !e.code.startsWith("Key") && !e.code.startsWith("Arrow") && e.code !== "Space") return;
      if (e.repeat && ["f", "z", "x", "g", "v", "t", "b", "2", "3"].includes(k)) return; // toggles fire once per press

      if (k === "escape" || k === "?" || (k === "/" && e.shiftKey)) {
        flightStore.set({ paused: !s.paused });
        e.preventDefault();
        return;
      }
      if (k === "f" && e.shiftKey) {
        leaveFlight();
        e.preventDefault();
        return;
      }
      if (k === "f") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
        return;
      }
      if (s.paused) return;

      h.add(e.code);
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();

      // taking the throttle back cancels a brake-to-arrive
      if (k === "w" || k === "s" || k === "z") flight.arrive.active = false;

      if (k === "b") toggleBrake();
      else if (k === "z") flight.throttle = 1;
      else if (k === "x") flight.throttle = 0;
      else if (k === "g") flightStore.set({ assist: !s.assist });
      else if (k === "[" || k === "]") {
        const i = TIER_ORDER.indexOf(s.tier);
        const next = TIER_ORDER[clamp(i + (k === "]" ? 1 : -1), 0, TIER_ORDER.length - 1)];
        if (next !== s.tier && TIERS[next].members && !s.member) {
          flightStore.set({ notice: "Cruise, Light and Warp unlock when you sign up (it's free)" });
          setTimeout(() => flightStore.get().notice && flightStore.set({ notice: "" }), 3500);
        } else if (next !== s.tier) {
          // keep the current speed: re-express it as a throttle setting in the new tier
          if (s.assist || TIERS[next].drive !== "accel") flight.throttle = throttleForSpeed(TIERS[next], flight.ship.vel.length());
          flightStore.set({ tier: next });
        }
      } else if (k === "2") flightStore.set({ camera: "near" });
      else if (k === "3") flightStore.set({ camera: "far" });
      else if (k === "v") flightStore.set({ camera: s.camera === "near" ? "far" : "near" });
      else if (k === "t") {
        const n = FLIGHT_BODIES.length;
        flightStore.set({ target: (s.target + (e.shiftKey ? -1 : 1) + n) % n });
        flight.arrive.active = false;
      }
    };
    const up = (e: KeyboardEvent) => h.delete(e.code);
    const blur = () => h.clear();

    // clicks on menus and buttons keep working; everything else in the flight view belongs to the ship
    const onUi = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.("button, a, input, [role=dialog]");
    let downAt: { x: number; y: number } | null = null;
    const press = (e: PointerEvent) => {
      if (onUi(e) || flightStore.get().paused) return;
      if (e.button === 2) {
        e.preventDefault();
        flight.look.active = true;
      } else if (e.button === 0 || e.button === 1) {
        if (e.button === 1) e.preventDefault(); // no autoscroll
        downAt = { x: e.clientX, y: e.clientY };
      }
    };
    const release = (e: PointerEvent) => {
      if (e.button === 2) flight.look.active = false;
      if ((e.button === 0 || e.button === 1) && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
        // click a planet, moon or the Sun (or its marker) to make it the target
        const i = pickBody(e.clientX, e.clientY);
        if (i >= 0 && i !== flightStore.get().target) {
          flightStore.set({ target: i });
          flight.arrive.active = false;
        }
      }
      downAt = null;
    };
    const noMenu = (e: MouseEvent) => {
      if (!onUi(e)) e.preventDefault(); // right button is free look, never the browser menu
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (onUi(e) && !flight.look.active) {
        // reaching for a HUD button: hold the ship steady instead of steering toward the corner
        flight.stick.x = 0;
        flight.stick.y = 0;
        return;
      }
      if (flight.look.active) {
        // free look: drag swings the camera around the ship; the stick holds still meanwhile
        flight.look.yaw -= e.movementX * 0.006;
        flight.look.pitch = clamp(flight.look.pitch - e.movementY * 0.004, -1.2, 1.2);
        return;
      }
      const r = Math.min(window.innerWidth, window.innerHeight) * 0.32;
      const x = (e.clientX - window.innerWidth / 2) / r;
      const y = (e.clientY - window.innerHeight / 2) / r;
      const mag = Math.hypot(x, y);
      const k = mag < DEAD_ZONE ? 0 : Math.min(1, (mag - DEAD_ZONE) / (1 - DEAD_ZONE)) / mag;
      flight.stick.x = clamp(x * k, -1, 1);
      flight.stick.y = clamp(y * k, -1, 1);
    };
    const leave = () => {
      flight.stick.x = 0;
      flight.stick.y = 0;
    };
    const wheel = (e: WheelEvent) => {
      if (flightStore.get().paused) return;
      const fs = flightStore.get();
      flight.throttle = clamp(flight.throttle - Math.sign(e.deltaY) * 0.04, fs.assist || TIERS[fs.tier].drive !== "accel" ? 0 : -0.5, 1);
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("contextmenu", noMenu);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("contextmenu", noMenu);
      flight.look.active = false;
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("wheel", wheel);
      h.clear();
      leave();
    };
  }, []);

  /** Read held keys and the mouse into one ShipInput. Call once per frame. */
  return function read(dt: number): ShipInput {
    const h = held.current;
    const s = flightStore.get();
    const key = (c: string) => (h.has(c) ? 1 : 0);
    if (s.paused) h.clear();

    const minThrottle = s.assist || TIERS[s.tier].drive !== "accel" ? 0 : -0.5;
    flight.throttle = clamp(flight.throttle + (key("KeyW") - key("KeyS")) * THROTTLE_RATE * dt, minThrottle, 1);
    flight.boost = h.has("ShiftLeft") || h.has("ShiftRight");

    input.pitch = clamp(-flight.stick.y + key("ArrowUp") - key("ArrowDown"), -1, 1);
    input.yaw = clamp(-flight.stick.x + key("ArrowLeft") - key("ArrowRight"), -1, 1);
    input.roll = key("KeyQ") - key("KeyE");
    input.strafeX = key("KeyD") - key("KeyA");
    input.strafeY = key("Space") - key("KeyC");
    input.throttle = flight.throttle;
    input.boost = flight.boost;
    input.assist = s.assist;
    input.tier = s.tier;
    if (flight.arrive.active && flight.arrive.target >= 0) {
      arriveSpec.center.copy(bodyPositions[flight.arrive.target]);
      arriveSpec.standoff = flight.arrive.standoff;
      input.arrive = arriveSpec;
    } else input.arrive = null;
    return input;
  };
}
