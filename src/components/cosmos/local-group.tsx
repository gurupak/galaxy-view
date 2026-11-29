"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { band } from "@/lib/cosmos";
import { buildAndromeda, buildIrregular, buildSpheroid, buildTriangulum, type ParticleSet } from "@/lib/galaxy-model";
import { DEEP_SKY, EQ_TO_SCENE, raDecToScene, skyStore, type SkyObject } from "@/lib/sky";
import { CosmicLabel } from "./cosmic-label";
import { particleGeometry, spriteMaterial, updateSprite } from "./sprites";
import { cview, placeLayer } from "./view";

/*
 * Our galactic neighbourhood: Andromeda, Triangulum, the Magellanic Clouds and some dwarf
 * galaxies, each at its real direction and distance and turned the way it really faces us
 * (position angle + inclination of the disc).
 */

const DEG = Math.PI / 180;

/** Orientation of a galaxy disc from its sky position, position angle of the major axis and inclination. */
function discOrientation(ra: number, dec: number, paDeg: number, incDeg: number) {
  const r = ra * DEG, d = dec * DEG;
  const los = new THREE.Vector3(Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d)).applyMatrix3(EQ_TO_SCENE);
  const north = new THREE.Vector3(-Math.sin(d) * Math.cos(r), -Math.sin(d) * Math.sin(r), Math.cos(d)).applyMatrix3(EQ_TO_SCENE);
  const east = new THREE.Vector3(-Math.sin(r), Math.cos(r), 0).applyMatrix3(EQ_TO_SCENE);
  const pa = paDeg * DEG, inc = incDeg * DEG;
  const major = north.clone().multiplyScalar(Math.cos(pa)).addScaledVector(east, Math.sin(pa)).normalize();
  const minorSky = north.clone().multiplyScalar(-Math.sin(pa)).addScaledVector(east, Math.cos(pa)).normalize();
  const minor = minorSky.multiplyScalar(Math.cos(inc)).addScaledVector(los, Math.sin(inc)).normalize();
  const normal = new THREE.Vector3().crossVectors(major, minor).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(major, minor, normal));
}

interface GalaxyDef {
  id: string;
  ra: number;
  dec: number;
  ly: number;
  pa: number;
  inc: number;
  build: () => { light: ParticleSet; dust?: ParticleSet };
  gain: number;
}

// Orientations: de Vaucouleurs 1958 / Corbelli 2000 / van der Marel 2001 / Stanimirović 2004.
const GALAXIES: GalaxyDef[] = [
  { id: "m31", ra: 10.6847, dec: 41.269, ly: 2_500_000, pa: 38, inc: 77, build: buildAndromeda, gain: 0.09 },
  { id: "m33", ra: 23.4621, dec: 30.6602, ly: 2_730_000, pa: 23, inc: 55, build: buildTriangulum, gain: 0.07 },
  { id: "lmc", ra: 80.894, dec: -69.756, ly: 161_700, pa: 150, inc: 33, build: () => ({ light: buildIrregular(51, 5, 16_000, true, 0.7) }), gain: 0.05 },
  { id: "smc", ra: 13.187, dec: -72.829, ly: 203_000, pa: 45, inc: 65, build: () => ({ light: buildIrregular(52, 2.6, 7_000, false, 0.5) }), gain: 0.05 },
  { id: "m32", ra: 10.6743, dec: 40.8652, ly: 2_490_000, pa: 170, inc: 40, build: () => ({ light: buildSpheroid(61, 0.5, 1_500, 0.75) }), gain: 0.08 },
  { id: "m110", ra: 10.0921, dec: 41.6853, ly: 2_690_000, pa: 165, inc: 60, build: () => ({ light: buildSpheroid(62, 1.3, 2_200, 0.6) }), gain: 0.06 },
  { id: "ngc6822", ra: 296.2404, dec: -14.8031, ly: 1_630_000, pa: 10, inc: 50, build: () => ({ light: buildIrregular(63, 1.2, 2_500, true, 0.6) }), gain: 0.06 },
  { id: "ic1613", ra: 16.1992, dec: 2.1178, ly: 2_380_000, pa: 60, inc: 40, build: () => ({ light: buildIrregular(64, 1.3, 2_200, false, 0.6) }), gain: 0.05 },
  { id: "sgr-dsph", ra: 283.831, dec: -30.545, ly: 65_000, pa: 104, inc: 80, build: () => ({ light: buildSpheroid(65, 1.6, 2_500, 0.35) }), gain: 0.004 },
];

