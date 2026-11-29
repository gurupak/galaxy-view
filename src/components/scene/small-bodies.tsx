"use client";

import { useMemo, useRef, useState } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { MoonSystem } from "./moons";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { auToScene } from "@/lib/motion";
import { rng } from "@/lib/textures";
import { sim, useView } from "@/lib/store";
import { SUN_CENTER_Y } from "@/lib/solar-data";

/*
 * Real asteroids, Jupiter trojans, centaurs and Kuiper belt objects (~3,200 of the largest),
 * from the NASA/JPL Small-Body Database (public/data/small-bodies.json, scripts/fetch-small-bodies.mts).
 * Positions come from their osculating orbital elements, propagated to the simulated time.
 * Sizes are exaggerated so they can be seen; distances use the same compression as the planets.
 */

type Row = [string, string, number, number, number, number, number, number, number, number];
interface Data {
  bodies: Row[];
}

// dwarf planets and the biggest asteroids get their own sphere and a label
const DWARF_PLANETS = new Set(["Ceres", "Pluto", "Eris", "Haumea", "Makemake"]);
const KIND_LABEL = (o: { name: string; cls: string }) =>
  DWARF_PLANETS.has(o.name) ? "dwarf planet" : o.cls === "TNO" ? "beyond Neptune" : "asteroid";
const NAMED = new Set(["Ceres", "Vesta", "Pallas", "Hygiea", "Pluto", "Eris", "Haumea", "Makemake", "Gonggong", "Quaoar", "Sedna", "Orcus"]);
const DEG = Math.PI / 180;
const J2000_JD = 2451545.0;
const CLASS_COLOR: Record<string, string> = { MBA: "#9c8f80", TJN: "#8a7a6a", CEN: "#8c8c95", TNO: "#a79d9a" };

interface Orbit {
  name: string;
  cls: string;
  a: number;
  e: number;
  n: number; // mean motion rad/day
  M0: number;
  epoch: number;
  // rotation matrix rows (perifocal → ecliptic)
  px: number; py: number; pz: number;
  qx: number; qy: number; qz: number;
  size: number;
}

function toOrbit(r: Row): Orbit | null {
  const [name, cls, a, e, i, om, w, ma, epoch, diameter] = r;
  if (!(a > 0) || !(e < 0.99)) return null;
  const O = om * DEG, W = w * DEG, I = i * DEG;
  const cO = Math.cos(O), sO = Math.sin(O), cW = Math.cos(W), sW = Math.sin(W), cI = Math.cos(I), sI = Math.sin(I);
  return {
    name, cls, a, e,
    n: (0.9856076686 * DEG) / Math.pow(a, 1.5),
    M0: ma * DEG,
    epoch,
    px: cW * cO - sW * sO * cI, py: cW * sO + sW * cO * cI, pz: sW * sI,
    qx: -sW * cO - cW * sO * cI, qy: -sW * sO + cW * cO * cI, qz: cW * sI,
    size: Math.min(0.12, 0.012 + 0.03 * Math.log10(1 + diameter / 10)), // exaggerated, but well below planet sizes
  };
}

function position(o: Orbit, jd: number, out: THREE.Vector3) {
  let M = (o.M0 + o.n * (jd - o.epoch)) % (2 * Math.PI);
  if (M < 0) M += 2 * Math.PI;
  let E = o.e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 6; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
  const xp = o.a * (Math.cos(E) - o.e);
  const yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const x = o.px * xp + o.qx * yp, y = o.py * xp + o.qy * yp, z = o.pz * xp + o.qz * yp;
  const r = Math.hypot(x, y, z);
  const k = auToScene(r) / r;
  return out.set(x * k, SUN_CENTER_Y + z * k, -y * k); // ecliptic → scene axes, centred on the Sun
}

function rockGeometry() {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 0);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const r = rng(5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + r() * 0.45;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export function SmallBodies() {
  const data = useLoader(THREE.FileLoader, "/data/small-bodies.json") as unknown as string;
  const { rocks, named } = useMemo(() => {
    const all = (JSON.parse(data) as Data).bodies.map(toOrbit).filter((o): o is Orbit => o !== null);
    return { rocks: all.filter((o) => !NAMED.has(o.name)), named: all.filter((o) => NAMED.has(o.name)) };
  }, [data]);

  const geo = useMemo(() => rockGeometry(), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true }), []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const namedRefs = useRef<(THREE.Group | null)[]>([]);
  const lastT = useRef<number | null>(null);
  const [showLabels, setShowLabels] = useState(false);
  const uiHidden = useView((s) => s.uiHidden);

  const tmp = useMemo(() => ({ o: new THREE.Object3D(), v: new THREE.Vector3(), c: new THREE.Color() }), []);

  useFrame(() => {
    const m = mesh.current;
    const wantLabels = sim.topBlend > 0.5;
    if (wantLabels !== showLabels) setShowLabels(wantLabels);
    // positions only change meaningfully when the clock moves more than ~10 minutes
    if (!m || (lastT.current !== null && Math.abs(sim.time - lastT.current) < 600)) return;
    const first = lastT.current === null;
    lastT.current = sim.time;
    const jd = J2000_JD + sim.time / 86400;
    rocks.forEach((o, i) => {
      position(o, jd, tmp.o.position);
      if (first) {
        tmp.o.rotation.set(i * 1.3, i * 2.1, i * 0.7);
        tmp.o.scale.setScalar(o.size);
        m.setColorAt(i, tmp.c.set(CLASS_COLOR[o.cls] ?? "#999"));
      }
      tmp.o.updateMatrix();
      m.setMatrixAt(i, tmp.o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    if (first && m.instanceColor) m.instanceColor.needsUpdate = true;
    named.forEach((o, i) => {
      const g = namedRefs.current[i];
      if (g) position(o, jd, g.position);
    });
  });

  return (
    <>
      <instancedMesh ref={mesh} args={[geo, mat, rocks.length]} frustumCulled={false} castShadow />
      {named.map((o, i) => (
        <group
          key={o.name}
          ref={(g) => {
            namedRefs.current[i] = g;
          }}
        >
          <mesh castShadow>
            <sphereGeometry args={[o.size * 1.4, 20, 14]} />
            <meshStandardMaterial color={o.cls === "TNO" ? "#c9b8a8" : "#a8a097"} roughness={1} />
          </mesh>
          {o.name === "Pluto" && <MoonSystem parent="pluto" parentRadius={o.size * 1.4} planetIndex={null} />}
          {showLabels && !uiHidden && (
            // a dot marks the body's exact spot (the body itself is too small to see when zoomed out), name beside it
            <Html position={[0, 0, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
              <div className="flex -translate-x-[3px] -translate-y-1/2 items-center gap-1.5 whitespace-nowrap text-[10px] font-medium tracking-wide text-white/60">
                <span className="size-1.5 rounded-full border border-white/70" />
                {o.name}
                <span className="text-white/30">{KIND_LABEL(o)}</span>
              </div>
            </Html>
          )}
        </group>
      ))}
    </>
  );
}
