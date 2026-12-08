// Where the near light speed journey can go. Distances: HYG v4.0 (Hipparcos/Gliese parallaxes) as used
// by the rest of the app, except Proxima Centauri (Gaia DR3 parallax 768.07 mas → 4.2465 ly), the
// Galactic Centre (GRAVITY 2019, 8.178 kpc) and Andromeda (~2.5 million ly, the figure the zoom out uses).
import { NEARBY_STARS } from "../nearby-stars.gen";
import { R0_LY } from "../cosmos";

export interface Destination {
  key: string;
  name: string;
  /** light years from the Sun */
  ly: number;
  /** J2000 equatorial direction, degrees */
  ra: number;
  dec: number;
  /** absolute visual magnitude (the whole galaxy / bulge for the last two) */
  absmag: number;
  /** colour temperature, K, for the star's colour and its Doppler shift */
  temp: number;
  blurb: string;
  /** guests can fly here; the rest unlock with a free account */
  guest: boolean;
  kind: "star" | "galaxy";
  /** visual extinction by interstellar dust between us and it, magnitudes (fades as the ship gets close) */
  dustMag?: number;
}

/** Rough colour temperature from a spectral type (Pecaut & Mamajek 2013 dwarfs, interpolated within a class). */
export function spectralTemp(spect: string): number {
  const anchors: Record<string, [number, number]> = { O: [45000, 31000], B: [31000, 10500], A: [10000, 7300], F: [7200, 6000], G: [5950, 5300], K: [5250, 3900], M: [3850, 2400] };
  const m = /^(?:sd|d)?\s*([OBAFGKM])(\d(?:\.\d)?)?/.exec(spect.trim());
  if (!m) return 5800;
  const [hot, cool] = anchors[m[1]];
  const sub = m[2] ? parseFloat(m[2]) : 5;
  return hot + ((cool - hot) * sub) / 9.5;
}

const star = (name: string, extra: Partial<Destination> & { blurb: string }): Destination => {
  const s = NEARBY_STARS.find((x) => x.name === name)!;
  return { key: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, ly: s.ly, ra: s.ra, dec: s.dec, absmag: s.absmag, temp: spectralTemp(s.spect), guest: false, kind: "star", ...extra };
};

export const DESTINATIONS: Destination[] = [
  star("Proxima Centauri", { ly: 4.2465, temp: 3050, guest: true, blurb: "The nearest star to the Sun, a small red dwarf with at least one Earth-sized planet, Proxima b." }),
  star("Rigil Kentaurus", { blurb: "Alpha Centauri A, a Sun-like star, with its partner B. Proxima orbits them both." }),
  star("Barnard's Star", { blurb: "A dim red dwarf, the fastest-moving star across our sky." }),
  star("Sirius", { temp: 9900, blurb: "The brightest star in Earth's night sky, with a white dwarf companion." }),
  star("Ran", { blurb: "Epsilon Eridani, a young orange star with a dusty disc and a giant planet." }),
  star("Vega", { temp: 9600, blurb: "A bright blue-white star, the old pole star of 12,000 BC and the future one of AD 13,700." }),
  star("Betelgeuse", { temp: 3600, blurb: "A red supergiant in Orion that will explode as a supernova (some time in the next 100,000 years)." }),
  {
    key: "galactic-centre", name: "Galactic Centre", ly: R0_LY, ra: 266.4168, dec: -29.0078, absmag: -20.2, temp: 4500, kind: "galaxy", guest: false,
    // ~30 magnitudes of dust in visible light hide it from Earth
    dustMag: 30,
    blurb: "Sagittarius A*, the Milky Way's central black hole of 4 million Suns, inside the galaxy's bright bulge.",
  },
  {
    key: "andromeda", name: "Andromeda Galaxy", ly: 2_500_000, ra: 10.6847, dec: 41.269, absmag: -21.5, temp: 5000, kind: "galaxy", guest: false,
    blurb: "Our big neighbour galaxy, a trillion stars. Its light left when our ancestors were first making stone tools.",
  },
];

export const destinationByKey = (key: string | null | undefined) => DESTINATIONS.find((d) => d.key === key) ?? DESTINATIONS[0];
