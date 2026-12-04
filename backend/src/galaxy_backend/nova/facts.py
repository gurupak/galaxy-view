"""Exact numbers Nova reads instead of recalling them.

Planet, Moon and Pluto values: NASA NSSDCA Planetary Fact Sheet (metric), https://nssdc.gsfc.nasa.gov/planetary/factsheet/
Sun: NASA NSSDCA Sun Fact Sheet, https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html
Constants: IAU 2012/2015 resolutions and NASA. Moon counts of the giant planets change as new moons are
confirmed, so they are deliberately left out; Nova is told to say so instead of quoting a number.
Phase 2 moves this into a celestial_body table filled by the ingestion job.
"""

FACT_SHEET = "NASA NSSDCA Planetary Fact Sheet"
FACT_SHEET_URL = "https://nssdc.gsfc.nasa.gov/planetary/factsheet/"

_COLS = (
    "mass_1e24_kg", "diameter_km", "density_kg_m3", "gravity_m_s2", "escape_velocity_km_s",
    "rotation_period_hours", "length_of_day_hours", "distance_from_sun_million_km", "orbital_period_days",
    "orbital_velocity_km_s", "orbital_eccentricity", "orbital_inclination_deg", "axial_tilt_deg", "mean_temperature_c",
)

_ROWS = {
    "mercury": (0.330, 4879, 5429, 3.7, 4.3, 1407.6, 4222.6, 57.9, 88.0, 47.4, 0.206, 7.0, 0.034, 167),
    "venus": (4.87, 12104, 5243, 8.9, 10.4, -5832.5, 2802.0, 108.2, 224.7, 35.0, 0.007, 3.4, 177.4, 464),
    "earth": (5.97, 12756, 5514, 9.8, 11.2, 23.9, 24.0, 149.6, 365.2, 29.8, 0.017, 0.0, 23.4, 15),
    "mars": (0.642, 6792, 3934, 3.7, 5.0, 24.6, 24.7, 228.0, 687.0, 24.1, 0.094, 1.8, 25.2, -65),
    "jupiter": (1898, 142984, 1326, 23.1, 59.5, 9.9, 9.9, 778.5, 4331, 13.1, 0.049, 1.3, 3.1, -110),
    "saturn": (568, 120536, 687, 9.0, 35.5, 10.7, 10.7, 1432.0, 10747, 9.7, 0.052, 2.5, 26.7, -140),
    "uranus": (86.8, 51118, 1270, 8.7, 21.3, -17.2, 17.2, 2867.0, 30589, 6.8, 0.047, 0.8, 97.8, -195),
    "neptune": (102, 49528, 1638, 11.0, 23.5, 16.1, 16.1, 4515.0, 59800, 5.4, 0.010, 1.8, 28.3, -200),
    "pluto": (0.0130, 2376, 1850, 0.7, 1.3, -153.3, 153.3, 5906.4, 90560, 4.7, 0.244, 17.2, 122.5, -225),
}

_EXTRA = {
    "mercury": {"type": "planet", "moons": 0, "rings": False},
    "venus": {"type": "planet", "moons": 0, "rings": False, "surface_pressure_bar": 92, "note": "Negative rotation means it spins backwards (retrograde)."},
    "earth": {"type": "planet", "moons": 1, "rings": False, "surface_pressure_bar": 1},
    "mars": {"type": "planet", "moons": 2, "rings": False, "surface_pressure_bar": 0.01},
    "jupiter": {"type": "planet", "rings": True, "moons": "changes as new moons are confirmed; see NASA's moons page"},
    "saturn": {"type": "planet", "rings": True, "moons": "changes as new moons are confirmed; see NASA's moons page"},
    "uranus": {"type": "planet", "rings": True, "moons": "changes as new moons are confirmed; see NASA's moons page", "note": "Negative rotation means retrograde; it rolls on its side."},
    "neptune": {"type": "planet", "rings": True, "moons": "changes as new moons are confirmed; see NASA's moons page"},
    "pluto": {"type": "dwarf planet (IAU, 2006)", "moons": 5, "rings": False},
}

BODIES: dict[str, dict] = {k: {**dict(zip(_COLS, v)), **_EXTRA[k]} for k, v in _ROWS.items()}

BODIES["moon"] = {
    "type": "moon of Earth", "mass_1e24_kg": 0.073, "diameter_km": 3475, "density_kg_m3": 3344, "gravity_m_s2": 1.6,
    "escape_velocity_km_s": 2.4, "rotation_period_hours": 655.7, "length_of_day_hours": 708.7,
    "distance_from_earth_km": 384400, "orbital_period_days": 27.3, "orbital_velocity_km_s": 1.0,
    "orbital_eccentricity": 0.055, "orbital_inclination_deg": 5.1, "axial_tilt_deg": 6.7, "mean_temperature_c": -20,
}

BODIES["sun"] = {
    "type": "star (G2V)", "mass_kg": 1.989e30, "mean_radius_km": 695700, "density_kg_m3": 1408,
    "surface_gravity_m_s2": 274, "escape_velocity_km_s": 617.6, "luminosity_watts": 3.828e26,
    "effective_surface_temperature_k": 5772, "core_temperature_k": 1.57e7, "rotation_period_equator_days": 25.38,
    "age_billion_years": 4.6, "source": "NASA NSSDCA Sun Fact Sheet",
}

CONSTANTS: dict[str, dict] = {
    "speed of light": {"value": "299,792.458 km/s", "source": "SI definition"},
    "astronomical unit": {"value": "149,597,870.7 km", "source": "IAU 2012 Resolution B2"},
    "light-year": {"value": "9.4607e12 km", "source": "IAU"},
    "parsec": {"value": "3.2616 light-years", "source": "IAU 2015 Resolution B2"},
    "sun light travel time to earth": {"value": "about 8 minutes 20 seconds", "source": "NASA"},
    "milky way diameter": {"value": "about 100,000 light-years", "source": "NASA"},
    "sun distance from galactic centre": {"value": "about 26,000 light-years", "source": "NASA"},
    "andromeda distance": {"value": "about 2.5 million light-years", "source": "NASA"},
    "age of the universe": {"value": "about 13.8 billion years", "source": "NASA (Planck, WMAP)"},
}


def lookup(name: str) -> dict | None:
    key = name.strip().lower().removeprefix("the ").replace("earth's moon", "moon")
    if key in BODIES:
        source = BODIES[key].get("source", FACT_SHEET)
        return {"body": key, "facts": {k: v for k, v in BODIES[key].items() if k != "source"}, "source": source, "url": FACT_SHEET_URL}
    if key in CONSTANTS:
        return {"constant": key, **CONSTANTS[key]}
    return None


def known_names() -> list[str]:
    return sorted([*BODIES, *CONSTANTS])
