"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useTexture } from "@react-three/drei";
import { TEX, prepColorTexture, radialGlowTexture } from "@/lib/textures";
import { SUN_CENTER_Y, SUN_RADIUS, SUN_ROTATION_HOURS } from "@/lib/solar-data";
import { spinAngle } from "@/lib/motion";
import { StarFlare } from "./star-flare";
import { CLICK_SLOP, sim, viewStore } from "@/lib/store";

const noRaycast = () => null;

export const SUN_Y = SUN_CENTER_Y;
export const LIGHT_Y = 9; // light sits above the Sun so shadows are long but finite (artistic cheat)

/** `realistic` (explorer): no dust haze, and the light sits at the Sun's centre like the real thing. */
export function Sun({ realistic = false }: { realistic?: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  const corona = useRef<THREE.Sprite>(null);
  const tex = prepColorTexture(useTexture(TEX.sun));
  const glow = useMemo(
    () =>
      radialGlowTexture([
        [0, "rgba(255,236,190,1)"],
        [0.12, "rgba(255,200,120,0.85)"],
        [0.3, "rgba(255,150,60,0.35)"],
        [0.6, "rgba(200,90,30,0.08)"],
        [1, "rgba(0,0,0,0)"],
      ]),
    []
  );
  const haze = useMemo(
    () =>
      radialGlowTexture([
        [0, "rgba(255,170,90,0.5)"],
        [0.4, "rgba(160,90,40,0.15)"],
        [1, "rgba(0,0,0,0)"],
      ]),
    []
  );

  const hazeMat = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    const t = sim.wall;
    if (hazeMat.current) hazeMat.current.opacity = 0.08 * (1 - 0.7 * sim.topBlend);
    if (mesh.current) mesh.current.rotation.y = spinAngle(SUN_ROTATION_HOURS, 0.1);
    if (corona.current) {
      const s = SUN_RADIUS * (realistic ? 1.5 : 7.5 - 2.5 * sim.topBlend) * (1 + Math.sin(t * 0.7) * 0.015 + Math.sin(t * 1.9) * 0.01);
      corona.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      {/* only the Sun's sphere is clickable: the glow sprites are huge and would swallow clicks meant for empty space or planets */}
      <mesh
        ref={mesh}
        position={[0, SUN_Y, 0]}
        userData={{ body: -1 }}
        onClick={(e) => {
          if (e.delta > CLICK_SLOP) return; // the pointer was dragged to orbit, not clicked
          e.stopPropagation();
          viewStore.set({ focus: -1 });
        }}
      >
        <sphereGeometry args={[SUN_RADIUS, 96, 64]} />
        {/* explorer: bright enough to bloom a little, but the granulation stays visible; splash: blown-out cinematic */}
        <meshBasicMaterial map={tex} color={realistic ? new THREE.Color(1.55, 1.45, 1.3) : new THREE.Color(12, 10, 9)} toneMapped={false} />
      </mesh>
      <sprite ref={corona} position={[0, SUN_Y, 0]} raycast={noRaycast}>
        <spriteMaterial map={glow} blending={THREE.AdditiveBlending} depthWrite={false} transparent toneMapped={false} color={realistic ? new THREE.Color(0.5, 0.42, 0.3) : new THREE.Color(2.6, 1.7, 1.0)} />
      </sprite>
      {/* living corona: streamers, erupting prominences and a lens flare, stronger as the camera nears */}
      <StarFlare radius={SUN_RADIUS} temperatureK={5772} position={[0, SUN_Y, 0]} streamers={realistic ? 0 : 1} flares={realistic ? 0.45 : 1} lensFlare={!realistic} />
      {/* wide warm haze that lights up the dust around the Sun */}
      {!realistic && (
        <sprite position={[4, SUN_Y + 6, -10]} scale={[120, 60, 1]} raycast={noRaycast}>
          <spriteMaterial ref={hazeMat} map={haze} blending={THREE.AdditiveBlending} depthWrite={false} transparent opacity={0.08} />
        </sprite>
      )}
      <pointLight
        position={[0, realistic ? SUN_Y : LIGHT_Y, 0]}
        intensity={1900}
        decay={1.5}
        distance={0}
        color="#ffe2b8"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0008}
        shadow-normalBias={0.03}
        shadow-camera-near={1}
        shadow-camera-far={220}
      />
      {/* a second, shadowless light from the Sun's center keeps the near disc glowing */}
      {!realistic && <pointLight position={[0, SUN_Y, 0]} intensity={400} decay={2} color="#ffb070" />}
    </group>
  );
}
