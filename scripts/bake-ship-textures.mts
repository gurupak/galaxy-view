// Bakes the Vanta-class scout's hull textures (original, procedural, so we own them outright).
// One tile covers 6 m x 6 m of hull. Outputs PBR maps the ship material uses:
//   hull-albedo.webp  colour: graphite armour plates, darker seams, light edge wear, grime streaks, markings
//   hull-normal.webp  surface relief: recessed seams, bevelled plate edges, rivets, vent slots, hatches
//   hull-orm.webp     R = ambient occlusion, G = roughness, B = metalness
// Run with: npm run bake:ship (only needed after changing this file)
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const N = 2048; // pixels per 6 m tile (~3.4 px per cm)
const OUT = new URL("../public/textures/ship/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// ---------- deterministic random + tileable noise ----------
let seed = 20261129;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const range = (a: number, b: number) => a + (b - a) * rnd();

function valueNoise(period: number, s: number) {
  const g = new Float32Array(period * period);
  let k = s;
  for (let i = 0; i < g.length; i++) {
    k = (k * 1664525 + 1013904223) >>> 0;
    g[i] = k / 4294967296;
  }
  return (x: number, y: number) => {
    // x, y in tile units 0..1, wraps
    const fx = (((x % 1) + 1) % 1) * period, fy = (((y % 1) + 1) % 1) * period;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number) => g[((j % period) * period) + (i % period)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
const octaves = [valueNoise(8, 11), valueNoise(16, 23), valueNoise(32, 37), valueNoise(64, 41), valueNoise(128, 53)];
const fbm = (x: number, y: number) => octaves.reduce((s, f, i) => s + f(x, y) / 2 ** (i + 1), 0) / 0.97;
const streakNoise = valueNoise(64, 71);

// ---------- layers ----------
const height = new Float32Array(N * N).fill(0.5);
const rough = new Float32Array(N * N).fill(0.5);
const metal = new Float32Array(N * N).fill(0.78);
const ao = new Float32Array(N * N).fill(1);
const albedo = new Float32Array(N * N * 3);
const tint = new Float32Array(N * N * 3); // per-plate base colour before wear/grime
const edgeDist = new Float32Array(N * N).fill(99); // px to nearest plate edge (for wear)

const idx = (x: number, y: number) => (((y % N) + N) % N) * N + (((x % N) + N) % N);

type Rect = { x: number; y: number; w: number; h: number };
const plates: Rect[] = [];
function split(r: Rect, depth: number) {
  const min = depth < 2 ? 900 : range(170, 520);
  if ((r.w < min && r.h < min) || depth > 6) {
    plates.push(r);
    return;
  }
  const vertical = r.w > r.h ? rnd() < 0.8 : rnd() < 0.2;
  const t = range(0.3, 0.7);
  // snap to 8 px so seams line up like real panel lines
  if (vertical) {
    const cut = Math.round((r.w * t) / 8) * 8;
    split({ x: r.x, y: r.y, w: cut, h: r.h }, depth + 1);
    split({ x: r.x + cut, y: r.y, w: r.w - cut, h: r.h }, depth + 1);
  } else {
    const cut = Math.round((r.h * t) / 8) * 8;
    split({ x: r.x, y: r.y, w: r.w, h: cut }, depth + 1);
    split({ x: r.x, y: r.y + cut, w: r.w, h: r.h - cut }, depth + 1);
  }
}
split({ x: 0, y: 0, w: N, h: N }, 0);

const SEAM = 3; // groove half-width, px
const BEVEL = 10;

for (const p of plates) {
  // plate character: armour tone, slight raise or recess, its own roughness
  const shade = range(0.88, 1.12);
  const warm = range(-0.02, 0.02);
  const raise = rnd() < 0.25 ? range(-0.06, -0.02) : range(0, 0.05);
  const r0 = range(0.42, 0.62);
  const base = [0.215 * shade + warm, 0.225 * shade, 0.24 * shade - warm];
  for (let y = p.y; y < p.y + p.h; y++) {
    for (let x = p.x; x < p.x + p.w; x++) {
      const e = Math.min(x - p.x, p.x + p.w - 1 - x, y - p.y, p.y + p.h - 1 - y);
      const i = idx(x, y);
      edgeDist[i] = e;
      tint[i * 3] = base[0];
      tint[i * 3 + 1] = base[1];
      tint[i * 3 + 2] = base[2];
      rough[i] = r0;
      if (e < SEAM) {
        height[i] = 0.18;
        ao[i] = 0.45;
        metal[i] = 0.55;
        rough[i] = 0.75;
        tint[i * 3] = tint[i * 3 + 1] = tint[i * 3 + 2] = 0.09;
      } else if (e < BEVEL) {
        const t = (e - SEAM) / (BEVEL - SEAM);
        height[i] = 0.42 + (0.5 + raise - 0.42) * Math.sin((t * Math.PI) / 2);
        ao[i] = 0.75 + 0.25 * t;
      } else {
        height[i] = 0.5 + raise;
      }
    }
  }
}

function disc(cx: number, cy: number, r: number, h: number, col: number | null, ro?: number) {
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > r) continue;
      const i = idx(x, y);
      const dome = Math.sqrt(1 - (d / r) ** 2);
      height[i] += h * dome;
      if (col !== null) tint[i * 3] = tint[i * 3 + 1] = tint[i * 3 + 2] = col;
      if (ro !== undefined) rough[i] = ro;
    }
}
function box(x0: number, y0: number, w: number, h: number, dh: number, col: number | null, ro?: number, aoV?: number) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const i = idx(x, y);
      height[i] += dh;
      if (col !== null) tint[i * 3] = tint[i * 3 + 1] = tint[i * 3 + 2] = col;
      if (ro !== undefined) rough[i] = ro;
      if (aoV !== undefined) ao[i] = Math.min(ao[i], aoV);
    }
}

