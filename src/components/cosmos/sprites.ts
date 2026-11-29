import * as THREE from "three";
import type { ParticleSet } from "@/lib/galaxy-model";

/*
 * Soft sprites with a real size in light years, for galaxy particles (each one stands for millions
 * of stars). When a sprite shrinks below a pixel its light is spread over the pixel instead of
 * vanishing, so a galaxy keeps its total brightness from close up to millions of light years away.
 * When the camera gets inside a sprite it fades, so flying through the disc never shows blobs.
 */

const vertex = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float pxScale;   // pixels per world unit at distance 1 (viewport height / (2 tan(fov/2)))
  uniform float unitScale; // world units per light year in this layer (the group scale)
  uniform float pixelRatio;
  uniform float opacity;
  uniform float maxPx;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1e-9);
    float worldSize = size * unitScale;
    float px = worldSize * pxScale / dist;
    // conserve light below 1.2 px, cap the size of huge sprites
    float fluxK = px < 1.2 ? (px * px) / (1.44) : 1.0;
    float near = smoothstep(0.6, 2.5, dist / worldSize);
    gl_PointSize = clamp(px, 1.2, maxPx) * pixelRatio;
    vColor = color;
    vAlpha = opacity * fluxK * near;
  }
`;

const lightFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    float a = exp(-r2 * 4.5) * vAlpha;
    if (a < 0.002) discard;
    gl_FragColor = vec4(vColor * a, 1.0);
  }
`;

const dustFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    float a = exp(-r2 * 3.0) * vAlpha * vColor.r;
    if (a < 0.002) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
  }
`;

export function particleGeometry(p: ParticleSet) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p.position, 3));
  g.setAttribute("color", new THREE.BufferAttribute(p.color, 3));
  g.setAttribute("size", new THREE.BufferAttribute(p.size, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

export function spriteMaterial(kind: "light" | "dust", gain = 1) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      pxScale: { value: 800 },
      unitScale: { value: 1 },
      pixelRatio: { value: 1 },
      opacity: { value: gain },
      maxPx: { value: 90 },
    },
    vertexShader: vertex,
    fragmentShader: kind === "light" ? lightFragment : dustFragment,
    depthWrite: false,
    depthTest: false,
    transparent: true,
  });
  if (kind === "light") {
    m.blending = THREE.AdditiveBlending;
  } else {
    // darken what is already drawn: dst × (1 − a)
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.ZeroFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  return m;
}

/** Per-frame uniforms for a sprite material: pass the group's world scale (1/D for ly layers). */
export function updateSprite(m: THREE.ShaderMaterial, pxScale: number, unitScale: number, pixelRatio: number, opacity: number) {
  m.uniforms.pxScale.value = pxScale;
  m.uniforms.unitScale.value = unitScale;
  m.uniforms.pixelRatio.value = pixelRatio;
  m.uniforms.opacity.value = opacity;
}
