"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { sim } from "@/lib/store";

/**
 * Reusable "living star" effects: animated corona streamers, erupting flares/prominences on the limb,
 * and a lens flare. Everything is coloured from the star's surface temperature and grows as the camera
 * gets closer, so the same component can be dropped on any star in the Milky Way view later.
 */

/** Approximate blackbody colour for a temperature in kelvin (Tanner Helland's fit), as linear RGB. */
export function starColor(tempK: number) {
  const t = tempK / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number) => Math.min(255, Math.max(0, v)) / 255;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
uniform float uTime;
uniform float uNear;     // 0 far away … 1 right next to the star
uniform float uExtent;   // half-size of the quad in star radii
uniform float uStreamers; // 0 = no corona rays (as seen from space), 1 = full cinematic rays
uniform float uFlares;    // prominence strength
uniform vec3 uColor;
uniform vec3 uHot;
varying vec2 vUv;

float hash(float n) { return fract(sin(n) * 43758.5453123); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  float a = hash(i.x + i.y * 57.0), b = hash(i.x + 1.0 + i.y * 57.0);
  float c = hash(i.x + (i.y + 1.0) * 57.0), d = hash(i.x + 1.0 + (i.y + 1.0) * 57.0);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * uExtent;   // in star radii
  float r = length(p);
  if (r < 0.985) discard;                  // the star's own sphere is drawn underneath
  float h = r - 1.0;                       // height above the surface
  float ang = atan(p.y, p.x);
  float t = uTime;

  // corona streamers: angular noise stretched outwards, slowly turning and breathing
  float reach = mix(0.35, 1.6, uNear);
  float s1 = fbm(vec2(ang * 7.0 + t * 0.015, h * 0.6 - t * 0.05));
  float s2 = fbm(vec2(ang * 19.0 - t * 0.02, h * 1.5 - t * 0.09));
  float streak = pow(s1, 3.0) * 1.3 + pow(s2, 4.0) * 0.7;
  float corona = (streak * exp(-h / reach) + 0.18 * exp(-h * 7.0)) * uStreamers;

  // flares / prominences: a few loops that rise from the limb, flicker and fade, then reappear elsewhere
  float flare = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float period = 9.0 + fi * 3.7;
    float cycle = floor((t + fi * 4.1) / period);
    float ph = fract((t + fi * 4.1) / period);
    float a0 = hash(cycle * 13.1 + fi * 7.3) * 6.2831853 - 3.1415926;
    float da = atan(sin(ang - a0), cos(ang - a0));             // wrapped angular distance
    float height = (0.25 + 0.7 * hash(cycle + fi)) * smoothstep(0.0, 0.35, ph) * mix(0.6, 1.0, uNear);
    float width = 0.12 + 0.1 * hash(cycle * 3.0 + fi);
    // arch: brightest along a half-ellipse from the limb up to 'height'
    float x = da / width;
    float archH = height * sqrt(max(0.0, 1.0 - x * x));
    float edge = abs(h - archH) / (0.025 + 0.035 * height);
    float loop = exp(-edge * edge) * step(abs(x), 1.0);
    float jitter = 0.7 + 0.3 * noise(vec2(ang * 40.0, t * 3.0 + fi));
    float life = smoothstep(0.0, 0.15, ph) * (1.0 - smoothstep(0.7, 1.0, ph));
    flare += loop * jitter * life;
  }

  vec3 col = uColor * corona * mix(0.05, 0.42, uNear * uNear) + uHot * flare * mix(0.15, 1.0, uNear) * uFlares;
  float fadeEdge = 1.0 - smoothstep(uExtent * 0.75, uExtent, r); // never show the quad's square edge
  gl_FragColor = vec4(col * fadeEdge, 1.0);
}`;

type Props = {
  /** Star radius in scene units. */
  radius: number;
  /** Surface temperature in kelvin; sets the colour of the corona and flares. */
  temperatureK: number;
  /** Centre of the star (local to the parent group). */
  position?: [number, number, number];
  /** Camera distance (in star radii) where the effects reach full strength. */
  nearRadii?: number;
  /** Camera distance (in star radii) beyond which the effects are at their faintest. */
  farRadii?: number;
  /** Show a camera lens flare when the star is on screen and not hidden behind a body. */
  lensFlare?: boolean;
  /** Strength of the corona rays (0 = sharp disc as seen from space). */
  streamers?: number;
  /** Strength of the prominences on the limb. */
  flares?: number;
};

export function StarFlare({ radius, temperatureK, position = [0, 0, 0], nearRadii = 3.5, farRadii = 16, lensFlare = true, streamers = 1, flares = 1 }: Props) {
  const quad = useRef<THREE.Mesh>(null);
  const extent = 4.5;
  const uniforms = useMemo(() => {
    const base = starColor(temperatureK);
    const hot = base.clone().lerp(new THREE.Color(1, 0.22, 0.08), 0.75); // prominences glow redder (hydrogen-alpha light)
    return {
      uTime: { value: 0 },
      uNear: { value: 0 },
      uExtent: { value: extent },
      uStreamers: { value: streamers },
      uFlares: { value: flares },
      uColor: { value: base.multiplyScalar(1.0) },
      uHot: { value: hot.multiplyScalar(1.2) },
    };
  }, [temperatureK, streamers, flares]);

  const center = useRef(new THREE.Vector3());
  const mat = useRef<THREE.ShaderMaterial>(null);
  useFrame(({ camera }) => {
    const q = quad.current;
    const m = mat.current;
    if (!q || !m) return;
    q.getWorldPosition(center.current);
    const d = camera.position.distanceTo(center.current) / radius;
    const near = 1 - THREE.MathUtils.smoothstep(d, nearRadii, farRadii);
    m.uniforms.uTime.value = sim.wall;
    m.uniforms.uNear.value = near;
    q.quaternion.copy(camera.quaternion); // billboard
  });

  return (
    <group position={position}>
      <mesh ref={quad} raycast={() => null} renderOrder={2}>
        <planeGeometry args={[radius * extent * 2, radius * extent * 2]} />
        <shaderMaterial
          ref={mat}
          vertexShader={vertex}
          fragmentShader={fragment}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      {lensFlare && <LensFlare temperatureK={temperatureK} radius={radius} nearRadii={nearRadii} farRadii={farRadii} />}
    </group>
  );
}

// ---------------------------------------------------------------- lens flare

function ghostTexture(kind: "disc" | "ring" | "hex") {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const m = size / 2;
  if (kind === "disc") {
    const grad = g.createRadialGradient(m, m, 0, m, m, m);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.6, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  } else if (kind === "ring") {
    const grad = g.createRadialGradient(m, m, m * 0.6, m, m, m);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.75, "rgba(255,255,255,0.7)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  } else {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      g[i ? "lineTo" : "moveTo"](m + Math.cos(a) * m * 0.92, m + Math.sin(a) * m * 0.92);
    }
    g.closePath();
    const grad = g.createRadialGradient(m, m, 0, m, m, m);
    grad.addColorStop(0, "rgba(255,255,255,0.25)");
    grad.addColorStop(1, "rgba(255,255,255,0.6)");
    g.fillStyle = grad;
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// position along the star→screen-centre axis (0 = star, 1 = mirrored through the centre), size, colour, texture
const GHOSTS: [number, number, string, "disc" | "ring" | "hex"][] = [
  [0.0, 0.5, "#fff3e0", "disc"],
  [0.35, 0.04, "#8fb8ff", "hex"],
  [0.55, 0.025, "#ffd08a", "disc"],
  [0.7, 0.07, "#7cffc4", "ring"],
  [0.9, 0.035, "#ff9a7a", "hex"],
  [1.1, 0.1, "#9a8cff", "ring"],
  [1.35, 0.05, "#ffe9a8", "hex"],
];

function LensFlare({ temperatureK, radius, nearRadii, farRadii }: { temperatureK: number; radius: number; nearRadii: number; farRadii: number }) {
  const group = useRef<THREE.Group>(null);
  const anchor = useRef<THREE.Object3D>(null);
  const tint = useMemo(() => starColor(temperatureK), [temperatureK]);
  const textures = useMemo(() => ({ disc: ghostTexture("disc"), ring: ghostTexture("ring"), hex: ghostTexture("hex") }), []);
  const st = useRef({ vis: 0, visible: true, frame: 0, ray: new THREE.Raycaster(), v: new THREE.Vector3(), ndc: new THREE.Vector3(), w: new THREE.Vector3() });

  useFrame(({ camera }, dt) => {
    const state = st.current;
    const g = group.current;
    const a = anchor.current;
    if (!g || !a) return;
    a.getWorldPosition(state.w);
    state.ndc.copy(state.w).project(camera);
    const onScreen = state.ndc.z < 1 && Math.abs(state.ndc.x) < 1.15 && Math.abs(state.ndc.y) < 1.15;

    // occlusion: is a planet or moon between the camera and the star? (checked a few times a second)
    if (onScreen && state.frame++ % 6 === 0) {
      const dir = state.v.copy(state.w).sub(camera.position);
      const dist = dir.length();
      state.ray.set(camera.position, dir.normalize());
      state.ray.far = dist - radius * 1.05;
      const targets: THREE.Object3D[] = [...sim.bodies.values(), ...sim.moons.values()];
      const hits = state.ray.intersectObjects(targets, true).filter((h) => (h.object as THREE.Mesh).material && !(h.object as THREE.Mesh & { material: THREE.Material }).material.transparent);
      state.visible = hits.length === 0;
    }
    const d = camera.position.distanceTo(state.w) / radius;
    const near = 1 - THREE.MathUtils.smoothstep(d, nearRadii, farRadii * 2);
    const ghostNear = 1 - THREE.MathUtils.smoothstep(d, nearRadii, nearRadii * 2); // lens ghosts only right next to the star
    const target = onScreen && state.visible ? near * near : 0; // only noticeable when close to the star
    state.vis += (target - state.vis) * Math.min(1, dt * 6);
    g.visible = state.vis > 0.01;
    if (!g.visible) return;

    // place each ghost on a plane just in front of the camera, along the line star → screen centre → beyond
    const aspect = (camera as THREE.PerspectiveCamera).aspect ?? 1;
    const fade = state.vis * (1 - THREE.MathUtils.smoothstep(Math.hypot(state.ndc.x, state.ndc.y), 0.9, 1.25));
    g.children.forEach((child, i) => {
      const [t, size] = GHOSTS[i];
      const x = state.ndc.x * (1 - 2 * t);
      const y = state.ndc.y * (1 - 2 * t);
      child.position.set(x, y, 0.5).unproject(camera);
      g.worldToLocal(child.position);
      const s = size * camera.position.distanceTo(state.v.set(x, y, 0.5).unproject(camera)) * (i === 0 ? 0.6 + 0.8 * near : 1);
      child.scale.set(s / Math.max(1, aspect * 0.6), s / Math.max(1, aspect * 0.6), 1);
      const mat = (child as THREE.Sprite).material as THREE.SpriteMaterial;
      mat.opacity = fade * (i === 0 ? 0.25 : 0.06 * ghostNear);
    });
  });

  return (
    <>
      <object3D ref={anchor} />
      <group ref={group}>
        {GHOSTS.map(([, , color, kind], i) => (
          <sprite key={i} raycast={() => null} renderOrder={10}>
            <spriteMaterial
              map={textures[kind]}
              color={new THREE.Color(color).lerp(tint, 0.35)}
              transparent
              depthTest={false}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </sprite>
        ))}
      </group>
    </>
  );
}
