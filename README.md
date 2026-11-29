# Galaxy View

An interactive 3D journey that starts in our solar system and will zoom out to the Milky Way and beyond.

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

Distances are compressed so everything fits on screen. The dusty disc is artistic, matching the opening reference.

## Data refresh scripts

| Script | What it does |
| --- | --- |
| `npm run fetch:textures` | Downloads Solar System Scope textures into `public/textures/real` |
| `npm run fetch:small-bodies` | Downloads small-body orbits into `public/data/small-bodies.json` |
| `npm run bake:textures` | Re-bakes the procedural dust textures |

## Credits

- Planet, Moon, Sun, ring and Milky Way textures: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0
- Orbital data: NASA/JPL Solar System Dynamics
