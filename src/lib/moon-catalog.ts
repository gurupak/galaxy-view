/**
 * Major moons of each planet (and Pluto's Charon) with real physical data.
 * Mean radius (km), semi-major axis (km) and sidereal period (days) are standard values (NASA/JPL planetary
 * satellite physical parameters). Live orbital elements come from JPL Horizons, see moon-elements.gen.ts.
 */
export interface MoonInfo {
  id: number; // JPL Horizons body id
  name: string;
  parent: string; // planet key, or "pluto"
  radiusKm: number;
  aKm: number;
  periodDays: number; // negative = retrograde
  discovered: string;
  fact: string;
}

export const PARENT_RADIUS_KM: Record<string, number> = {
  earth: 6371, mars: 3389.5, jupiter: 69911, saturn: 58232, uranus: 25362, neptune: 24622, pluto: 1188.3,
};

export const MOONS: MoonInfo[] = [
  { id: 301, name: "Moon", parent: "earth", radiusKm: 1737.4, aKm: 384400, periodDays: 27.321661, discovered: "Known since prehistory", fact: "Always shows Earth the same face, and drifts 3.8 cm farther away every year." },

  { id: 401, name: "Phobos", parent: "mars", radiusKm: 11.1, aKm: 9376, periodDays: 0.31891, discovered: "1877, Asaph Hall", fact: "Orbits faster than Mars spins, so it rises in the west. It will break apart or crash in about 50 million years." },
  { id: 402, name: "Deimos", parent: "mars", radiusKm: 6.2, aKm: 23463, periodDays: 1.26244, discovered: "1877, Asaph Hall", fact: "So small that its escape velocity is only about 5.6 m/s. You could almost throw a ball off it." },

  { id: 501, name: "Io", parent: "jupiter", radiusKm: 1821.6, aKm: 421700, periodDays: 1.769138, discovered: "1610, Galileo Galilei", fact: "The most volcanic world known, with hundreds of active volcanoes heated by Jupiter's tides." },
  { id: 502, name: "Europa", parent: "jupiter", radiusKm: 1560.8, aKm: 671034, periodDays: 3.551181, discovered: "1610, Galileo Galilei", fact: "Hides a salty ocean under its ice with about twice the water of all Earth's oceans." },
  { id: 503, name: "Ganymede", parent: "jupiter", radiusKm: 2631.2, aKm: 1070412, periodDays: 7.154553, discovered: "1610, Galileo Galilei", fact: "The largest moon in the Solar System, bigger than Mercury, and the only moon with its own magnetic field." },
  { id: 504, name: "Callisto", parent: "jupiter", radiusKm: 2410.3, aKm: 1882709, periodDays: 16.689017, discovered: "1610, Galileo Galilei", fact: "The most heavily cratered surface known; it has barely changed in 4 billion years." },

  { id: 601, name: "Mimas", parent: "saturn", radiusKm: 198.2, aKm: 185539, periodDays: 0.942422, discovered: "1789, William Herschel", fact: "Its giant Herschel crater, a third of its width, makes it look like a Death Star." },
  { id: 602, name: "Enceladus", parent: "saturn", radiusKm: 252.1, aKm: 237948, periodDays: 1.370218, discovered: "1789, William Herschel", fact: "Sprays geysers of water from a hidden ocean out of its south pole, feeding Saturn's E ring." },
  { id: 603, name: "Tethys", parent: "saturn", radiusKm: 531.1, aKm: 294619, periodDays: 1.887802, discovered: "1684, Giovanni Cassini", fact: "Made almost entirely of water ice, with a canyon (Ithaca Chasma) running three quarters of the way around it." },
  { id: 604, name: "Dione", parent: "saturn", radiusKm: 561.4, aKm: 377396, periodDays: 2.736915, discovered: "1684, Giovanni Cassini", fact: "Its bright 'wispy' streaks turned out to be ice cliffs hundreds of metres tall." },
  { id: 605, name: "Rhea", parent: "saturn", radiusKm: 763.8, aKm: 527108, periodDays: 4.518212, discovered: "1672, Giovanni Cassini", fact: "Saturn's second largest moon, a cold, cratered ball of ice and rock." },
  { id: 606, name: "Titan", parent: "saturn", radiusKm: 2574.7, aKm: 1221870, periodDays: 15.945421, discovered: "1655, Christiaan Huygens", fact: "The only moon with a thick atmosphere, and the only other world with seas: liquid methane and ethane." },
  { id: 607, name: "Hyperion", parent: "saturn", radiusKm: 135, aKm: 1481010, periodDays: 21.276609, discovered: "1848, Bond, Bond and Lassell", fact: "A spongy, potato-shaped moon that tumbles chaotically instead of spinning steadily." },
  { id: 608, name: "Iapetus", parent: "saturn", radiusKm: 734.5, aKm: 3560820, periodDays: 79.3215, discovered: "1671, Giovanni Cassini", fact: "Two-toned: one side is as dark as coal, the other bright as snow, with a tall ridge round its equator." },

  { id: 705, name: "Miranda", parent: "uranus", radiusKm: 235.8, aKm: 129390, periodDays: 1.413479, discovered: "1948, Gerard Kuiper", fact: "Has Verona Rupes, a cliff about 20 km high, the tallest known in the Solar System." },
  { id: 701, name: "Ariel", parent: "uranus", radiusKm: 578.9, aKm: 190900, periodDays: 2.520379, discovered: "1851, William Lassell", fact: "The brightest of Uranus's moons, with the youngest-looking surface." },
  { id: 702, name: "Umbriel", parent: "uranus", radiusKm: 584.7, aKm: 266000, periodDays: 4.144177, discovered: "1851, William Lassell", fact: "The darkest of the big Uranian moons, with a mysterious bright ring (Wunda) on it." },
  { id: 703, name: "Titania", parent: "uranus", radiusKm: 788.4, aKm: 436300, periodDays: 8.705872, discovered: "1787, William Herschel", fact: "Uranus's largest moon, cut by huge fault canyons." },
  { id: 704, name: "Oberon", parent: "uranus", radiusKm: 761.4, aKm: 583500, periodDays: 13.463239, discovered: "1787, William Herschel", fact: "The outermost big moon of Uranus, with a mountain about 11 km tall." },

  { id: 808, name: "Proteus", parent: "neptune", radiusKm: 210, aKm: 117647, periodDays: 1.122315, discovered: "1989, Voyager 2", fact: "About as big as a body can be without gravity pulling it round. It is boxy, not spherical." },
  { id: 801, name: "Triton", parent: "neptune", radiusKm: 1353.4, aKm: 354759, periodDays: -5.876854, discovered: "1846, William Lassell", fact: "Orbits backwards, so it is probably a captured Kuiper Belt object. It has nitrogen geysers." },
  { id: 802, name: "Nereid", parent: "neptune", radiusKm: 178, aKm: 5513818, periodDays: 360.13619, discovered: "1949, Gerard Kuiper", fact: "Has one of the most stretched orbits of any moon, swinging from 1.4 to 9.7 million km." },

  { id: 901, name: "Charon", parent: "pluto", radiusKm: 606, aKm: 19591, periodDays: 6.387221, discovered: "1978, James Christy", fact: "Half Pluto's size; the two face each other forever and orbit a point in the space between them." },
];

export const moonsOf = (parent: string) => MOONS.filter((m) => m.parent === parent);
