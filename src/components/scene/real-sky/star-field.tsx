"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { bvToRgb, EQ_TO_SCENE } from "@/lib/sky";

/*
 * Every star down to magnitude 7 (≈15,600, about what a dark country sky shows) from the HYG
 * catalogue, at its true J2000 position, brightness and colour. Drawn as points pinned to the
 * far plane so they stay infinitely far away while the camera flies around the Solar System.
 */

const vertex = /* glsl */ `
  attribute float mag;
  attribute vec3 tint;
  uniform float pixelRatio;
  uniform float fovScale;
  varying vec3 vColor;
  varying float vCore;
  void main() {
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww;
    // flux relative to a magnitude-6 star; size grows gently, brightness carries the rest
    float flux = pow(10.0, -0.4 * (mag - 6.0));
    float size = clamp(1.6 + 1.1 * log2(1.0 + flux), 1.6, 9.0) * fovScale;
    gl_PointSize = size * pixelRatio;
    vCore = size;
    vColor = tint * clamp(0.22 * pow(flux, 0.62), 0.05, 6.0);
  }
`;

const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vCore;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    // tight core + soft halo (a seeing disc), so bright stars bloom without looking like balls
    float a = exp(-r2 * 9.0) + 0.18 * exp(-r2 * 2.2);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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
        const pos = new Float32Array(n * 3), mag = new Float32Array(n), tint = new Float32Array(n * 3);
        const v = new THREE.Vector3();
        for (let i = 0; i < n; i++) {
          v.set(raw[i * 5], raw[i * 5 + 1], raw[i * 5 + 2]).applyMatrix3(EQ_TO_SCENE);
          pos.set([v.x, v.y, v.z], i * 3);
          mag[i] = raw[i * 5 + 3];
          // the eye sees star colours weakly: keep the hue, pull a little toward white
          const [r, g, b] = bvToRgb(raw[i * 5 + 4]);
          const m = Math.max(r, g, b);
          tint.set([0.35 + 0.65 * (r / m), 0.35 + 0.65 * (g / m), 0.35 + 0.65 * (b / m)], i * 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("mag", new THREE.BufferAttribute(mag, 1));
        g.setAttribute("tint", new THREE.BufferAttribute(tint, 3));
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

export function StarField() {
  const geom = useStarGeometry();
  const gl = useThree((s) => s.gl);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { pixelRatio: { value: 1 }, fovScale: { value: 1 } },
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
    // zooming in (narrower field) makes stars a touch larger, like a telescope
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 42;
    u.fovScale.value = Math.min(1.6, Math.max(1, 42 / fov) ** 0.3);
  });
  if (!geom) return null;
  return <points ref={points} geometry={geom} material={material} renderOrder={-9} frustumCulled={false} />;
}
