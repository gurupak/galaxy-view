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
import { StarField } from "./real-sky/star-field";
import { SkyLabels } from "./real-sky/sky-labels";
import { SmallBodies } from "./small-bodies";
import { Orbits } from "./orbits";
import { CameraRig, OPENING } from "./camera-rig";
import { setRealistic, sim, viewStore } from "@/lib/store";
import { nowSinceJ2000 } from "@/lib/ephemeris";

/** Single simulation clock; everything animates from sim.time so pause/speed are global. */
function SimClock() {
  useFrame((_, dt) => {
    const s = viewStore.get();
    const step = Math.min(dt, 0.1);
    sim.wall += step;
    if (s.paused) return;
    sim.cine += step;
    // at 1× keep locked to the real clock (no drift from frame timing)
    sim.time = sim.live ? nowSinceJ2000() : sim.time + step * s.timeScale;
  });
  return null;
}

export default function SolarScene({ mode = "explore" }: { mode?: "explore" | "splash" }) {
  // set before children render: splash = cinematic row, explorer = real sky
  const splash = mode === "splash";
  setRealistic(!splash);
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
      camera={{ fov: 42, near: 0.1, far: 2000, position: OPENING.position.toArray() }}
      style={mode === "splash" ? { pointerEvents: "none" } : undefined}
    >
      <color attach="background" args={["#030407"]} />
      {splash && <fog attach="fog" args={["#030407", 70, 190]} />}
      <SimClock />
      <ambientLight intensity={0.05} color="#8899bb" />
      {splash && <hemisphereLight args={["#2a2f40", "#1a120a", 0.12]} />}
      <Suspense fallback={null}>
      <Sky />
      {/* explorer only: catalogue stars, galactic centre, nearby galaxies, clickable labels */}
      {!splash && <StarField />}
      {!splash && <SkyLabels />}
      <Sun realistic={!splash} />
      <Planets />
      {/* the dusty disc is an artistic look for the splash only; the live explorer shows real space */}
      {splash ? <DebrisDisc decorativeRocks /> : <SmallBodies />}
      <Orbits />
        {/* mounts after textures load, so the fly-in starts when the scene is visible */}
        <CameraRig mode={mode} />
      </Suspense>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={splash ? 0.95 : 0.45} luminanceThreshold={splash ? 0.85 : 1.0} luminanceSmoothing={0.2} radius={splash ? 0.62 : 0.35} />
        <Noise opacity={0.035} />
        <Vignette offset={0.25} darkness={0.75} />
      </EffectComposer>
      <AdaptiveDpr pixelated={false} />
    </Canvas>
  );
}
