"use client";

import * as THREE from "three";

// ---------- deterministic noise helpers ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D value noise that wraps horizontally (period in grid cells = px). */
function makeNoise(seed: number, px: number, py: number) {
  const r = rng(seed);
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = s(x - xi), yf = s(y - yi);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = g[y0 * px + x0], b = g[y0 * px + x1], c = g[y1 * px + x0], d = g[y1 * px + x1];
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

/** fbm over u,v ∈ [0,1], wrapping in u. fx/fy are base frequencies (integers). */
function makeFbm(seed: number, fx: number, fy: number, octaves = 5) {
  const layers = Array.from({ length: octaves }, (_, o) =>
    makeNoise(seed + o * 101, fx * 2 ** o, fy * 2 ** o)
  );
  return (u: number, v: number) => {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += layers[o](u * fx * 2 ** o, v * fy * 2 ** o) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return { c, ctx, img: ctx.createImageData(w, h) };
}

const hex = (h: string) => new THREE.Color(h);
function lerpPalette(pal: THREE.Color[], t: number, out: THREE.Color) {
  t = Math.min(0.9999, Math.max(0, t)) * (pal.length - 1);
  const i = Math.floor(t);
  return out.copy(pal[i]).lerp(pal[i + 1], t - i);
}

function toTexture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// ---------- dust disc ----------
/** Streaky, swirling dust strip. x = angle (wraps), y = radius across the ring. */
export function dustStripTexture(seed: number) {
  const W = 1024, H = 128;
  const { c, ctx, img } = canvas(W, H);
  const broad = makeFbm(seed, 5, 2, 4);
  const lanes = makeFbm(seed + 7, 2, 9, 5);
  const fine = makeFbm(seed + 13, 24, 40, 3);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const edge = Math.sin(Math.PI * v) ** 1.4; // soft edges so rings blend
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // shear lanes with a slow angular term so they read as a spiral swirl
      const lane = lanes(u, v + (broad(u, v) - 0.5) * 0.9);
      const b = broad(u, v);
      const f = fine(u, v);
      let a = (0.25 + 1.1 * Math.max(0, lane - 0.32)) * (0.55 + 0.9 * b) * (0.8 + 0.4 * f);
      a = Math.min(1, a) * edge;
      const lum = 0.75 + 0.35 * lane;
      const i = (y * W + x) * 4;
      img.data[i] = 255 * Math.min(1, lum);
      img.data[i + 1] = 255 * Math.min(1, lum * 0.96);
      img.data[i + 2] = 255 * Math.min(1, lum * 0.9);
      img.data[i + 3] = 255 * a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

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
export function sunTexture() {
  const W = 1024, H = 512;
  const { c, ctx, img } = canvas(W, H);
  const gran = makeFbm(3, 32, 16, 5);
  const big = makeFbm(9, 6, 3, 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const n = gran(u, v) * 0.6 + big(u, v) * 0.4;
    const i = (y * W + x) * 4;
    img.data[i] = 255;
    img.data[i + 1] = 190 + 65 * n;
    img.data[i + 2] = 110 + 120 * n;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

// ---------- planets ----------
export function planetTexture(kind: "rocky" | "earth" | "gas" | "ice", palette: string[], seed: number) {
  const W = 1024, H = 512;
  const { c, ctx, img } = canvas(W, H);
  const pal = palette.map(hex);
  const col = new THREE.Color();
  const n1 = makeFbm(seed, 8, 4, 6);
  const n2 = makeFbm(seed + 31, 3, 24, 5);
  const n3 = makeFbm(seed + 77, 16, 8, 4);

  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const lat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      if (kind === "gas" || kind === "ice") {
        const warp = (n1(u, v) - 0.5) * (kind === "gas" ? 0.08 : 0.03);
        const band = n2(u * 0.3, v + warp);
        const stripes = 0.5 + 0.5 * Math.sin((v + warp) * Math.PI * (kind === "gas" ? 22 : 10));
        let t = band * 0.6 + stripes * 0.4;
        if (kind === "ice") t = 0.35 + t * 0.4;
        lerpPalette(pal, t, col);
        // Jupiter-like storm spot
        if (seed === 5) {
          const dx = (u - 0.62) * 2.2, dy = (v - 0.64) * 6;
          const d = dx * dx + dy * dy;
          if (d < 1) col.lerp(hex("#b5502e"), (1 - d) * 0.85);
        }
      } else if (kind === "earth") {
        const land = n1(u, v) + (n3(u, v) - 0.5) * 0.3;
        if (land > 0.53) {
          lerpPalette([hex("#3b6e2f"), hex("#7a6a3d"), hex("#a68d5b")], (land - 0.53) * 4 + lat * 0.3, col);
        } else {
          col.copy(hex("#123d78")).lerp(hex("#2763a8"), Math.max(0, land - 0.3) * 3);
        }
        if (lat > 0.82) col.lerp(hex("#f2f6f8"), Math.min(1, (lat - 0.82) * 8));
        const cloud = n2(u * 2, v * 0.6 + n3(u, v) * 0.2);
        if (cloud > 0.55) col.lerp(hex("#ffffff"), Math.min(0.85, (cloud - 0.55) * 3.5));
      } else {
        const t = n1(u, v) * 0.7 + n3(u, v) * 0.3;
        lerpPalette(pal, t, col);
        // craters / dark patches
        const cr = n3(u * 2, v * 2);
        if (cr > 0.68) col.multiplyScalar(0.8);
      }
      const i = (y * W + x) * 4;
      img.data[i] = col.r * 255;
      img.data[i + 1] = col.g * 255;
      img.data[i + 2] = col.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

/** Saturn-style ring: x = radial position. */
export function ringTexture(palette: string[], seed: number) {
  const W = 512, H = 8;
  const { c, ctx, img } = canvas(W, H);
  const pal = palette.map(hex);
  const col = new THREE.Color();
  const n = makeFbm(seed, 40, 1, 5);
  for (let x = 0; x < W; x++) {
    const u = x / (W - 1);
    const t = n(u, 0);
    lerpPalette(pal, t, col);
    let a = 0.25 + t * 0.85;
    if (u > 0.62 && u < 0.67) a *= 0.12; // Cassini-like gap
    a *= Math.min(1, u * 8) * Math.min(1, (1 - u) * 10);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      img.data[i] = col.r * 255;
      img.data[i + 1] = col.g * 255;
      img.data[i + 2] = col.b * 255;
      img.data[i + 3] = Math.min(1, a) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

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
export function milkyWayTexture() {
  const NW = 1024, NH = 512;
  const neb = canvas(NW, NH);
  const n1 = makeFbm(501, 6, 3, 6);
  const n2 = makeFbm(733, 12, 6, 5);
  const n3 = makeFbm(911, 24, 12, 4);
  const core = new THREE.Color("#d9d0c4"), edge = new THREE.Color("#7a88ad"), c = new THREE.Color();
  for (let y = 0; y < NH; y++) {
    const v = y / (NH - 1);
    for (let x = 0; x < NW; x++) {
      const u = x / NW;
      const warp = (n1(u, v) - 0.5) * 0.12;
      const dv = (v - 0.5 + warp) / 0.11;
      const band = Math.exp(-dv * dv);
      const bulge = Math.exp(-(((u - 0.5) / 0.12) ** 2)) * Math.exp(-((dv / 1.6) ** 2)) * 0.6;
      let b = (band * (0.35 + 0.9 * n2(u, v)) + bulge) * 0.55;
      // dark dust lanes through the middle of the band
      const lane = n3(u, v + warp * 0.5);
      b *= 1 - Math.max(0, Math.min(1, (lane - 0.48) * 4)) * 0.75 * band;
      const haze = 0.018 + 0.02 * n1(u * 2, v);
      c.copy(edge).lerp(core, Math.min(1, band * 0.8 + bulge));
      const i = (y * NW + x) * 4;
      neb.img.data[i] = Math.min(255, (c.r * b + haze * 0.55) * 255);
      neb.img.data[i + 1] = Math.min(255, (c.g * b + haze * 0.6) * 255);
      neb.img.data[i + 2] = Math.min(255, (c.b * b + haze * 0.9) * 255);
      neb.img.data[i + 3] = 255;
    }
  }
  neb.ctx.putImageData(neb.img, 0, 0);

  const out = neb;
  const t = new THREE.CanvasTexture(out.c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
