"use client";

import { useSyncExternalStore } from "react";
import * as THREE from "three";
import { NAMED_STARS } from "./named-stars.gen";

/*
 * The real sky around the Solar System: frames, the deep-sky objects we label, and a tiny store
 * for the selected object. Scene axes: x = ecliptic x (vernal equinox), y = ecliptic north,
 * -z = ecliptic y (same convention as the planets and the Milky Way backdrop).
 */

const DEG = Math.PI / 180;
const OBLIQUITY = 23.4392811 * DEG;
const SCENE_TO_ECL = new THREE.Matrix3().set(1, 0, 0, 0, 0, -1, 0, 1, 0);
const ECL_TO_EQ = new THREE.Matrix3().set(1, 0, 0, 0, Math.cos(OBLIQUITY), -Math.sin(OBLIQUITY), 0, Math.sin(OBLIQUITY), Math.cos(OBLIQUITY));
/** IAU J2000 equatorial → galactic rotation */
const EQ_TO_GAL = new THREE.Matrix3().set(
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.44482963, 0.7469822445,
  -0.867666149, -0.1980763734, 0.4559837762
);
/** J2000 equatorial unit vector → scene direction */
export const EQ_TO_SCENE = new THREE.Matrix3().multiplyMatrices(ECL_TO_EQ, SCENE_TO_ECL).invert();
/** galactic unit vector → scene direction */
export const GAL_TO_SCENE = new THREE.Matrix3().multiplyMatrices(EQ_TO_SCENE, EQ_TO_GAL.clone().transpose());

/** RA/Dec (J2000 degrees) → scene direction */
export function raDecToScene(raDeg: number, decDeg: number, out = new THREE.Vector3()) {
  const ra = raDeg * DEG, de = decDeg * DEG;
  return out.set(Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)).applyMatrix3(EQ_TO_SCENE);
}
/** galactic longitude/latitude (degrees) → scene direction */
export function galToScene(lDeg: number, bDeg: number, out = new THREE.Vector3()) {
  const l = lDeg * DEG, b = bDeg * DEG;
  return out.set(Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)).applyMatrix3(GAL_TO_SCENE);
}

/** B-V colour index → linear RGB of the star's blackbody colour (Ballesteros 2012 + Planckian fit). */
/** Colour index B−V → effective temperature, kelvin (Ballesteros 2012). */
export function bvToKelvin(bv: number): number {
  const b = Math.min(2.0, Math.max(-0.4, bv));
  return 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
}

