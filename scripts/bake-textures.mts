// Bakes the procedural dust textures into small .webp files so the browser doesn't have to
// generate them on every visit (that took several seconds of main-thread work).
// Run with: npm run bake:textures (only needed after changing src/lib/texture-gen.ts)
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { genDustStrip, type Pixels } from "../src/lib/texture-gen.ts";

const OUT = new URL("../public/textures/", import.meta.url);
mkdirSync(OUT, { recursive: true });

async function save(name: string, p: Pixels, alpha = false) {
  const t = performance.now();
  let img = sharp(Buffer.from(p.data.buffer), { raw: { width: p.width, height: p.height, channels: 4 } });
  if (!alpha) img = img.removeAlpha();
  const info = await img.webp({ quality: 86, alphaQuality: 90, effort: 5 }).toFile(new URL(name, OUT).pathname);
  console.log(`${name.padEnd(22)} ${(info.size / 1024).toFixed(0).padStart(5)} KB  (${(performance.now() - t).toFixed(0)} ms)`);
}

const DUST_TEXTURE_COUNT = 6;
for (let i = 0; i < DUST_TEXTURE_COUNT; i++) await save(`dust-${i}.webp`, genDustStrip(11 + i * 17), true);
// Planets, Sun, Moon and the sky use real imagery instead: see scripts/fetch-real-textures.mts.