for (const p of plates) {
  const inner = { x: p.x + BEVEL + 6, y: p.y + BEVEL + 6, w: p.w - 2 * (BEVEL + 6), h: p.h - 2 * (BEVEL + 6) };
  if (inner.w < 40 || inner.h < 40) continue;
  // rivets along the long edges of many plates
  if (rnd() < 0.7) {
    const step = Math.round(range(34, 52));
    const off = BEVEL + 7;
    for (let x = p.x + off; x < p.x + p.w - off; x += step) {
      disc(x, p.y + off, 3.2, 0.12, 0.3, 0.35);
      disc(x, p.y + p.h - off, 3.2, 0.12, 0.3, 0.35);
    }
    if (rnd() < 0.5)
      for (let y = p.y + off + step; y < p.y + p.h - off; y += step) {
        disc(p.x + off, y, 3.2, 0.12, 0.3, 0.35);
        disc(p.x + p.w - off, y, 3.2, 0.12, 0.3, 0.35);
      }
  }
  const roll = rnd();
  if (roll < 0.16 && inner.w > 120 && inner.h > 90) {
    // vent grille: parallel recessed slots
    const vw = Math.min(inner.w * 0.6, 260), vh = Math.min(inner.h * 0.5, 160);
    const vx = Math.round(inner.x + range(0, inner.w - vw)), vy = Math.round(inner.y + range(0, inner.h - vh));
    box(vx - 4, vy - 4, Math.round(vw) + 8, Math.round(vh) + 8, -0.05, 0.12, 0.7, 0.7);
    const horizontal = vw > vh;
    for (let k = 0; k < (horizontal ? vh : vw); k += 12) {
      if (horizontal) box(vx, vy + k, Math.round(vw), 6, -0.12, 0.05, 0.85, 0.35);
      else box(vx + k, vy, 6, Math.round(vh), -0.12, 0.05, 0.85, 0.35);
    }
  } else if (roll < 0.3 && inner.w > 110 && inner.h > 110) {
    // access hatch: inset panel with a recessed outline and two latches
    const hw = Math.round(Math.min(inner.w * 0.55, 240)), hh = Math.round(Math.min(inner.h * 0.55, 200));
    const hx = Math.round(inner.x + (inner.w - hw) / 2), hy = Math.round(inner.y + (inner.h - hh) / 2);
    box(hx, hy, hw, 3, -0.2, 0.08, 0.8, 0.5);
    box(hx, hy + hh - 3, hw, 3, -0.2, 0.08, 0.8, 0.5);
    box(hx, hy, 3, hh, -0.2, 0.08, 0.8, 0.5);
    box(hx + hw - 3, hy, 3, hh, -0.2, 0.08, 0.8, 0.5);
    box(hx + 12, hy + hh / 2 - 6, 18, 12, 0.08, 0.32, 0.4);
    box(hx + hw - 30, hy + hh / 2 - 6, 18, 12, 0.08, 0.32, 0.4);
  } else if (roll < 0.38 && inner.w > 80 && inner.h > 80) {
    // circular port / sensor plug
    const r = Math.min(inner.w, inner.h) * range(0.15, 0.28);
    const cx = inner.x + inner.w / 2, cy = inner.y + inner.h / 2;
    disc(cx, cy, r + 6, -0.1, 0.1, 0.8);
    disc(cx, cy, r, 0.12, null, 0.35);
    for (let a = 0; a < 6; a++) disc(cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12), 2.5, 0.1, 0.3);
  } else if (roll < 0.45 && inner.w > 160) {
    // painted marking: a pale identification stripe, or a small hazard band
    const hazard = rnd() < 0.35;
    const sw = Math.round(Math.min(inner.w * 0.7, 320)), sh = hazard ? 22 : 10;
    const sx = Math.round(inner.x + (inner.w - sw) / 2), sy = Math.round(inner.y + range(0, inner.h - sh));
    for (let y = sy; y < sy + sh; y++)
      for (let x = sx; x < sx + sw; x++) {
        const i = idx(x, y);
        const yellow = hazard && Math.floor((x + y) / 14) % 2 === 0;
        if (hazard && !yellow) {
          tint[i * 3] = tint[i * 3 + 1] = tint[i * 3 + 2] = 0.04;
        } else if (hazard) {
          tint[i * 3] = 0.62; tint[i * 3 + 1] = 0.48; tint[i * 3 + 2] = 0.1;
        } else {
          tint[i * 3] = 0.48; tint[i * 3 + 1] = 0.5; tint[i * 3 + 2] = 0.52;
        }
        metal[i] = 0.2;
        rough[i] = 0.6;
      }
  }
}

