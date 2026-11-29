"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { MOON_TINT, moonLayout, moonOffset, moonsOf, type MoonInfo } from "@/lib/moons";
import { TEX, prepColorTexture } from "@/lib/textures";
import { CLICK_SLOP, sim, useView, viewStore } from "@/lib/store";

/** All major moons of one body. Rendered inside the parent's moving group, so offsets are planet-centred. */
export function MoonSystem({ parent, parentRadius, ringOuter, planetIndex }: { parent: string; parentRadius: number; ringOuter?: number; planetIndex: number | null }) {
  const moons = useMemo(() => moonsOf(parent), [parent]);
  const showOrbits = useView((s) => (planetIndex !== null && s.focus === planetIndex) || (s.focusMoon !== null && moons.some((m) => m.name === s.focusMoon)));
  return (
    <>
      {moons.map((m) => (
        <Moon key={m.name} moon={m} parentRadius={parentRadius} ringOuter={ringOuter} planetIndex={planetIndex} showOrbit={showOrbits} />
      ))}
    </>
  );
}

function Moon({ moon, parentRadius, ringOuter, planetIndex, showOrbit }: { moon: MoonInfo; parentRadius: number; ringOuter?: number; planetIndex: number | null; showOrbit: boolean }) {
  const map = prepColorTexture(useTexture(TEX.moon));
  const layout = useMemo(() => moonLayout(moon, parentRadius, ringOuter), [moon, parentRadius, ringOuter]);
  const group = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const focused = useView((s) => s.focusMoon === moon.name);
  const uiHidden = useView((s) => s.uiHidden);
  const realistic = sim.realistic;

  useEffect(() => {
    const g = group.current;
    if (g) {
      g.userData.radius = layout.radius;
      sim.moons.set(moon.name, g);
    }
    return () => void sim.moons.delete(moon.name);
  }, [moon.name, layout.radius]);

  useEffect(() => {
    if (!hover) return;
    document.body.style.cursor = "pointer";
    return () => void (document.body.style.cursor = "");
  }, [hover]);

  // the orbit's shape barely changes over years, so trace it once
  const orbit = useMemo(() => {
    if (!realistic) return null;
    const P = Math.abs(moon.periodDays) * 86400;
    const pts = Array.from({ length: 160 }, (_, i) => moonOffset(moon, layout, new THREE.Vector3(), sim.time + (i / 160) * P));
    pts.push(pts[0].clone());
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [moon, layout, realistic]);

  useFrame(() => {
    if (group.current) moonOffset(moon, layout, group.current.position);
  });

  const isTint = MOON_TINT[moon.name];
  return (
    <>
      {orbit && (showOrbit || focused) && (
        <lineLoop geometry={orbit} raycast={() => null}>
          <lineBasicMaterial color="#cfd8ef" transparent opacity={focused ? 0.45 : 0.22} depthWrite={false} />
        </lineLoop>
      )}
      <group
        ref={group}
        onClick={(e) => {
          if (e.delta > CLICK_SLOP) return;
          e.stopPropagation();
          viewStore.set({ focus: planetIndex, focusMoon: moon.name });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[layout.radius, 32, 20]} />
          <meshStandardMaterial map={map} color={isTint ?? "#ffffff"} roughness={1} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.04} />
        </mesh>
        {/* invisible hit target: tiny moons are otherwise impossible to click */}
        <mesh>
          <sphereGeometry args={[Math.max(layout.radius * 2.2, 0.12), 12, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
        {(hover || focused) && !uiHidden && (
          <Html position={[0, layout.radius + 0.25, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
            <div className="whitespace-nowrap rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-medium tracking-wide text-white/85 backdrop-blur">
              {moon.name}
            </div>
          </Html>
        )}
      </group>
    </>
  );
}

/** Scene radius a camera should keep from a moon when flying to it. */
export const moonViewDistance = (r: number) => Math.max(r * 10, 0.9);
