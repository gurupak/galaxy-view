// Number formatting for the journey HUD.
import { JULIAN_YEAR_S } from "./relativity";

const nf = (n: number, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** A duration in years as a readable span: hours, days, "3.54 years", "26,672 years". */
export function formatYears(y: number, digits = 2): string {
  const a = Math.abs(y);
  const unit = (text: string, word: string) => `${text} ${word}${text === "1" || text === "1.0" ? "" : "s"}`;
  if (a < 1 / 365.25) return unit(nf(a * 365.25 * 24, 1), "hour");
  if (a < 1) return unit(nf(a * 365.25, 0), "day");
  if (a < 100) return unit(nf(a, digits), "year");
  return unit(nf(a), "year");
}

/** A clock reading: "3 y 197 d" (or "2,500,021 y" for the long trips). */
export function formatClock(y: number): { main: string; sub: string } {
  const a = Math.max(0, y);
  const whole = Math.floor(a);
  if (a >= 10_000) return { main: `${nf(whole)} y`, sub: `${nf((a - whole) * 365.25)} d` };
  const days = Math.floor((a - whole) * 365.25);
  const hours = Math.floor(((a - whole) * 365.25 - days) * 24);
  return { main: `${whole} y ${String(days).padStart(3, "0")} d`, sub: `${String(hours).padStart(2, "0")} h` };
}

/** The date at home `y` years after `launchMs`: a full date for a few centuries, then just the year. */
export function formatHomeDate(launchMs: number, y: number): string {
  const launchYear = new Date(launchMs).getUTCFullYear();
  if (y > 5000) return `Year ${nf(Math.floor(launchYear + y))}`;
  const d = new Date(launchMs + y * JULIAN_YEAR_S * 1000);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** Speed as a fraction of c with enough nines to see how close to light it is. */
export function formatBeta(speed: number, oneMinusBeta: number): string {
  if (speed < 1e-4) return "0 c";
  if (oneMinusBeta < 1e-7) {
    const e = Math.floor(Math.log10(oneMinusBeta));
    const m = oneMinusBeta / 10 ** e;
    return `1 − ${m.toFixed(1)}×10${superscript(e)} c`;
  }
  if (speed < 0.9) return `${speed.toFixed(3)} c`;
  const digits = Math.min(8, Math.max(3, Math.ceil(-Math.log10(oneMinusBeta)) + 1));
  return `${(1 - oneMinusBeta).toFixed(digits)} c`;
}

export function formatGamma(g: number): string {
  if (g < 10) return g.toFixed(3);
  if (g < 1000) return g.toFixed(1);
  return nf(g);
}

/** Distance in light years (light days below a tenth of a light year). */
export function formatLy(ly: number): string {
  if (ly < 0.1) return `${nf(ly * 365.25, ly * 365.25 < 10 ? 1 : 0)} light days`;
  if (ly < 100) return `${nf(ly, 2)} ly`;
  return `${nf(ly)} ly`;
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const superscript = (n: number) => String(n).split("").map((c) => SUP[c] ?? c).join("");

export const nfmt = nf;