// ---------- wear and grime ----------
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const u = x / N, v = y / N;
    const n = fbm(u, v);
    const grime = Math.max(0, n - 0.45) * 1.4;
    // vertical streaks, as if from thruster exhaust and micrometeoroid dust running back along the hull
    const streak = Math.max(0, streakNoise(u * 1, v * 0.08 + u * 0.002) - 0.55) * 1.8 * (0.5 + n);
    const e = edgeDist[i];
    const wear = e >= SEAM && e < BEVEL + 2 ? Math.max(0, fbm(u * 4, v * 4) - 0.5) * 2.2 : 0;
    const micro = (fbm(u * 8, v * 8) - 0.5) * 0.05;
    const dark = 1 - 0.38 * grime - 0.28 * streak;
    for (let c = 0; c < 3; c++) {
      const base = tint[i * 3 + c] * (1 + micro);
      albedo[i * 3 + c] = Math.min(1, base * dark + wear * 0.22);
    }
    rough[i] = Math.min(0.95, rough[i] + grime * 0.25 + streak * 0.15 - wear * 0.2 + micro);
    metal[i] = Math.min(1, metal[i] + wear * 0.2 - grime * 0.15);
    height[i] += micro * 0.15;
  }
}

// ---------- write ----------
async function save(name: string, data: Uint8Array) {
  const info = await sharp(Buffer.from(data.buffer), { raw: { width: N, height: N, channels: 3 } })
    .webp({ quality: name.includes("normal") ? 92 : 86, effort: 5 })
    .toFile(new URL(name, OUT).pathname);
  console.log(`${name.padEnd(18)} ${(info.size / 1024).toFixed(0).padStart(5)} KB`);
}

const toSRGB = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
const col = new Uint8Array(N * N * 3);
for (let i = 0; i < N * N * 3; i++) col[i] = Math.round(255 * toSRGB(Math.max(0, albedo[i])));
await save("hull-albedo.webp", col);

const nrm = new Uint8Array(N * N * 3);
const STRENGTH = 9;
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const dx = (height[idx(x + 1, y)] - height[idx(x - 1, y)]) * STRENGTH;
    const dy = (height[idx(x, y + 1)] - height[idx(x, y - 1)]) * STRENGTH;
    // OpenGL convention (green = up in texture space; image rows run downward, so flip dy)
    const nx = -dx, ny = dy, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const i = (y * N + x) * 3;
    nrm[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
    nrm[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
    nrm[i + 2] = Math.round((nz / l * 0.5 + 0.5) * 255);
  }
await save("hull-normal.webp", nrm);

const orm = new Uint8Array(N * N * 3);
for (let i = 0; i < N * N; i++) {
  orm[i * 3] = Math.round(255 * Math.max(0, Math.min(1, ao[i])));
  orm[i * 3 + 1] = Math.round(255 * Math.max(0.05, Math.min(1, rough[i])));
  orm[i * 3 + 2] = Math.round(255 * Math.max(0, Math.min(1, metal[i])));
}
await save("hull-orm.webp", orm);
