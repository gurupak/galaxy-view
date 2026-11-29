# Galaxy View

An interactive 3D journey that starts in our solar system and zooms out to the Milky Way and the Local Group.

```bash
npm install
npm run dev        # http://localhost:3000  (first visit compiles three.js; use `npm run build && npm start` for real speed)
```

## What's real

- **Time:** 1× is the real clock. Speed steps: 1 min/s, 1 hour/s, 1 day/s, 1 week/s, 1 month/s, 1 year/s. Press `N` to jump back to now.
- **Planet positions:** NASA/JPL *Keplerian Elements for Approximate Positions of the Major Planets* (valid 1800–2050), `src/lib/ephemeris.ts`.
- **Rotation and moons:** real sidereal rotation periods; the Moon and Jupiter's Galilean moons use real mean longitudes.
- **Small bodies:** about 3,200 of the largest asteroids, Jupiter trojans, centaurs and Kuiper belt objects from the NASA/JPL Small-Body Database (`npm run fetch:small-bodies`).
- **Light time:** each planet card shows its live distance from Earth, how long its light takes to reach us, and travel times.
- **Sky:** a real all-sky star map, oriented by converting each view direction to galactic coordinates.

In the Solar System view distances are compressed so everything fits on screen. The dusty disc on the splash page is artistic, matching the opening reference.

## Zooming out

Scroll out past Neptune (or press `G`, or the Milky Way button) and the view hands over to a true-scale zoom. `1`–`6` jump between stops; `G` comes back.

- **True-scale Solar System:** real orbits in AU, the Kuiper belt from the JPL Small-Body Database, Voyager 1 and 2 at their real distances today, the heliopause (~120 AU) and the Oort cloud (shown as a schematic: it has never been seen directly).
- **Nearby stars:** 29,811 HYG stars in 3D (everything within 300 ly plus luminous stars to 1,500 ly), each lit by its real luminosity and its real distance from the camera (`npm run build:nearby`).
- **Milky Way:** a particle model on the spiral arms fitted to maser parallaxes by Reid et al. 2019, with a 5 kpc bar at 27°, bulge, exponential disc and dust lanes, in the real galactic frame: the Sun on the Orion Spur 26,670 ly from Sagittarius A*, with the planets' plane tilted ~60° to the disc. Nobody has photographed our galaxy from outside, so this is a model.
- **Local Group:** Andromeda, Triangulum, the Magellanic Clouds and dwarf galaxies at real distances, directions and disc orientations.

Each scale is its own layer drawn with 1 world unit = the camera distance, with offsets worked out in double precision on the CPU (a floating origin), so AU and millions of light years share one view without jitter.

## Data refresh scripts

| Script | What it does |
| --- | --- |
| `npm run fetch:textures` | Downloads Solar System Scope textures into `public/textures/real` |
| `npm run fetch:small-bodies` | Downloads small-body orbits into `public/data/small-bodies.json` |
| `npm run bake:textures` | Re-bakes the procedural dust textures |
| `npm run build:sky` | Rebuilds the far-away star sky from HYG |
| `npm run build:nearby` | Rebuilds the 3D star neighbourhood from HYG |

## Credits

- Planet, Moon, Sun, ring and Milky Way textures: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0
- Orbital data: NASA/JPL Solar System Dynamics
- Stars: [HYG database](https://codeberg.org/astronexus/hyg) v4.0, CC BY-SA 4.0
- Milky Way arms: Reid et al. 2019, ApJ 885, 131
