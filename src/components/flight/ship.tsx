"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { radialGlowTexture } from "@/lib/textures";
import { flight } from "@/lib/flight/store";

/*
 * Vanta-class scout, phase 1 placeholder: built from code so flight can be tuned before the Blender model.
 * Original design: flat arrowhead hull with a raised spine, swept delta wings with under-wing pods,
 * two rectangular engine pods with hexagonal nozzles plus a centre booster, twin canted fins.
 * Units are metres; the nose points at -Z. About 47 m long and 34 m across the wing pods.
 */

type Section = { z: number; w: number; h: number; y?: number };

/** 10-point faceted cross-section: ridge, shoulders, flat wing edges, chined belly. */
function ring(w: number, h: number, y: number): [number, number][] {
  const half: [number, number][] = [
    [0, h],
    [0.5 * w, 0.8 * h],
    [w, 0.12 * h],
    [w, -0.12 * h],
    [0.55 * w, -0.65 * h],
    [0, -0.8 * h],
  ];
  const left = half.slice(1, 5).reverse().map(([x, yy]) => [-x, yy] as [number, number]);
  return [...half, ...left].map(([x, yy]) => [x, yy + y]);
}

/** Loft faceted cross-sections into a closed hull. */
function loft(sections: Section[]): THREE.BufferGeometry {
  const rings = sections.map((s) => ring(s.w, s.h, s.y ?? 0).map(([x, y]) => new THREE.Vector3(x, y, s.z)));
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const n = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const A = rings[r], B = rings[r + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(A[i], B[i], B[j]);
      tri(A[i], B[j], A[j]);
    }
  }
  // caps
  for (const [R, flip] of [[rings[0], true], [rings[rings.length - 1], false]] as const) {
    const c = R.reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (flip) tri(c, R[j], R[i]);
      else tri(c, R[i], R[j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Flat polygon (x,z points) extruded between two heights: wings and armour plates. */
function prism(points: [number, number][], y0: number, y1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // shape XY → XZ, extrusion along +Y
  g.translate(0, y0, 0);
  return g;
}

/** Vertical plate in the (z, y) plane at x, for the tail fins. */
function plate(points: [number, number][], thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); // shape x → world z
  g.translate(thickness / 2, 0, 0);
  return g;
}

function useShipParts() {
  return useMemo(() => {
    const hull = loft([
      { z: -24, w: 0.35, h: 0.25, y: 0.1 },
      { z: -16, w: 3.2, h: 1.6, y: 0.3 },
      { z: -6, w: 6, h: 3, y: 0.5 },
      { z: 6, w: 8, h: 3.6, y: 0.6 },
      { z: 16, w: 7.5, h: 3.4, y: 0.6 },
      { z: 21, w: 6.5, h: 3, y: 0.6 },
    ]);
    const spine = loft([
      { z: -10, w: 0.4, h: 0.3, y: 3.1 },
      { z: 0, w: 2.2, h: 1.2, y: 3.6 },
      { z: 14, w: 2.6, h: 1.3, y: 3.6 },
      { z: 19, w: 2.2, h: 1.0, y: 3.3 },
    ]);
    const canopy = loft([
      { z: -16, w: 0.3, h: 0.2, y: 1.7 },
      { z: -12.5, w: 1.5, h: 0.8, y: 2.5 },
      { z: -7.5, w: 1.8, h: 0.9, y: 3.1 },
      { z: -5, w: 1.2, h: 0.5, y: 3.2 },
    ]);
    const pod = loft([
      { z: 8, w: 2.2, h: 1.8 },
      { z: 12, w: 2.9, h: 2.5 },
      { z: 23, w: 2.8, h: 2.4 },
    ]);
    const wingR = prism([[7, -2], [16, 13], [16.5, 18], [7, 18]], -0.35, 0.4);
    const wingL = prism([[-7, -2], [-7, 18], [-16.5, 18], [-16, 13]], -0.35, 0.4);
    const fin = plate([[15, 3.4], [21, 3.4], [22.5, 8], [20, 8]], 0.45);
    const panel = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    return { hull, spine, canopy, pod, wingR, wingL, fin, panel };
  }, []);
}

const nozzles: { x: number; y: number; r: number }[] = [
  { x: -4.8, y: 0.4, r: 1.9 },
  { x: 4.8, y: 0.4, r: 1.9 },
  { x: 0, y: 1.6, r: 1.05 },
];

export function Ship({ group }: { group?: React.RefObject<THREE.Group | null> }) {
  const parts = useShipParts();
  const gl = useThree((s) => s.gl);

  // a soft studio reflection for the metal only (space itself stays black and lights nothing)
  const env = useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return t;
  }, [gl]);
  useEffect(() => () => env.dispose(), [env]);

  const mats = useMemo(() => {
    const metal = (color: string, rough: number, metalness: number) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness, flatShading: true, envMap: env, envMapIntensity: 0.35, emissive: "#0b0d11", side: THREE.DoubleSide });
    return {
      hull: metal("#35383d", 0.55, 0.72),
      armour: metal("#4b4f57", 0.45, 0.7),
      dark: metal("#202226", 0.6, 0.6),
      glass: new THREE.MeshStandardMaterial({ color: "#081018", roughness: 0.08, metalness: 0.9, envMap: env, envMapIntensity: 1.2, emissive: "#0c3550", emissiveIntensity: 0.6, flatShading: true }),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.6, 3.2), toneMapped: false }),
      amber: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.4), toneMapped: false }),
      core: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.5, 2.6), toneMapped: false }),
    };
  }, [env]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const P = (pos: [number, number, number], size: [number, number, number], rotZ = 0, rotY = 0) => (
    <mesh geometry={parts.panel} material={mats.armour} position={pos} scale={size} rotation={[0, rotY, rotZ]} />
  );
  const lead = Math.atan2(9, 15);

  return (
    <group ref={group}>
      <mesh geometry={parts.hull} material={mats.hull} />
      <mesh geometry={parts.spine} material={mats.armour} />
      <mesh geometry={parts.canopy} material={mats.glass} />
      <mesh geometry={parts.wingR} material={mats.hull} />
      <mesh geometry={parts.wingL} material={mats.hull} />
      <mesh geometry={parts.fin} material={mats.armour} position={[5.4, 0, 0]} rotation={[0, 0, -0.22]} />
      <mesh geometry={parts.fin} material={mats.armour} position={[-5.4, 0, 0]} rotation={[0, 0, 0.22]} />
      {/* engine pods + centre booster */}
      {nozzles.slice(0, 2).map((n) => (
        <mesh key={n.x} geometry={parts.pod} material={mats.dark} position={[n.x, n.y, 0]} />
      ))}
      <mesh material={mats.dark} position={[0, 1.6, 21]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.25, 1.4, 4.4, 6]} />
      </mesh>
      {/* hexagonal nozzles with glowing throats */}
      {nozzles.map((n) => (
        <group key={`nz${n.x}`} position={[n.x, n.y, 23.4]}>
          <mesh material={mats.dark} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[n.r, n.r * 1.12, 1.0, 6, 1, true]} />
          </mesh>
          <mesh material={mats.core} position={[0, 0, -0.2]}>
            <circleGeometry args={[n.r * 0.92, 6]} />
          </mesh>
        </group>
      ))}
      {/* under-wing sensor pods */}
      {[-16.2, 16.2].map((x) => (
        <group key={`wp${x}`} position={[x, -0.75, 11]}>
          <mesh material={mats.dark} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.7, 0.7, 13, 8]} />
          </mesh>
          <mesh material={mats.dark} position={[0, 0, -7.2]} rotation={[-Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.7, 1.6, 8]} />
          </mesh>
        </group>
      ))}
      {/* layered armour plates */}
      {P([3.5, 3.45, 2], [2.4, 0.18, 7], -0.16)}
      {P([-3.5, 3.45, 2], [2.4, 0.18, 7], 0.16)}
      {P([3.0, 2.95, -8], [1.9, 0.16, 5], -0.2)}
      {P([-3.0, 2.95, -8], [1.9, 0.16, 5], 0.2)}
      {P([3.8, 3.2, 13], [2.2, 0.2, 5], -0.12)}
      {P([-3.8, 3.2, 13], [2.2, 0.2, 5], 0.12)}
      {P([11, 0.48, 12], [3.2, 0.14, 4.5], 0, 0.1)}
      {P([-11, 0.48, 12], [3.2, 0.14, 4.5], 0, -0.1)}
      {P([0, 4.75, 9], [1.4, 0.3, 4])}
      {/* sensor domes and mast */}
      {[-2.5, 2.5].map((x) => (
        <mesh key={`d${x}`} material={mats.armour} position={[x, 3.9, 9.5]}>
          <sphereGeometry args={[0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      ))}
      {[[0.45, 2.4, 4.5], [-0.35, 1.8, 5.2], [0.05, 3.0, 6]].map(([x, h, z]) => (
        <mesh key={`m${z}`} material={mats.dark} position={[x, 4.7 + h / 2, z]}>
          <cylinderGeometry args={[0.07, 0.09, h, 5]} />
        </mesh>
      ))}
      {/* blue edge lights along the wing leading edges, amber wingtip lights */}
      <mesh material={mats.strip} position={[11.5, 0.42, 5.5]} rotation={[0, lead, 0]}>
        <boxGeometry args={[0.14, 0.12, 17.4]} />
      </mesh>
      <mesh material={mats.strip} position={[-11.5, 0.42, 5.5]} rotation={[0, -lead, 0]}>
        <boxGeometry args={[0.14, 0.12, 17.4]} />
      </mesh>
      {[-16.4, 16.4].map((x) => (
        <mesh key={`a${x}`} material={mats.amber} position={[x, 0.45, 18.1]}>
          <sphereGeometry args={[0.22, 8, 6]} />
        </mesh>
      ))}
      {nozzles.map((n) => (
        <EngineFlame key={`f${n.x}`} position={[n.x, n.y, 23.3]} radius={n.r * 0.85} main={n.r > 1.5} />
      ))}
      <EngineLight />
    </group>
  );
}

