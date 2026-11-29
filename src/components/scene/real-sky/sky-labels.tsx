"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { DEEP_SKY, galToScene, raDecToScene, SKY_STARS, skyStore, useSky, type SkyObject } from "@/lib/sky";
import { cn } from "@/lib/utils";

/*
 * Clickable labels for the galactic centre (Sagittarius A*), nearby galaxies and the brightest
 * named stars, plus a faint galactic-equator line showing how the Milky Way's plane is tilted
 * ~60° to the planets' orbits. Everything rides on a shell that follows the camera, so the
 * labels sit "at infinity" exactly over the catalogue stars and the Milky Way backdrop.
 */

const R = 900; // inside the camera's far plane (2000), beyond anything in the Solar System

function GalacticEquator() {
  const line = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let l = 0; l < 360; l += 2) pts.push(galToScene(l, 0).multiplyScalar(R));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineDashedMaterial({ color: "#9fb4ff", transparent: true, opacity: 0.16, dashSize: 6, gapSize: 9, depthWrite: false, fog: false });
    const l = new THREE.LineLoop(g, m);
    l.computeLineDistances();
    return l;
  }, []);
  return <primitive object={line} />;
}

function Marker({ obj }: { obj: SkyObject }) {
  const pos = useMemo(() => raDecToScene(obj.ra, obj.dec).multiplyScalar(R), [obj]);
  const selected = useSky((s) => s.selected?.id === obj.id);
  const star = obj.kind === "star";
  return (
    <Html position={pos} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
      {/* zero-size anchor: the ring is centred exactly on the object, the name sits to its right */}
      <button
        type="button"
        onClick={() => skyStore.set({ selected: selected ? null : obj })}
        className="group pointer-events-auto absolute left-0 top-0 block size-0 cursor-pointer select-none outline-none"
        aria-label={`${obj.name}: details`}
      >
        <span
          className={cn(
            "absolute left-0 top-0 block -translate-x-1/2 -translate-y-1/2 rounded-full border transition-colors",
            obj.kind === "black-hole" && "size-5 border-amber-300/70 shadow-[0_0_12px_rgba(251,191,36,0.45)] group-hover:border-amber-200",
            obj.kind === "galaxy" && "size-7 border-sky-300/45 group-hover:border-sky-200",
            obj.kind === "dwarf-galaxy" && "size-5 border-dashed border-violet-300/50 group-hover:border-violet-200",
            star && "size-3.5 border-transparent group-hover:border-white/50",
            selected && "border-primary"
          )}
        />
        <span
          className={cn(
            "absolute top-0 -translate-y-1/2 whitespace-nowrap transition-colors",
            star ? "left-2.5 text-[10px] text-white/35 group-hover:text-white/85" : "left-4.5 text-[11px] tracking-wide text-white/65 group-hover:text-white",
            obj.kind === "black-hole" && "text-amber-100/85",
            selected && "text-white"
          )}
        >
          {obj.name}
        </span>
      </button>
    </Html>
  );
}

export function SkyLabels() {
  const shell = useRef<THREE.Group>(null);
  const labels = useSky((s) => s.labels);
  useFrame(({ camera }) => shell.current?.position.copy(camera.position));
  return (
    <group ref={shell}>
      <GalacticEquator />
      {labels && [...DEEP_SKY, ...SKY_STARS].map((o) => <Marker key={o.id} obj={o} />)}
    </group>
  );
}
