"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { PLANETS, type PlanetDef } from "@/lib/solar-data";
import { planetHeight, planetPosition, spinAngle } from "@/lib/motion";
import { poleFromMoons } from "@/lib/moons";
import { MoonSystem } from "./moons";
import { TEX, polarRingGeometry, prepColorTexture } from "@/lib/textures";
import { CLICK_SLOP, sim, useView, viewStore } from "@/lib/store";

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

function Planet({ def, index }: { def: PlanetDef; index: number }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const [hover, setHover] = useState(false);
  const focused = useView((s) => s.focus === index);
  const uiHidden = useView((s) => s.uiHidden);

  const map = prepColorTexture(useTexture(TEX.planet(def.key)));
  const realistic = sim.realistic;
  // in the explorer, tilt each planet to its real pole (taken from its moons' orbit plane), so rings and moons line up
  const pole = useMemo(() => {
    const n = realistic ? poleFromMoons(def.key) : null;
    return n ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n) : null;
  }, [def.key, realistic]);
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
    <group
      ref={group}
      onClick={(e) => {
        if (e.delta > CLICK_SLOP) return; // the pointer was dragged to orbit, not clicked
        e.stopPropagation();
        viewStore.set({ focus: index });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
      }}
      onPointerOut={() => setHover(false)}
    >
      {/* invisible, larger hit target so small or distant planets are easy to click */}
      <mesh>
        <sphereGeometry args={[Math.max(def.radius * 1.25, 0.45), 16, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <group rotation={pole ? undefined : [0, 0, def.tilt]} quaternion={pole ?? undefined}>
        <mesh ref={body} castShadow receiveShadow>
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
      <MoonSystem parent={def.key} parentRadius={def.radius} ringOuter={def.ring?.outer} planetIndex={index} />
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
