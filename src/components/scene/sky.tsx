"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useTexture } from "@react-three/drei";
import { TEX, dotTexture, prepColorTexture, rng } from "@/lib/textures";

const R = 1400;
const TINTS = ["#ffffff", "#dfe8ff", "#fff1dc", "#ffd9b0", "#cfdcff"].map((c) => new THREE.Color(c));

/** Crisp star points: half spread evenly, half crowded toward the galactic band (local y≈0). */
function starLayer(count: number, seed: number, bandShare: number, bright: [number, number]) {
  const r = rng(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const theta = r() * Math.PI * 2;
    let y = r() * 2 - 1;
    if (r() < bandShare) y = (r() + r() + r() - 1.5) * 0.28;
    const k = Math.sqrt(1 - y * y);
    pos.set([Math.cos(theta) * k * R, y * R, Math.sin(theta) * k * R], i * 3);
    c.copy(TINTS[Math.floor(r() * TINTS.length)]).multiplyScalar(bright[0] + r() * (bright[1] - bright[0]));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

// Orient the galactic band so it crosses the top-down view diagonally (like the 2nd reference).
const SKY_QUAT = (() => {
  const view = new THREE.Vector3(0.09, -0.85, -0.52).normalize();
  const across = new THREE.Vector3(1, 0, 0.6).normalize();
  const normal = new THREE.Vector3().crossVectors(view, across).normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
})();

/** Distant sky: Milky Way band (texture) + three layers of point stars. */
export function Sky() {
  const tex = prepColorTexture(useTexture(TEX.milkyWay));
  const dot = useMemo(() => dotTexture(), []);
  const layers = useMemo(
    () => [
      { geo: starLayer(26000, 1, 0.55, [0.25, 0.75]), size: 1.3 },
      { geo: starLayer(3500, 2, 0.4, [0.6, 1.1]), size: 2.1 },
      { geo: starLayer(260, 3, 0.3, [1.0, 1.6]), size: 4.5 },
    ],
    []
  );
  return (
    <group quaternion={SKY_QUAT}>
      <mesh renderOrder={-10}>
        <sphereGeometry args={[R + 50, 64, 32]} />
        <meshBasicMaterial map={tex} side={THREE.BackSide} depthWrite={false} fog={false} color={new THREE.Color(0.9, 0.9, 0.95)} />
      </mesh>
      {layers.map((l, i) => (
        <points key={i} geometry={l.geo} renderOrder={-9}>
          <pointsMaterial size={l.size} sizeAttenuation={false} vertexColors map={dot} transparent depthWrite={false} fog={false} blending={THREE.AdditiveBlending} />
        </points>
      ))}
    </group>
  );
}
