// What a pilot moving near light speed actually sees, from special relativity.
//
// Aberration: light from every direction tilts toward the direction of travel, so the sky crowds
// forward. For a source at angle θ from the motion, it appears at θ′ with
//     cos θ′ = (cos θ + β) / (1 + β cos θ)
// Doppler: light from that source arrives with its frequency multiplied by
//     D = γ (1 + β cos θ) = 1 / (γ (1 − β cos θ′))
// so a star of colour temperature T looks like one of temperature D·T (blue ahead, red behind).
// Brightness in the visible band follows from the shifted black-body spectrum.
//
// The same maths runs in GLSL (RELATIVITY_GLSL) for the star field and the Milky Way.
import * as THREE from "three";

/** Shared uniform: the observer's velocity as a fraction of c, in scene axes. Zero = everything normal. */
export const relativity = { uBeta: { value: new THREE.Vector3() } };

/** hc / (λ k) for λ = 550 nm (the middle of the visible band), kelvin */
const V_BAND_K = 26_160;
const planckV = (t: number) => 1 / Math.expm1(V_BAND_K / Math.max(t, 1));

const bh = new THREE.Vector3();
const perp = new THREE.Vector3();
/**
 * Apparent direction of a source (unit vector `dir`, where it really is) for an observer moving at `beta`.
 * Writes the result into `out` and returns the Doppler factor D.
 */
export function aberrate(dir: THREE.Vector3, beta: THREE.Vector3, out: THREE.Vector3): number {
  const b = beta.length();
  if (b < 1e-9) {
    out.copy(dir);
    return 1;
  }
  bh.copy(beta).divideScalar(b);
  const c = dir.dot(bh);
  const c2 = (c + b) / (1 + b * c);
  perp.copy(dir).addScaledVector(bh, -c);
  const pl = perp.length();
  out.copy(bh).multiplyScalar(c2);
  if (pl > 1e-12) out.addScaledVector(perp, Math.sqrt(Math.max(0, 1 - c2 * c2)) / pl);
  return (1 + b * c) / Math.sqrt(1 - b * b);
}

/** Black-body colour (linear RGB, max channel 1) for a temperature in kelvin. */
export function blackbodyRGB(t: number, out: THREE.Color): THREE.Color {
  const k = Math.min(400, Math.max(10, t / 100));
  let r: number, g: number, b: number;
  if (k <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(k) - 161.1195681661;
    b = k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(k - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(k - 60, -0.0755148492);
    b = 255;
  }
  const c = (v: number) => Math.pow(Math.min(255, Math.max(0, v)) / 255, 2.2);
  out.setRGB(c(r), c(g), c(b));
  const m = Math.max(out.r, out.g, out.b, 1e-6);
  return out.multiplyScalar(1 / m);
}

const base = new THREE.Color();
/**
 * Colour multiplier for an extended surface of temperature `t` (the Sun, sunlit planets) seen with
 * Doppler factor D: hue of a D·t black body over the hue of a t black body, times the change in
 * visible-band surface brightness. Returns `out`.
 */
export function dopplerTint(d: number, t: number, out: THREE.Color): THREE.Color {
  if (Math.abs(d - 1) < 1e-6) return out.setRGB(1, 1, 1);
  blackbodyRGB(t, base);
  blackbodyRGB(d * t, out);
  const gain = Math.min(8, planckV(d * t) / planckV(t)); // capped: the eye adapts to glare
  return out.setRGB((out.r / base.r) * gain, (out.g / base.g) * gain, (out.b / base.b) * gain);
}

export const RELATIVITY_GLSL = /* glsl */ `
  uniform vec3 uBeta;
  // where a source really at unit direction n appears to a moving observer; D = Doppler factor
  vec3 relAberrate(vec3 n, out float D) {
    float b = length(uBeta);
    D = 1.0;
    if (b < 1e-6) return n;
    vec3 bh = uBeta / b;
    float c = dot(n, bh);
    float c2 = (c + b) / (1.0 + b * c);
    vec3 p = n - c * bh;
    float pl = length(p);
    D = (1.0 + b * c) * inversesqrt(max(1.0 - b * b, 1e-10));
    return c2 * bh + (pl > 1e-7 ? p / pl : vec3(0.0)) * sqrt(max(0.0, 1.0 - c2 * c2));
  }
  // the reverse: what real direction is seen along unit direction o
  vec3 relSource(vec3 o, out float D) {
    float b = length(uBeta);
    D = 1.0;
    if (b < 1e-6) return o;
    vec3 bh = uBeta / b;
    float c2 = dot(o, bh);
    float c = (c2 - b) / (1.0 - b * c2);
    vec3 p = o - c2 * bh;
    float pl = length(p);
    D = (1.0 + b * c) * inversesqrt(max(1.0 - b * b, 1e-10));
    return c * bh + (pl > 1e-7 ? p / pl : vec3(0.0)) * sqrt(max(0.0, 1.0 - c * c));
  }
  float relPlanckV(float t) { float x = min(26160.0 / max(t, 1.0), 80.0); return 1.0 / max(exp(x) - 1.0, 1e-30); }
  vec3 relBlackbody(float t) {
    float k = clamp(t / 100.0, 10.0, 400.0);
    vec3 c;
    if (k <= 66.0) {
      c = vec3(255.0, 99.4708025861 * log(k) - 161.1195681661, k <= 19.0 ? 0.0 : 138.5177312231 * log(k - 10.0) - 305.0447927307);
    } else {
      c = vec3(329.698727446 * pow(k - 60.0, -0.1332047592), 288.1221695283 * pow(k - 60.0, -0.0755148492), 255.0);
    }
    c = pow(clamp(c / 255.0, 0.0, 1.0), vec3(2.2));
    return c / max(max(c.r, c.g), max(c.b, 1e-6));
  }
`;