// ---------------- engine flame ----------------

const flameVertex = /* glsl */ `
  varying float vAlong;
  varying float vEdge;
  void main() {
    vAlong = position.z; // 0 at the nozzle, 1 at the tip (geometry is unit length)
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vEdge = abs(dot(n, normalize(-mv.xyz))); // 1 facing the camera, 0 at the silhouette
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }
`;
const flameFragment = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform float uTime;
  uniform float uPower;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uEdge;
  uniform float uDiamonds;
  varying float vAlong;
  varying float vEdge;
  void main() {
    #include <logdepthbuf_fragment>
    float a = vAlong;
    vec3 col = mix(uCore, uMid, smoothstep(0.0, 0.35, a));
    col = mix(col, uEdge, smoothstep(0.35, 1.0, a));
    // shock diamonds: bright bands that appear with power
    float bands = pow(0.5 + 0.5 * cos(a * 38.0 - uTime * 2.0), 6.0) * uDiamonds * (1.0 - a);
    float flicker = 0.88 + 0.12 * sin(uTime * 47.0 + a * 23.0) * sin(uTime * 31.0);
    float alpha = pow(1.0 - a, 1.6) * pow(vEdge, 1.4) * flicker * uPower;
    gl_FragColor = vec4(col * (alpha + bands * 0.6), 1.0);
  }
