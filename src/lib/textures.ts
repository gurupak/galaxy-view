"use client";

import * as THREE from "three";
import type { Pixels } from "./texture-gen";
export { rng } from "./texture-gen";

// ---------- deterministic noise helpers ----------



function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return { c, ctx, img: ctx.createImageData(w, h) };
}



// ---------- dust disc ----------

// ---------- glow sprite ----------
export function radialGlowTexture(stops: [number, string][], size = 512) {
  const { c, ctx } = canvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function dotTexture() {
  return radialGlowTexture([
    [0, "rgba(255,255,255,1)"],
    [0.35, "rgba(255,255,255,0.8)"],
    [1, "rgba(255,255,255,0)"],
  ], 64);
}

// ---------- sun ----------

// ---------- planets ----------


/** RingGeometry with polar UVs (u = angle 0..1, v = inner→outer). */
export function polarRingGeometry(inner: number, outer: number, segments = 256, radial = 1, swapUV = false) {
  const g = new THREE.RingGeometry(inner, outer, segments, radial);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const r = Math.hypot(x, y);
    const a = (i % (segments + 1)) / segments; // vertex order: rows of segments+1, avoids the seam
    const v = (r - inner) / (outer - inner);
    if (swapUV) uv.setXY(i, v, a);
    else uv.setXY(i, a, v);
  }
  return g;
}

// ---------- Milky Way sky ----------

/** Upload generated pixels directly (used for small textures that aren't worth baking). */
export function pixelsToTexture(p: Pixels) {
  const t = new THREE.DataTexture(p.data, p.width, p.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = true;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Baked texture URLs (see scripts/bake-textures.ts). */
// Real imagery: Solar System Scope (CC BY 4.0), see scripts/fetch-real-textures.mts.
// Dust strips are procedural and baked (scripts/bake-textures.mts).
export const TEX = {
  sun: "/textures/real/sun.webp",
  moon: "/textures/real/moon.webp",
  milkyWay: "/textures/real/milky-way.webp",
  earthClouds: "/textures/real/earth-clouds.webp",
  saturnRing: "/textures/real/saturn-ring.webp",
  dust: (i: number) => `/textures/dust-${i}.webp`,
  planet: (key: string) => `/textures/real/${key}.webp`,
};
export const DUST_TEXTURE_COUNT = 6;

/** Apply the settings every baked colour texture needs. */
export function prepColorTexture(t: THREE.Texture) {
  if (t.userData.prepped) return t; // textures are cached and shared; only set up once
  t.userData.prepped = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
