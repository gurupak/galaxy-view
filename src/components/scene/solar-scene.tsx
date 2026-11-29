"use client";

import { Suspense } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { AdaptiveDpr } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { Sun } from "./sun";
import { Planets } from "./planets";
import { DebrisDisc } from "./debris-disc";
import { Sky } from "./sky";
import { Orbits } from "./orbits";
import { CameraRig, OPENING } from "./camera-rig";
import { sim, viewStore } from "@/lib/store";

/** Single simulation clock; everything animates from sim.time so pause/speed are global. */
function SimClock() {
  useFrame((_, dt) => {
    const s = viewStore.get();
    if (!s.paused) sim.time += Math.min(dt, 0.1) * s.timeScale;
  });
  return null;
}

export default function SolarScene({ mode = "explore" }: { mode?: "explore" | "splash" }) {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
      camera={{ fov: 42, near: 0.1, far: 2000, position: OPENING.position.toArray() }}
      onPointerMissed={() => viewStore.get().focus !== null && viewStore.set({ focus: null })}
      style={mode === "splash" ? { pointerEvents: "none" } : undefined}
    >
      <color attach="background" args={["#030407"]} />
      <fog attach="fog" args={["#030407", 70, 190]} />
      <SimClock />
      <ambientLight intensity={0.05} color="#8899bb" />
      <hemisphereLight args={["#2a2f40", "#1a120a", 0.12]} />
      <Suspense fallback={null}>
      <Sky />
      <Sun />
      <Planets />
      <DebrisDisc />
      <Orbits />
        {/* mounts after textures load, so the fly-in starts when the scene is visible */}
        <CameraRig mode={mode} />
      </Suspense>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.95} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.62} />
        <Noise opacity={0.035} />
        <Vignette offset={0.25} darkness={0.75} />
      </EffectComposer>
      <AdaptiveDpr pixelated={false} />
    </Canvas>
  );
}
