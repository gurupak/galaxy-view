// Bakes the procedural textures into small .webp files so the browser doesn't have to
// generate them on every visit (that took several seconds of main-thread work).
// Run with: npm run bake:textures (only needed after changing src/lib/texture-gen.ts)
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { genDustStrip, genMilkyWay, genPlanet, genSun, type Pixels } from "../src/lib/texture-gen.ts";
import { PLANETS } from "../src/lib/solar-data.ts";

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
await save("sun.webp", genSun());
for (const [i, p] of PLANETS.entries()) await save(`planet-${p.key}.webp`, genPlanet(p.kind, p.palette, i + 1));
await save("moon.webp", genPlanet("rocky", ["#6f6a66", "#9c9690", "#c9c4bd"], 99));
await save("milky-way.webp", genMilkyWay());
