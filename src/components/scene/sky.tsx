"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { TEX, prepColorTexture } from "@/lib/textures";
import { RELATIVITY_GLSL, relativity } from "@/lib/flight/relativity";

/*
 * The real sky: Solar System Scope's star map (built from ESO/Gaia imagery), an equirectangular
 * map in GALACTIC coordinates. Each fragment's view direction is converted
 * scene → ecliptic → equatorial (J2000) → galactic, so the Milky Way, the galactic centre in
 * Sagittarius and the Magellanic Clouds sit where they really are relative to the planets.
 */

// scene axes: x = ecliptic x (vernal equinox), y = ecliptic north, -z = ecliptic y
const SCENE_TO_ECL = new THREE.Matrix3().set(1, 0, 0, 0, 0, -1, 0, 1, 0);
const OBLIQUITY = 23.4392811 * (Math.PI / 180);
const ECL_TO_EQ = new THREE.Matrix3().set(
  1, 0, 0,
  0, Math.cos(OBLIQUITY), -Math.sin(OBLIQUITY),
  0, Math.sin(OBLIQUITY), Math.cos(OBLIQUITY)
);
// IAU J2000 equatorial → galactic rotation
const EQ_TO_GAL = new THREE.Matrix3().set(
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.44482963, 0.7469822445,
  -0.867666149, -0.1980763734, 0.4559837762
);
const SCENE_TO_GAL = new THREE.Matrix3().multiplyMatrices(EQ_TO_GAL, new THREE.Matrix3().multiplyMatrices(ECL_TO_EQ, SCENE_TO_ECL));

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D map;
  uniform mat3 toGal;
  uniform float gain;
  varying vec3 vDir;
  const float PI = 3.141592653589793;
  ${RELATIVITY_GLSL}
  void main() {
    // near light speed (flight mode only) each pixel shows light from further back, colour-shifted
    float D;
    vec3 src = relSource(normalize(vDir), D);
    vec3 g = toGal * src;
    float l = atan(g.y, g.x);          // galactic longitude
    float b = asin(clamp(g.z, -1.0, 1.0)); // galactic latitude
    // this map: l = 0 at the centre, increasing to the left; south at the top
    vec2 uv = vec2(fract(0.5 - l / (2.0 * PI)), 0.5 - b / PI);
    // seam-safe gradients: take derivatives from a copy that doesn't wrap at the map edge
    vec2 uv2 = vec2(fract(uv.x + 0.5) - 0.5, uv.y);
    vec2 dx = dFdx(uv), dy = dFdy(uv), dx2 = dFdx(uv2), dy2 = dFdy(uv2);
    if (dot(dx2, dx2) + dot(dy2, dy2) < dot(dx, dx) + dot(dy, dy)) { dx = dx2; dy = dy2; }
    vec3 c = textureGrad(map, uv, dx, dy).rgb * gain;
    if (D != 1.0) {
      // treat the Milky Way's light as ~5,000 K starlight; surface brightness follows the shifted black body
      c *= relBlackbody(D * 5000.0) / relBlackbody(5000.0) * min(relPlanckV(D * 5000.0) / relPlanckV(5000.0), 8.0);
    }
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** `fade` (optional, read every frame) scales the brightness, used by the zoom out as we leave the Sun. */
const setGain = (m: THREE.ShaderMaterial, v: number) => void (m.uniforms.gain.value = v);

export function Sky({ fade }: { fade?: () => number } = {}) {
  const map = useTexture(TEX.milkyWay);
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: prepColorTexture(map) }, toGal: { value: SCENE_TO_GAL }, gain: { value: 3.2 }, ...relativity },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
  }, [map]);
  useFrame(() => {
    if (fade) setGain(material, 3.2 * fade());
  });
  return (
    <mesh renderOrder={-10} frustumCulled={false} material={material}>
      <sphereGeometry args={[1, 64, 32]} />
    </mesh>
  );
}
