"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import * as THREE from "three";
import { smooth, useCosmos } from "@/lib/cosmos";
import { Sky } from "@/components/scene/sky";
import { CosmicRig } from "./cosmic-rig";
import { SolarTrueScale } from "./solar-true-scale";
import { NearbyStars } from "./nearby-stars";
import { MilkyWay } from "./milky-way";
import { LocalGroup } from "./local-group";
import { cview } from "./view";
import { WakeOnResume } from "@/components/scene/wake-on-resume";

/** The real sky photo only holds near the Sun: fade it as we leave the neighbourhood. */
const skyFade = () => 1 - smooth(1.8, 3.0, cview.logD);

/**
 * The zoom-out canvas, layered over the Solar System canvas and cross-faded with it.
 * Space as seen from space: black, no haze; only gentle bloom for bright cores.
 */
export default function CosmicScene({ member }: { member: boolean }) {
  const mode = useCosmos((s) => s.mode);
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={mode === "solar" ? "never" : "always"}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      camera={{ fov: 50, near: 1e-4, far: 1e4, position: [0, 0, 1] }}
      // R3F sets pointer-events: auto on its own container, which beats the hidden wrapper's
      // pointer-events-none; without this the invisible canvas keeps eating clicks and drags
      // after zooming back into the Solar System
      style={{ pointerEvents: mode === "cosmos" || mode === "entering" ? "auto" : "none" }}
    >
      <color attach="background" args={["#010103"]} />
      <WakeOnResume asleep={mode === "solar"} />
      <CosmicRig member={member} />
      <Suspense fallback={null}>
        <Sky fade={skyFade} />
      </Suspense>
      <SolarTrueScale />
      <NearbyStars />
      <MilkyWay />
      <LocalGroup />
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.7} luminanceSmoothing={0.25} radius={0.5} />
      </EffectComposer>
    </Canvas>
  );
}
