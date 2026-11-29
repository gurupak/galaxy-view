// Downloads planet/sky textures from Solar System Scope (CC BY 4.0, credit required:
// https://www.solarsystemscope.com/textures/) and converts them to .webp in public/textures/real.
// Run with: npm run fetch:textures
import sharp from "sharp";

const BASE = "https://www.solarsystemscope.com/textures/download/";
const OUT = new URL("../public/textures/real/", import.meta.url);
const FILES: { src: string; out: string; width: number; alpha?: boolean }[] = [
  { src: "2k_sun.jpg", out: "sun.webp", width: 2048 },
  { src: "2k_mercury.jpg", out: "mercury.webp", width: 2048 },
  { src: "2k_venus_atmosphere.jpg", out: "venus.webp", width: 2048 },
  { src: "2k_earth_daymap.jpg", out: "earth.webp", width: 2048 },
  { src: "2k_earth_clouds.jpg", out: "earth-clouds.webp", width: 2048 },
  { src: "2k_mars.jpg", out: "mars.webp", width: 2048 },
  { src: "8k_jupiter.jpg", out: "jupiter.webp", width: 4096 },
  { src: "2k_saturn.jpg", out: "saturn.webp", width: 2048 },
  { src: "2k_saturn_ring_alpha.png", out: "saturn-ring.webp", width: 2048, alpha: true },
  { src: "2k_uranus.jpg", out: "uranus.webp", width: 2048 },
  { src: "2k_neptune.jpg", out: "neptune.webp", width: 2048 },
  { src: "2k_moon.jpg", out: "moon.webp", width: 2048 },
  { src: "8k_stars_milky_way.jpg", out: "milky-way.webp", width: 4096 },
];

for (const f of FILES) {
  const res = await fetch(BASE + f.src);
  if (!res.ok) throw new Error(`${f.src}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const info = await sharp(buf).resize({ width: f.width, withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 95 }).toFile(new URL(f.out, OUT).pathname);
  console.log(`${f.out.padEnd(20)} ${info.width}x${info.height} ${(info.size / 1024).toFixed(0)} KB`);
}
