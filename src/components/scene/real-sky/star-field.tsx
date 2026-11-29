"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { bvToRgb, EQ_TO_SCENE } from "@/lib/sky";
import { STAR_SPRITE_FRAGMENT, STAR_SPRITE_SIZE, starTint } from "./star-sprite";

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
  ${STAR_SPRITE_SIZE}
  void main() {
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww;
    float size;
    starSprite(mag, tint, fovScale, pixelRatio, size, vColor);
    vColor = max(vColor, tint * 0.05);
  }
`;

const fragment = STAR_SPRITE_FRAGMENT;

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
          tint.set(starTint(bvToRgb(raw[i * 5 + 4])), i * 3);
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
