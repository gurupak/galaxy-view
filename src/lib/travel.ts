import { AU_KM, LIGHT_SPEED_KM_S } from "./ephemeris";

/** Reference speeds for "how long to get there". Easy to extend (e.g. for stars later). */
export const TRAVEL_MODES = [
  { key: "light", label: "At light speed", kmPerS: LIGHT_SPEED_KM_S },
  { key: "voyager", label: "Like Voyager 1 (17 km/s)", kmPerS: 17 },
  { key: "jet", label: "By passenger jet (900 km/h)", kmPerS: 0.25 },
] as const;

export function formatDuration(seconds: number): string {
  const s = Math.abs(seconds);
  if (s < 60) return `${s.toFixed(1)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  const days = s / 86400;
  if (days < 365.25) return `${days.toFixed(days < 10 ? 1 : 0)} days`;
  const years = days / 365.25;
  if (years < 1000) return `${years.toFixed(years < 10 ? 1 : 0)} years`;
  return `${Math.round(years).toLocaleString()} years`;
}

export function formatDistance(au: number): string {
  const km = au * AU_KM;
  const lightYears = km / (LIGHT_SPEED_KM_S * 365.25 * 86400);
  if (lightYears > 0.01) return `${lightYears.toFixed(2)} light-years`;
  if (km > 1e9) return `${(km / 1e9).toFixed(2)} billion km`;
  return `${(km / 1e6).toFixed(1)} million km`;
}

export const travelSeconds = (au: number, kmPerS: number) => (au * AU_KM) / kmPerS;