const EXTRA: SkyObject[] = [
  {
    id: "m32", name: "M32", kind: "dwarf-galaxy", tag: "Satellite of Andromeda", ra: 10.6743, dec: 40.8652, ly: 2_490_000,
    fact: "A compact elliptical galaxy right in front of Andromeda's disc. It may be the stripped core of a bigger galaxy that Andromeda tore apart about 2 billion years ago.",
  },
  {
    id: "m110", name: "M110", kind: "dwarf-galaxy", tag: "Satellite of Andromeda", ra: 10.0921, dec: 41.6853, ly: 2_690_000,
    fact: "A dwarf elliptical galaxy orbiting Andromeda, with a little recent star formation in its core.",
  },
  {
    id: "ngc6822", name: "Barnard's Galaxy", kind: "dwarf-galaxy", tag: "Dwarf irregular galaxy (NGC 6822)", ra: 296.2404, dec: -14.8031, ly: 1_630_000,
    fact: "A small, isolated irregular galaxy in Sagittarius, rich in glowing gas clouds where new stars are forming.",
  },
  {
    id: "ic1613", name: "IC 1613", kind: "dwarf-galaxy", tag: "Dwarf irregular galaxy", ra: 16.1992, dec: 2.1178, ly: 2_380_000,
    fact: "A faint dwarf galaxy with very little dust, which makes it one of the best places to measure distances with pulsating stars.",
  },
];

const OBJECTS: Record<string, SkyObject> = Object.fromEntries([...DEEP_SKY, ...EXTRA].map((o) => [o.id, o]));

export const localGroupFade = (logD: number) => band(logD, 4.45, 5.2, 99, 100);

function Galaxy({ def }: { def: GalaxyDef }) {
  const gl = useThree((s) => s.gl);
  const { light, dust } = useMemo(() => def.build(), [def]);
  const lg = useMemo(() => particleGeometry(light), [light]);
  const dg = useMemo(() => (dust ? particleGeometry(dust) : null), [dust]);
  const lm = useMemo(() => spriteMaterial("light"), []);
  const dm = useMemo(() => spriteMaterial("dust"), []);
  useEffect(() => () => [lg, dg, lm, dm].forEach((x) => x?.dispose()), [lg, dg, lm, dm]);
  const origin = useMemo(() => raDecToScene(def.ra, def.dec).multiplyScalar(def.ly), [def]);
  const quat = useMemo(() => discOrientation(def.ra, def.dec, def.pa, def.inc), [def]);
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    const o = localGroupFade(cview.logD);
    g.current.visible = o > 0.005;
    if (!g.current.visible) return;
    placeLayer(g.current, origin);
    g.current.quaternion.copy(quat);
    const pxScale = cview.heightPx / (2 * Math.tan((cview.fov * Math.PI) / 360));
    updateSprite(lm, pxScale, 1 / cview.D, gl.getPixelRatio(), def.gain * o);
    updateSprite(dm, pxScale, 1 / cview.D, gl.getPixelRatio(), o);
  });
  const obj = OBJECTS[def.id];
  // labels that would pile up at Local Group scale only show while they're apart
  const range: [number, number, number, number] =
    def.id === "m31" || def.id === "m33" || def.id === "lmc"
      ? [4.9, 5.3, 9, 10]
      : def.id === "smc" || def.id === "sgr-dsph"
        ? [4.9, 5.3, 5.75, 6.0]
        : def.id === "m32" || def.id === "m110"
          ? [9, 9, 9, 9]
          : [5.9, 6.2, 9, 10];
  return (
    <>
      <group ref={g}>
        <points geometry={lg} material={lm} frustumCulled={false} renderOrder={4} />
        {dg && <points geometry={dg} material={dm} frustumCulled={false} renderOrder={5} />}
      </group>
      {obj && (
        <CosmicLabel
          at={origin}
          range={range}
          name={obj.name}
          sub={obj.ly >= 1e6 ? `${(obj.ly / 1e6).toFixed(2)} million ly` : `${Math.round(obj.ly / 1000)},000 ly`}
          kind="galaxy"
          onClick={() => skyStore.set({ selected: skyStore.get().selected?.id === obj.id ? null : obj })}
        />
      )}
    </>
  );
}

export function LocalGroup() {
  return (
    <>
      {GALAXIES.map((d) => (
        <Galaxy key={d.id} def={d} />
      ))}
    </>
  );
}