`;

function flameGeometry(radius: number) {
  const g = new THREE.ConeGeometry(radius, 1, 24, 12, true);
  g.rotateX(Math.PI / 2); // apex toward +Z (backwards)
  g.translate(0, 0, 0.5); // base at the nozzle (z = 0), tip at z = 1
  return g;
}

function EngineFlame({ position, radius, main }: { position: [number, number, number]; radius: number; main: boolean }) {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.Sprite>(null);
  const geoOuter = useMemo(() => flameGeometry(radius), [radius]);
  const geoInner = useMemo(() => flameGeometry(radius * 0.55), [radius]);
  const make = (core: THREE.Color, mid: THREE.Color, edge: THREE.Color) =>
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uCore: { value: core }, uMid: { value: mid }, uEdge: { value: edge }, uDiamonds: { value: 0 } },
      vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${flameVertex}`,
      fragmentShader: flameFragment,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  // neon blue ramp: white-hot core #EAFBFF → cyan #4FD8FF → electric blue #1A6BFF
  const matOuter = useMemo(() => make(new THREE.Color(0.8, 1.7, 2.3), new THREE.Color(0.2, 0.6, 1.2), new THREE.Color(0.06, 0.28, 1.0)), []);
  const matInner = useMemo(() => make(new THREE.Color(2.4, 2.8, 3.0), new THREE.Color(1.0, 2.0, 2.6), new THREE.Color(0.25, 0.8, 1.8)), []);
  const glowTex = useMemo(() => radialGlowTexture([[0, "rgba(220,250,255,1)"], [0.25, "rgba(80,200,255,0.55)"], [1, "rgba(20,80,255,0)"]], 128), []);
  useEffect(() => () => [geoOuter, geoInner, matOuter, matInner, glowTex].forEach((x) => x.dispose()), [geoOuter, geoInner, matOuter, matInner, glowTex]);

  useFrame((state) => {
    const s = flight.ship;
    const p = Math.max(0.06, s.thrust) * (flight.boost ? 1.3 : 1);
    const t = state.clock.elapsedTime;
    const len = (main ? 2 : 1.2) + (main ? 33 : 18) * Math.pow(Math.min(1.3, p), 1.1);
    outer.current?.scale.set(1, 1, len);
    inner.current?.scale.set(1, 1, len * 0.55);
    for (const m of [matOuter, matInner]) {
      m.uniforms.uTime.value = t;
      m.uniforms.uPower.value = 0.2 + 0.6 * Math.min(1.3, p);
      m.uniforms.uDiamonds.value = Math.max(0, (p - 0.4) / 0.6);
    }
    const g = radius * (2.2 + 3 * p);
    glow.current?.scale.set(g, g, 1);
  });

  return (
    <group position={position}>
      <mesh ref={outer} geometry={geoOuter} material={matOuter} frustumCulled={false} />
      <mesh ref={inner} geometry={geoInner} material={matInner} frustumCulled={false} />
      <sprite ref={glow} position={[0, 0, 0.4]}>
        <spriteMaterial map={glowTex} blending={THREE.AdditiveBlending} depthWrite={false} transparent toneMapped={false} color={new THREE.Color(1.4, 2.4, 4)} />
      </sprite>
    </group>
  );
}

/** Blue light behind the ship so the engine glow lights the hull and fins. */
function EngineLight() {
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    if (light.current) light.current.intensity = 120 + 4500 * Math.max(0, flight.ship.thrust);
  });
  return <pointLight ref={light} position={[0, 1.5, 31]} color="#4fc8ff" distance={90} decay={2} />;
}
