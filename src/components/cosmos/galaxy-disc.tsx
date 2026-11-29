"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { KPC_LY } from "@/lib/cosmos";
import type { Arm } from "@/lib/galaxy-model";

/*
 * The smooth light of a spiral galaxy, worked out per pixel from the same arm model the particles
 * use: an exponential disc, spiral arms (log spirals) that are clumpy and blue-white with pink
 * star-forming knots, dark dust lanes hugging the arms' inner edges, a golden bar and bulge.
 * A few thin stacked layers give the disc a little thickness when seen at an angle; particles on
 * top add the sparkle and the 3D bulge. Coordinates: the galaxy's own frame, light years.
 */

const MAX_ARMS = 6;

const vertex = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy / ${KPC_LY.toFixed(2)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform vec4 armA[${MAX_ARMS}]; // rRef (kpc), betaRef (deg), tan(pitch), weight
  uniform vec4 armB[${MAX_ARMS}]; // from (deg), to (deg), half width (kpc), unused
  uniform int armCount;
  uniform float opacity;
  uniform float dustK;
  uniform float rd;       // disc scale length, kpc
  uniform float rMax;     // edge of the disc, kpc
  uniform vec2 barAxis;   // unit vector along the bar
  uniform vec2 barSize;   // bar sigma along / across, kpc
  uniform float bulge;    // bulge sigma, kpc
  uniform float seed;
  varying vec2 vP;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + seed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }

  void main() {
    float R = max(length(vP), 1e-3);
    if (R > rMax * 1.25) discard;
    float beta = degrees(atan(vP.y, -vP.x));
    float arms = 0.0, dust = 0.0, core = 0.0;
    for (int i = 0; i < ${MAX_ARMS}; i++) {
      if (i >= armCount) break;
      vec4 A = armA[i];
      vec4 B = armB[i];
      float ba = A.y - degrees(log(R / A.x) / A.z);
      float ext = smoothstep(B.x - 25.0, B.x + 25.0, ba) * (1.0 - smoothstep(B.y - 25.0, B.y + 25.0, ba));
      if (ext <= 0.0) continue;
      float d = mod(beta - ba + 180.0, 360.0) - 180.0;
      float dist = R * radians(d) * sin(atan(A.z)); // kpc across the arm; negative = inner side
      // arms wander a little, so they don't look drawn with a compass
      dist += (fbm(vP * 0.9 + float(i) * 7.0) - 0.5) * 0.5;
      float w = B.z * (1.05 + 0.08 * R);
      arms += A.w * ext * exp(-dist * dist / (2.0 * w * w));
      core += A.w * ext * exp(-dist * dist / (2.0 * 0.3 * w * 0.3 * w));
      float dd = dist + 0.9 * w;
      dust += ext * exp(-dd * dd / (2.0 * 0.42 * w * 0.42 * w));
    }
    float armEnv = exp(-max(R - 4.0, 0.0) / 3.0) * smoothstep(2.4, 3.8, R);
    float disc = exp(-R / rd) * (0.3 + 0.7 * smoothstep(2.0, 4.2, R));
    vec2 bv = vec2(dot(vP, barAxis), dot(vP, vec2(-barAxis.y, barAxis.x)));
    float bar = exp(-0.5 * (bv.x * bv.x / (barSize.x * barSize.x) + bv.y * bv.y / (barSize.y * barSize.y)));
    float blg = exp(-0.5 * R * R / (bulge * bulge));

    float clump = fbm(vP * 1.4);
    float fine = fbm(vP * 5.0 + 4.0);
    vec3 young = vec3(0.62, 0.76, 1.0);
    vec3 old = vec3(1.0, 0.74, 0.44);
    vec3 sun = vec3(1.0, 0.88, 0.72);
    vec3 pink = vec3(1.0, 0.3, 0.45);

    vec3 col = sun * disc * (0.6 + 0.6 * fine) * 0.45;
    col += young * pow(arms, 1.4) * armEnv * (0.3 + 1.5 * clump * clump) * 1.7;
    col += vec3(0.85, 0.92, 1.0) * core * armEnv * smoothstep(0.55, 0.8, fine) * 1.6;
    // pink H II regions: patchy, right on the arms
    col += pink * core * armEnv * smoothstep(0.6, 0.78, fbm(vP * 4.5 + 31.0)) * 3.2;
    col += old * (bar * 1.7 + blg * 3.2);

    // dust: lanes on the inner edges of the arms, broken up by noise; and the bar's two leading lanes
    float lanes = dust * armEnv * (0.45 + 0.9 * fbm(vP * 3.1 + 9.0));
    float barLane = exp(-0.5 * pow((abs(bv.y) - barSize.y * 1.15) / (barSize.y * 0.35), 2.0)) * smoothstep(barSize.x * 2.6, barSize.x * 0.6, abs(bv.x));
    float tau = clamp(lanes * 1.7 + barLane * 0.6, 0.0, 0.95) * dustK;
    col *= 1.0 - tau;
    col *= 1.0 - smoothstep(rMax * 0.85, rMax * 1.25, R);
    gl_FragColor = vec4(col * opacity, 1.0);
  }
