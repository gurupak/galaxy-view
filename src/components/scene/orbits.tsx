"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PLANETS } from "@/lib/solar-data";
import { planetPosition } from "@/lib/motion";
import { orbitalPeriodS } from "@/lib/ephemeris";
import { sim, viewStore } from "@/lib/store";

/** Thin orbit lines; nearly invisible in the grazing shot, clear from above. */
export function Orbits() {
  const lines = useMemo(
    () =>
      PLANETS.map((p) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 256; i++) {
          if (sim.realistic) {
            // trace the real (eccentric) orbit over one period
            const v = planetPosition(p, new THREE.Vector3(), sim.time + (i / 256) * orbitalPeriodS(p.key));
            pts.push(v.setY(0.06));
          } else {
            const a = (i / 256) * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * p.orbit, 0.06, Math.sin(a) * p.orbit));
          }
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({ color: "#e8eefc", transparent: true, opacity: 0, depthWrite: false });
        return new THREE.Line(geo, mat);
      }),
    []
  );
  const group = useRef<THREE.Group>(null);

  useFrame(() => {
    const focus = viewStore.get().focus;
    lines.forEach((l, i) => {
      const m = l.material as THREE.LineBasicMaterial;
      const base = 0.03 + 0.17 * sim.topBlend;
      m.opacity = focus === i ? Math.max(base, 0.35) : base;
    });
  });

  return (
    <group ref={group}>
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
    </group>
  );
}
