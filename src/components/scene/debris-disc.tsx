"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DISC_INNER, DISC_OUTER } from "@/lib/solar-data";
import { discAngle } from "@/lib/motion";
import { useTexture } from "@react-three/drei";
import { DUST_TEXTURE_COUNT, TEX, dotTexture, polarRingGeometry, prepColorTexture, radialGlowTexture, rng } from "@/lib/textures";
import { sim } from "@/lib/store";

const RING_COUNT = 36;
const BAND_COUNT = 16;

/** Radius profile of the dust: bright & dense inside, thinning out to the edge. */
function density(r: number) {
  const t = (r - DISC_INNER) / (DISC_OUTER - DISC_INNER);
  return Math.max(0, Math.min(1, (1 - t) ** 1.3 * 1.1 - 0.02));
}

/* ------------------------------ dust rings ------------------------------ */
function DustRings() {
  const textures = useTexture(Array.from({ length: DUST_TEXTURE_COUNT }, (_, i) => TEX.dust(i))).map(prepColorTexture);
  const rings = useMemo(() => {
    const r = rng(42);
    const out: { inner: number; outer: number; mid: number; phase: number; tex: number; y: number; opacity: number; geometry: THREE.BufferGeometry }[] = [];
    // log spacing: narrower rings near the Sun where shear is strongest
    const a = Math.log(DISC_INNER), b = Math.log(DISC_OUTER);
    for (let i = 0; i < RING_COUNT; i++) {
      const r0 = Math.exp(a + ((b - a) * i) / RING_COUNT);
      const r1 = Math.exp(a + ((b - a) * (i + 1)) / RING_COUNT);
      const w = r1 - r0;
      out.push({
        inner: Math.max(DISC_INNER * 0.9, r0 - w * 0.45),
        outer: r1 + w * 0.45,
        mid: (r0 + r1) / 2,
        phase: r() * Math.PI * 2,
        tex: Math.floor(r() * textures.length),
        y: 0.002 * i,
        geometry: polarRingGeometry(Math.max(DISC_INNER * 0.9, r0 - w * 0.45), r1 + w * 0.45, 256, 1),
        opacity: 0.12 + 0.8 * density((r0 + r1) / 2),
      });
    }
    return out;
  }, [textures.length]);

  const meshes = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(() => {
    rings.forEach((ring, i) => {
      const m = meshes.current[i];
      if (!m) return;
      m.rotation.z = ring.phase + discAngle(ring.mid);
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.opacity = ring.opacity * (1 - 0.97 * sim.topBlend);
    });
  });

  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      {rings.map((ring, i) => {
                const warm = Math.max(0, 1 - (ring.mid - DISC_INNER) / 32);
        const far = Math.min(1, Math.max(0, (ring.mid - 30) / 45));
        const color = new THREE.Color().setHSL(0.08, 0.18 + 0.25 * warm, 0.42 + 0.18 * warm - 0.22 * far);
        return (
          <mesh
            key={i}
            ref={(m) => {
              meshes.current[i] = m;
            }}
            geometry={ring.geometry}
            position={[0, 0, ring.y]}
            receiveShadow
            renderOrder={-1}
          >
            <meshStandardMaterial
              map={textures[ring.tex]}
              color={color}
              emissive={new THREE.Color("#ff9a4a")}
              emissiveMap={textures[ring.tex]}
              emissiveIntensity={0.03 + 0.4 * warm ** 3}
              transparent
              opacity={ring.opacity}
              depthWrite={false}
              roughness={1}
              metalness={0}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/* ---------------------------- rocks & sparkle ---------------------------- */
function rockGeometry(seed: number) {
  const r = rng(seed);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const p = g.attributes.position;
  const sx = 0.7 + r() * 0.6, sy = 0.55 + r() * 0.4, sz = 0.7 + r() * 0.6;
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + r() * 0.5;
    p.setXYZ(i, p.getX(i) * k * sx, p.getY(i) * k * sy, p.getZ(i) * k * sz);
  }
  g.computeVertexNormals();
  return g;
}

interface Band {
  mid: number;
  rocks: { geo: number; matrices: THREE.Matrix4[] }[];
  boulders: THREE.Matrix4[];
  points: THREE.BufferGeometry;
}

function useBands() {
  return useMemo(() => {
    const r = rng(7);
    const width = (DISC_OUTER + 6 - DISC_INNER) / BAND_COUNT;
    const tmp = new THREE.Object3D();
    const bands: Band[] = [];
    const warm = new THREE.Color("#ffd29a"), cool = new THREE.Color("#b8b2aa");
    for (let b = 0; b < BAND_COUNT; b++) {
      const r0 = DISC_INNER + b * width, r1 = r0 + width;
      const mid = (r0 + r1) / 2;
      const d = density(mid) * 0.8 + 0.2;
      const rocks = [0, 1, 2].map((geo) => ({ geo, matrices: [] as THREE.Matrix4[] }));
      const boulders: THREE.Matrix4[] = [];
      const placeAt = (s: number) => {
        const rad = r0 + r() * width;
        const ang = r() * Math.PI * 2;
        tmp.position.set(Math.cos(ang) * rad, s * 0.5 + r() * 0.08, -Math.sin(ang) * rad);
        tmp.rotation.set(r() * 6.28, r() * 6.28, r() * 6.28);
        tmp.scale.setScalar(s);
        tmp.updateMatrix();
        return tmp.matrix.clone();
      };
      const nSmall = Math.floor(260 * d * (mid / 30 + 0.5));
      for (let i = 0; i < nSmall; i++) rocks[i % 3].matrices.push(placeAt(0.03 + r() ** 3 * 0.12));
      const nBig = Math.floor(9 * d * (mid / 30 + 0.4));
      for (let i = 0; i < nBig; i++) boulders.push(placeAt(0.16 + r() ** 2 * 0.32));

      // fine glittering dust grains
      const nPts = Math.floor(5200 * d * (mid / 30 + 0.4));
      const pos = new Float32Array(nPts * 3), col = new Float32Array(nPts * 3);
      const c = new THREE.Color();
      for (let i = 0; i < nPts; i++) {
        const rad = r0 + r() * width;
        const ang = r() * Math.PI * 2;
        const h = (r() - 0.5) * (r() - 0.5) * 0.5 * Math.min(1.5, rad / 30);
        pos.set([Math.cos(ang) * rad, Math.abs(h) + 0.02, -Math.sin(ang) * rad], i * 3);
        c.copy(cool).lerp(warm, Math.max(0, 1 - (rad - DISC_INNER) / 35)).multiplyScalar((0.45 + r() * 0.55) * Math.max(0.25, 1 - rad / 110));
        col.set([c.r, c.g, c.b], i * 3);
      }
      const points = new THREE.BufferGeometry();
      points.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      points.setAttribute("color", new THREE.BufferAttribute(col, 3));
      bands.push({ mid, rocks, boulders, points });
    }
    return bands;
  }, []);
}

function Instanced({ geometry, material, matrices, castShadow }: { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; castShadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    matrices.forEach((mat, i) => m.setMatrixAt(i, mat));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [matrices]);
  if (!matrices.length) return null;
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} castShadow={castShadow} receiveShadow frustumCulled={false} />;
}

function DebrisBands({ rocks }: { rocks: boolean }) {
  const bands = useBands();
  const geos = useMemo(() => [rockGeometry(1), rockGeometry(2), rockGeometry(3)], []);
  const rockMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#8d8072", roughness: 1, metalness: 0, flatShading: true }), []);
  const boulderMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7d7064", roughness: 1, metalness: 0, flatShading: true }), []);
  const dot = useMemo(() => dotTexture(), []);
  const pointsMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.07,
        map: dot,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [dot]
  );
  const groups = useRef<(THREE.Group | null)[]>([]);
  const firstPoints = useRef<THREE.Points>(null);

  useFrame(() => {
    const pm = firstPoints.current?.material as THREE.PointsMaterial | undefined;
    if (pm) pm.opacity = 0.85 * (1 - 0.85 * sim.topBlend); // one material shared by every band
    bands.forEach((b, i) => {
      const g = groups.current[i];
      if (g) g.rotation.y = discAngle(b.mid);
    });
  });

  return (
    <>
      {bands.map((b, i) => (
        <group
          key={i}
          ref={(g) => {
            groups.current[i] = g;
          }}
        >
          {rocks && b.rocks.map((set) => (
            <Instanced key={set.geo} geometry={geos[set.geo]} material={rockMat} matrices={set.matrices} />
          ))}
          {rocks && <Instanced geometry={geos[i % 3]} material={boulderMat} matrices={b.boulders} castShadow />}
          <points ref={i === 0 ? firstPoints : undefined} geometry={b.points} material={pointsMat} />
        </group>
      ))}
    </>
  );
}

/* --------------------------- glow on the disc ---------------------------- */
function InnerGlow() {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    if (mat.current) mat.current.opacity = 0.4 * (1 - 0.85 * sim.topBlend);
  });
  const tex = useMemo(
    () =>
      radialGlowTexture([
        [0, "rgba(255,210,150,0.9)"],
        [0.15, "rgba(255,170,90,0.45)"],
        [0.45, "rgba(180,110,60,0.12)"],
        [1, "rgba(0,0,0,0)"],
      ]),
    []
  );
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} renderOrder={0}>
      <planeGeometry args={[110, 110]} />
      <meshBasicMaterial ref={mat} map={tex} transparent blending={THREE.AdditiveBlending} depthWrite={false} opacity={0.4} />
    </mesh>
  );
}

/** Dark, mostly opaque floor under the dust so the sky doesn't show through the disc. */
function Floor() {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const tex = useMemo(
    () =>
      radialGlowTexture([
        [0, "rgba(255,255,255,1)"],
        [0.55, "rgba(255,255,255,0.95)"],
        [0.85, "rgba(255,255,255,0.5)"],
        [1, "rgba(255,255,255,0)"],
      ]),
    []
  );
  useFrame(() => {
    if (mat.current) mat.current.opacity = 0.96 * (1 - 0.75 * sim.topBlend);
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} renderOrder={-2}>
      <circleGeometry args={[DISC_OUTER * 1.15, 128]} />
      <meshBasicMaterial ref={mat} map={tex} color="#080604" transparent depthWrite={false} />
    </mesh>
  );
}

/** `decorativeRocks`: the cinematic splash keeps made-up rocks; the explorer shows real small bodies instead. */
export function DebrisDisc({ decorativeRocks = true }: { decorativeRocks?: boolean }) {
  return (
    <>
      <Floor />
      <DustRings />
      <InnerGlow />
      <DebrisBands rocks={decorativeRocks} />
    </>
  );
}