export function bvToRgb(bv: number): [number, number, number] {
  const t = bvToKelvin(bv);
  const k = t / 100;
  let r: number, g: number, bl: number;
  if (k <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(k) - 161.1195681661;
    bl = k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(k - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(k - 60, -0.0755148492);
    bl = 255;
  }
  const c = (v: number) => Math.pow(Math.min(255, Math.max(0, v)) / 255, 2.2);
  return [c(r), c(g), c(bl)];
}

export type SkyKind = "black-hole" | "galaxy" | "dwarf-galaxy" | "star";

export interface SkyObject {
  id: string;
  name: string;
  kind: SkyKind;
  /** short tag under the name, e.g. "Satellite galaxy of the Milky Way" */
  tag: string;
  ra: number;
  dec: number;
  /** distance from us in light years */
  ly: number;
  fact: string;
  extra?: [string, string][];
  /** visible without a telescope from a dark site */
  nakedEye?: boolean;
  /** distance is debated / approximate */
  approx?: boolean;
}

// Positions: J2000 (SIMBAD / NED). Distances: GRAVITY 2019 (Sgr A*), Pietrzyński 2019 (LMC),
// Graczyk 2020 (SMC), McConnachie 2012 / Riess 2012 (M31, M33), Vasiliev 2020 (Sgr dSph),
// Martin 2004 (CMa).
export const DEEP_SKY: SkyObject[] = [
  {
    id: "sgr-a",
    name: "Sagittarius A*",
    kind: "black-hole",
    tag: "Supermassive black hole · centre of the Milky Way",
    ra: 266.41683,
    dec: -29.00781,
    ly: 26670,
    fact: "The black hole at the heart of our galaxy, 4.3 million times the Sun's mass. We can't see it with our eyes: thick dust in Sagittarius hides it, so astronomers watch it in radio, infrared and X-rays. Stars near it whip around it in just 16 years, and in 2022 the Event Horizon Telescope photographed its shadow.",
    extra: [["Mass", "4.3 million Suns"], ["Event horizon", "about 25 million km across"], ["Constellation", "Sagittarius"]],
  },
  {
    id: "lmc",
    name: "Large Magellanic Cloud",
    kind: "galaxy",
    tag: "Satellite galaxy of the Milky Way",
    ra: 80.894,
    dec: -69.756,
    ly: 161700,
    nakedEye: true,
    fact: "A small galaxy orbiting ours, easy to see by eye from the southern hemisphere as a detached patch of the Milky Way. It holds the Tarantula Nebula, the most active star-forming region near us, and in 1987 it gave us the closest supernova seen in nearly 400 years.",
    extra: [["Size", "about 32,000 light years"], ["Stars", "about 30 billion"], ["Constellation", "Dorado / Mensa"]],
  },
  {
    id: "smc",
    name: "Small Magellanic Cloud",
    kind: "galaxy",
    tag: "Satellite galaxy of the Milky Way",
    ra: 13.187,
    dec: -72.829,
    ly: 203000,
    nakedEye: true,
    fact: "The Large Cloud's smaller partner. The two are pulling gas out of each other, leaving a bridge of stars between them. Like the LMC it is only visible from the southern half of Earth.",
    extra: [["Size", "about 19,000 light years"], ["Stars", "a few hundred million"], ["Constellation", "Tucana"]],
  },
  {
    id: "m31",
    name: "Andromeda Galaxy (M31)",
    kind: "galaxy",
    tag: "Nearest big spiral galaxy",
    ra: 10.6847,
    dec: 41.269,
    ly: 2500000,
    nakedEye: true,
    fact: "The farthest thing most people can see with their own eyes: a faint smudge in Andromeda that is really a spiral galaxy bigger than ours, with about a trillion stars. It is falling toward us at 110 km/s and may merge with the Milky Way in 5 to 10 billion years.",
    extra: [["Size", "about 150,000 light years"], ["Stars", "about 1 trillion"], ["Constellation", "Andromeda"]],
  },
  {
    id: "m33",
    name: "Triangulum Galaxy (M33)",
    kind: "galaxy",
    tag: "Third-largest galaxy in our Local Group",
    ra: 23.4621,
    dec: 30.6602,
    ly: 2730000,
    nakedEye: true,
    fact: "A face-on spiral, smaller than the Milky Way and Andromeda. Under a perfectly dark sky some people can just glimpse it without a telescope, which would make it the most distant object the human eye can see.",
    extra: [["Size", "about 60,000 light years"], ["Stars", "about 40 billion"], ["Constellation", "Triangulum"]],
  },
  {
    id: "sgr-dsph",
    name: "Sagittarius Dwarf Galaxy",
    kind: "dwarf-galaxy",
    tag: "A galaxy being torn apart by the Milky Way",
    ra: 283.831,
    dec: -30.545,
    ly: 65000,
    fact: "A small galaxy on the far side of the galactic centre, being shredded by our galaxy's gravity. Its stars are strung out in streams that wrap all the way around the Milky Way. You can't see it: it lies behind the galactic centre, hidden by the dense stars of Sagittarius.",
    extra: [["Discovered", "1994"], ["Constellation", "Sagittarius"]],
  },
  {
    id: "cma-dwarf",
    name: "Canis Major Dwarf",
    kind: "dwarf-galaxy",
    tag: "Possibly the closest galaxy to us",
    ra: 108.15,
    dec: -27.667,
    ly: 25000,
    approx: true,
    fact: "A faint cluster of old red stars below the disc of the Milky Way. If it is a galaxy, it is the closest one to the Sun, but astronomers still debate whether it is a separate galaxy or just a warp in our own galaxy's disc.",
    extra: [["Discovered", "2003"], ["Constellation", "Canis Major"]],
  },
];

export const CONSTELLATIONS: Record<string, string> = {
  Aql: "Aquila", Aur: "Auriga", Boo: "Boötes", CMa: "Canis Major", CMi: "Canis Minor", Car: "Carina", Cen: "Centaurus", Cru: "Crux",
  Cyg: "Cygnus", Eri: "Eridanus", Gem: "Gemini", Leo: "Leo", Lyr: "Lyra", Ori: "Orion", PsA: "Piscis Austrinus", Sco: "Scorpius",
  Tau: "Taurus", UMi: "Ursa Minor", Vir: "Virgo",
};

export const STAR_NOTES: Record<string, string> = {
  Sirius: "The brightest star in the night sky, and one of our nearest neighbours. It has a tiny white dwarf companion, Sirius B.",
  Canopus: "The second-brightest star, a white supergiant far brighter than Sirius but much farther away. Spacecraft have used it to steer.",
  Arcturus: "An orange giant near the end of its life, the brightest star in the northern sky.",
  "Rigil Kentaurus": "Alpha Centauri, the nearest star system to the Sun: two Sun-like stars plus the small red dwarf Proxima.",
  Vega: "Once the North Star about 12,000 years ago, and it will be again around the year 13,700.",
  Capella: "Looks like one star but is two yellow giants orbiting each other every 104 days.",
  Rigel: "A blue supergiant in Orion, about 100,000 times more luminous than the Sun.",
  Procyon: "A nearby yellow-white star with a white dwarf companion, like Sirius.",
  Achernar: "Spins so fast it is squashed: about a third wider at its equator than pole to pole.",
  Betelgeuse: "A red supergiant so large that, in place of the Sun, it would reach past Mars. It will explode as a supernova, perhaps within 100,000 years.",
  Hadar: "A blue giant pointing the way to the Southern Cross.",
  Altair: "Spins once every 9 hours, so fast that it bulges at its equator.",
  Acrux: "The brightest star of the Southern Cross.",
  Aldebaran: "The orange eye of Taurus the bull. Pioneer 10 is heading roughly its way.",
  Spica: "Two hot blue stars so close together they are stretched into egg shapes.",
  Antares: "The red heart of Scorpius, a supergiant about 700 times the Sun's width.",
  Pollux: "The nearest giant star to the Sun, with a planet of its own.",
  Fomalhaut: "Surrounded by a huge ring of dust, like an outsized Kuiper belt.",
  Mimosa: "The second-brightest star of the Southern Cross.",
  Deneb: "One of the most luminous stars we can see by eye. Its distance is uncertain; some estimates put it near 2,600 light years.",
  Regulus: "The heart of Leo the lion, which the Moon and planets often pass close to.",
  Adhara: "Five million years ago it was the brightest star in Earth's sky.",
  Castor: "Looks like one star but is six: three pairs orbiting together.",
  Gacrux: "The red-orange top of the Southern Cross.",
  Polaris: "The North Star: Earth's axis points almost straight at it, so it barely moves while the sky turns.",
  "Proxima Centauri": "The nearest star to the Sun, a small red dwarf too faint to see by eye. It has at least one Earth-sized planet.",
};

export const SKY_STARS: SkyObject[] = NAMED_STARS.map((s) => ({
  id: `star-${s.name}`,
  name: s.name,
  kind: "star" as const,
  tag: `Star in ${CONSTELLATIONS[s.con] ?? s.con}`,
  ra: s.ra,
  dec: s.dec,
  ly: s.ly ?? 0,
  nakedEye: s.mag <= 6,
  approx: s.name === "Deneb",
  fact: STAR_NOTES[s.name] ?? "",
  extra: [["Brightness", `magnitude ${s.mag.toFixed(2)}`], ["Type", s.spect.replace(/\.+$/, "").replace(/var$/, "")]],
}));

// ── selection store ────────────────────────────────────────────────────────────
interface SkyState {
  selected: SkyObject | null;
  labels: boolean;
}
let state: SkyState = { selected: null, labels: true };
const listeners = new Set<() => void>();
export const skyStore = {
  get: () => state,
  set(patch: Partial<SkyState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
export function useSky<T>(selector: (s: SkyState) => T): T {
  return useSyncExternalStore(skyStore.subscribe, () => selector(state), () => selector(state));
}

/** "light left it in 2018" / "around 24,600 BC" / "2.5 million years ago" */
export function lightLeft(ly: number, now = new Date().getFullYear()) {
  if (ly >= 1e6) return `${(ly / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} million years ago`;
  if (ly >= 10000) return `about ${Math.round(ly / 1000).toLocaleString("en-US")},000 years ago`;
  const year = Math.round(now - ly);
  return year > 0 ? `in ${year}` : `around ${Math.round(1 - year).toLocaleString("en-US")} BC`;
}

export function formatLy(ly: number) {
  if (ly >= 1e6) return `${(ly / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} million light years`;
  return `${ly.toLocaleString("en-US", { maximumFractionDigits: ly < 100 ? 1 : 0 })} light years`;
}