`;

export interface DiscSpec {
  arms: Arm[];
  rd: number;
  rMax: number;
  barAngle: number; // degrees, measured like β
  barHalfLength: number; // kpc
  bulge: number; // kpc
  seed: number;
}

/** Stacked layers: [height above the mid-plane in kpc, weight]. Thin, like a real disc. */
const LAYERS: [number, number][] = [
  [0, 0.46],
  [0.12, 0.17],
  [-0.12, 0.17],
  [0.3, 0.1],
  [-0.3, 0.1],
];

export function useDiscMaterials(spec: DiscSpec) {
  const mats = useMemo(() => {
    const A = Array.from({ length: MAX_ARMS }, (_, i) => {
      const a = spec.arms[i];
      return a ? new THREE.Vector4(a.rRef, a.betaRef, Math.tan((a.pitch * Math.PI) / 180), a.weight) : new THREE.Vector4(1, 0, 1, 0);
    });
    const B = Array.from({ length: MAX_ARMS }, (_, i) => {
      const a = spec.arms[i];
      return a ? new THREE.Vector4(a.from, a.to, a.width, 0) : new THREE.Vector4(0, 0, 1, 0);
    });
    const ba = (spec.barAngle * Math.PI) / 180;
    return LAYERS.map(
      ([, w], i) =>
        new THREE.ShaderMaterial({
          uniforms: {
            armA: { value: A },
            armB: { value: B },
            armCount: { value: spec.arms.length },
            opacity: { value: 0 },
            dustK: { value: i === 0 ? 1 : 0.6 },
            rd: { value: spec.rd },
            rMax: { value: spec.rMax },
            barAxis: { value: new THREE.Vector2(-Math.cos(ba), Math.sin(ba)) },
            barSize: { value: new THREE.Vector2(spec.barHalfLength * 0.42, spec.barHalfLength * 0.13) },
            bulge: { value: spec.bulge },
            seed: { value: spec.seed * 0.137 },
            weight: { value: w },
          },
          vertexShader: vertex,
          fragmentShader: fragment,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          side: THREE.DoubleSide,
        })
    );
  }, [spec]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  return mats;
}

/** Sets every layer's brightness (call from a frame loop). */
export function setDiscOpacity(mats: THREE.ShaderMaterial[], opacity: number) {
  mats.forEach((m) => (m.uniforms.opacity.value = opacity * m.uniforms.weight.value));
}

export function GalaxyDisc({ spec, mats }: { spec: DiscSpec; mats: THREE.ShaderMaterial[] }) {
  const size = spec.rMax * 2.6 * KPC_LY;
  return (
    <>
      {LAYERS.map(([z], i) => (
        <mesh key={i} position={[0, 0, z * KPC_LY]} material={mats[i]} renderOrder={3} frustumCulled={false}>
          <planeGeometry args={[size, size, 1, 1]} />
        </mesh>
      ))}
    </>
  );
}
