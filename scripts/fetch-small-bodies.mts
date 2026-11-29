// Downloads real orbital elements for the largest small bodies from the
// NASA/JPL Small-Body Database query API and writes public/data/small-bodies.json.
// Run with: npm run fetch:small-bodies   (re-run occasionally to refresh epochs)
import { writeFileSync } from "node:fs";

const API = "https://ssd-api.jpl.nasa.gov/sbdb_query.api";
const GROUPS = [
  { cls: "MBA", hMax: 12, label: "Main belt" },
  { cls: "TJN", hMax: 12, label: "Jupiter trojans" },
  { cls: "CEN", hMax: 10, label: "Centaurs" },
  { cls: "TNO", hMax: 6, label: "Kuiper belt and beyond" },
];
const FIELDS = ["full_name", "a", "e", "i", "om", "w", "ma", "epoch", "diameter", "H", "class"];

type Row = (string | null)[];
const rows: Row[] = [];
for (const g of GROUPS) {
  const url = new URL(API);
  url.searchParams.set("fields", FIELDS.join(","));
  url.searchParams.set("sb-kind", "a");
  url.searchParams.set("sb-class", g.cls);
  url.searchParams.set("sb-cdata", JSON.stringify({ AND: [`H|LT|${g.hMax}`] }));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${g.cls}: HTTP ${res.status}`);
  const json = (await res.json()) as { count: number; data: Row[] };
  console.log(`${g.label.padEnd(24)} ${json.count}`);
  rows.push(...json.data);
}

const num = (v: string | null) => (v === null || v === "" ? null : Number(v));
// Diameter estimate from absolute magnitude when JPL has no measured size (albedo guess per class).
const estDiameter = (H: number, cls: string) => (1329 / Math.sqrt(cls === "MBA" ? 0.14 : cls === "TJN" ? 0.07 : 0.09)) * Math.pow(10, -H / 5);

const bodies = rows.map((r) => {
  const [full, a, e, i, om, w, ma, epoch, diameter, H, cls] = r;
  const name = String(full).trim().replace(/^\d+\s+/, "").replace(/\s*\(.*\)$/, "") || String(full).trim();
  const d = num(diameter) ?? estDiameter(num(H) ?? 10, String(cls));
  // compact row: name, class, a(AU), e, i, Ω, ω, M (deg), epoch (JD TDB), diameter (km)
  return [name, cls, num(a), num(e), num(i), num(om), num(w), num(ma), num(epoch), Math.round(d * 10) / 10];
});

writeFileSync(
  new URL("../public/data/small-bodies.json", import.meta.url),
  JSON.stringify({
    source: "NASA/JPL Small-Body Database (ssd-api.jpl.nasa.gov/sbdb_query.api)",
    fetched: new Date().toISOString(),
    columns: ["name", "class", "a_au", "e", "i_deg", "node_deg", "peri_deg", "M_deg", "epoch_jd", "diameter_km"],
    bodies,
  })
);
console.log(`wrote ${bodies.length} bodies`);
