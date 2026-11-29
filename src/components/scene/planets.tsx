"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { PLANETS, type PlanetDef } from "@/lib/solar-data";
import { moonAngle, planetHeight, planetPosition, spinAngle } from "@/lib/motion";
import { TEX, polarRingGeometry, prepColorTexture } from "@/lib/textures";
import { sim, useView, viewStore } from "@/lib/store";

export { planetHeight };

function EarthClouds({ radius }: { radius: number }) {
  const clouds = useTexture(TEX.earthClouds);
  return (
    <mesh scale={1.012}>
      <sphereGeometry args={[radius, 64, 48]} />
      {/* the cloud map is white-on-black: use it as both colour and alpha */}
      <meshStandardMaterial color="#ffffff" alphaMap={clouds} transparent depthWrite={false} roughness={1} />
    </mesh>
  );
}

function Moons({ def }: { def: PlanetDef }) {
  const map = prepColorTexture(useTexture(TEX.moon));
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    def.moons?.forEach((m, i) => {
      const mesh = refs.current[i];
      if (!mesh) return;
      const a = moonAngle(m);
      mesh.position.set(Math.cos(a) * m.dist, Math.sin(a) * m.dist * 0.08, -Math.sin(a) * m.dist);
    });
  });
  if (!def.moons) return null;
  return (
    <>
      {def.moons.map((m, i) => (
        <mesh
          key={m.name}
          ref={(r) => {
            refs.current[i] = r;
          }}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[m.radius, 24, 16]} />
          <meshStandardMaterial map={map} roughness={1} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.04} />
        </mesh>
      ))}
    </>
  );
}

function Planet({ def, index }: { def: PlanetDef; index: number }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const [hover, setHover] = useState(false);
  const focused = useView((s) => s.focus === index);
  const uiHidden = useView((s) => s.uiHidden);

  const map = prepColorTexture(useTexture(TEX.planet(def.key)));
  const ringMap = useTexture(TEX.saturnRing);
  const ring = useMemo(() => {
    if (!def.ring) return null;
    return {
      geo: polarRingGeometry(def.radius * def.ring.inner, def.radius * def.ring.outer, 192, 1, true),
      map: prepColorTexture(ringMap),
    };
  }, [def, ringMap]);

  useEffect(() => {
    const g = group.current;
    if (g) sim.bodies.set(index, g);
    return () => void sim.bodies.delete(index);
  }, [index]);

  useEffect(() => {
    document.body.style.cursor = hover ? "pointer" : "";
  }, [hover]);

  useFrame(() => {
    if (group.current) planetPosition(def, group.current.position);
    if (body.current) body.current.rotation.y = spinAngle(def.rotationHours, def.spin);
  });

  return (
    <group ref={group}>
      <group rotation={[0, 0, def.tilt]}>
        <mesh
          ref={body}
          castShadow
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            viewStore.set({ focus: index });
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHover(true);
          }}
          onPointerOut={() => setHover(false)}
        >
          <sphereGeometry args={[def.radius, 64, 48]} />
          <meshStandardMaterial map={map} roughness={0.92} metalness={0} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.05} />
          {def.key === "earth" && <EarthClouds radius={def.radius} />}
        </mesh>
        {ring && (
          <mesh geometry={ring.geo} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
            <meshStandardMaterial map={ring.map} transparent alphaTest={0.06} side={THREE.DoubleSide} roughness={1} depthWrite={false} />
          </mesh>
        )}
      </group>
      <Moons def={def} />
      {(hover || focused) && !uiHidden && (
        <Html position={[0, def.radius + 0.5, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-white/90 backdrop-blur">
            {def.name}
          </div>
        </Html>
      )}
    </group>
  );
}

export function Planets() {
  return (
    <>
      {PLANETS.map((p, i) => (
        <Planet key={p.key} def={p} index={i} />
      ))}
    </>
  );
}
