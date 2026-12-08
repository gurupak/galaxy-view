"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { bvToKelvin, bvToRgb, EQ_TO_SCENE } from "@/lib/sky";
import { STAR_SPRITE_FRAGMENT, STAR_SPRITE_SIZE, starTint } from "./star-sprite";
import { RELATIVITY_GLSL, relativity } from "@/lib/flight/relativity";

/*
 * Every star down to magnitude 7 (≈15,600, about what a dark country sky shows) from the HYG
 * catalogue, at its true J2000 position, brightness and colour. Drawn as points pinned to the
 * far plane so they stay infinitely far away while the camera flies around the Solar System.
 */

// uBeta is zero except in flight mode near light speed, where each star slides forward (aberration),
// shifts colour (Doppler, as a black body of temperature D·T) and changes visible brightness
const vertex = /* glsl */ `
  attribute float mag;
  attribute vec3 tint;
  attribute float temp;
  uniform float pixelRatio;
  uniform float fovScale;
  uniform float uGain;
  // stars drawn elsewhere as real 3D points (the journey's nearby stars), so they aren't drawn twice
  uniform vec3 uHide[HIDE_MAX];
  uniform int uHideN;
  varying vec3 vColor;
  ${STAR_SPRITE_SIZE}
  ${RELATIVITY_GLSL}
  void main() {
    float D;
    vec3 dir = relAberrate(normalize(position), D);
    vec4 p = projectionMatrix * viewMatrix * vec4(dir * length(position) + cameraPosition, 1.0);
    gl_Position = p.xyww;
    float m = mag;
    vec3 tt = tint;
    float floorGain = 1.0;
    if (D != 1.0) {
      // point source: visible flux × D^-2 × (black body at D·T over black body at T, at 550 nm)
      float f = min(relPlanckV(D * temp) / relPlanckV(temp) / (D * D), 30.0); // capped: the eye adapts to glare
      m = mag - 2.5 * log(max(f, 1e-30)) / log(10.0);
      tt = 0.35 + 0.65 * relBlackbody(D * temp);
      floorGain = clamp(f, 0.0, 1.0);
    }
    float size;
    starSprite(m, tt, fovScale, pixelRatio, size, vColor);
    vColor = max(vColor, tt * 0.05 * floorGain) * uGain;
    vec3 n0 = normalize(position);
    for (int i = 0; i < HIDE_MAX; i++) {
      if (i >= uHideN) break;
      if (dot(n0, uHide[i]) > 0.0 && length(cross(n0, uHide[i])) < 1.5e-4) { vColor = vec3(0.0); gl_PointSize = 0.0; }
    }
  }
`;

const fragment = STAR_SPRITE_FRAGMENT;
export const STAR_HIDE_MAX = 48;

function setHidden(u: Record<string, THREE.IUniform>, hide: THREE.Vector3[] | undefined) {
  const list = (hide ?? []).slice(0, STAR_HIDE_MAX);
  list.forEach((v, i) => (u.uHide.value as THREE.Vector3[])[i].copy(v));
  u.uHideN.value = list.length;
  u.uHideList.value = hide;
}

function useStarGeometry() {
  const [geom, setGeom] = useState<THREE.BufferGeometry | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/data/stars.bin")
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (!alive) return;
        const raw = new Float32Array(buf);
        const n = raw.length / 5;
        const pos = new Float32Array(n * 3), mag = new Float32Array(n), tint = new Float32Array(n * 3), temp = new Float32Array(n);
        const v = new THREE.Vector3();
        for (let i = 0; i < n; i++) {
          v.set(raw[i * 5], raw[i * 5 + 1], raw[i * 5 + 2]).applyMatrix3(EQ_TO_SCENE);
          pos.set([v.x, v.y, v.z], i * 3);
          mag[i] = raw[i * 5 + 3];
          tint.set(starTint(bvToRgb(raw[i * 5 + 4])), i * 3);
          temp[i] = bvToKelvin(raw[i * 5 + 4]);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("mag", new THREE.BufferAttribute(mag, 1));
        g.setAttribute("tint", new THREE.BufferAttribute(tint, 3));
        g.setAttribute("temp", new THREE.BufferAttribute(temp, 1));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
        setGeom(g);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => () => geom?.dispose(), [geom]);
  return geom;
}

/**
 * `fade` (optional, read every frame) scales brightness. `hide`: unit directions (scene axes) of
 * catalogue stars to leave out, because the caller draws them itself (at most STAR_HIDE_MAX).
 */
export function StarField({ fade, hide }: { fade?: () => number; hide?: THREE.Vector3[] } = {}) {
  const geom = useStarGeometry();
  const gl = useThree((s) => s.gl);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          pixelRatio: { value: 1 },
          fovScale: { value: 1 },
          uGain: { value: 1 },
          uHide: { value: Array.from({ length: STAR_HIDE_MAX }, () => new THREE.Vector3()) },
          uHideN: { value: 0 },
          uHideList: { value: undefined as THREE.Vector3[] | undefined }, // not a GLSL uniform: what uHide was last filled from
          ...relativity,
        },
        defines: { HIDE_MAX: STAR_HIDE_MAX },
        vertexShader: vertex,
        fragmentShader: fragment,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);
  const points = useRef<THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>>(null);
  useFrame(({ camera }) => {
    const u = points.current?.material.uniforms;
    if (!u) return;
    u.pixelRatio.value = gl.getPixelRatio();
    u.uGain.value = fade ? fade() : 1;
    if (hide !== u.uHideList.value) setHidden(u, hide);
    // zooming in (narrower field) makes stars a touch larger, like a telescope
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 42;
    u.fovScale.value = Math.min(1.6, Math.max(1, 42 / fov) ** 0.3);
  });
  if (!geom) return null;
  return <points ref={points} geometry={geom} material={material} renderOrder={-9} frustumCulled={false} />;
}
