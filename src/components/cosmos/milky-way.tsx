"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { band, GAL_MATRIX4, GC_POS, R0_LY, galVecToScene } from "@/lib/cosmos";
import { armRadius, buildMilkyWay, discPoint, MW_ARMS, sunOrbit } from "@/lib/galaxy-model";
import { DEEP_SKY, skyStore } from "@/lib/sky";
import { CosmicLabel } from "./cosmic-label";
import { particleGeometry, spriteMaterial, updateSprite } from "./sprites";
import { GalaxyDisc, setDiscOpacity, useDiscMaterials, type DiscSpec } from "./galaxy-disc";
import { cview, placeLayer, setOpacity, SUN_ORIGIN } from "./view";

/*
 * Our galaxy from outside: ~330,000 particles laid out on the Reid et al. 2019 spiral arms, the
 * bar and bulge, with dust lanes absorbing light along the arms. Oriented with the real galactic
 * frame, so the disc sits ~60° to the planets' orbits and the Sun is on the Orion Spur,
 * 26,670 light years from Sagittarius A*.
 */

/** galactic-frame point (ly, centred on Sgr A*) → light years from the Sun, scene frame */
const fromGC = (x: number, y: number, z = 0) => galVecToScene(x, y, z).add(GC_POS);

export const milkyWayFade = (logD: number) => band(logD, 3.0, 3.95, 99, 100);

const MW_DISC: DiscSpec = { arms: MW_ARMS, rd: 2.6, rMax: 16, barAngle: 27, barHalfLength: 5, bulge: 0.75, seed: 3 };

export function MilkyWay() {
  const gl = useThree((s) => s.gl);
  const { light, dust } = useMemo(() => buildMilkyWay(), []);
  const lightGeom = useMemo(() => particleGeometry(light), [light]);
  const dustGeom = useMemo(() => particleGeometry(dust), [dust]);
  const lightMat = useMemo(() => spriteMaterial("light"), []);
  const dustMat = useMemo(() => spriteMaterial("dust"), []);
  const discMats = useDiscMaterials(MW_DISC);
  useEffect(
    () => () => {
      lightGeom.dispose();
      dustGeom.dispose();
      lightMat.dispose();
      dustMat.dispose();
    },
    [lightGeom, dustGeom, lightMat, dustMat]
  );

  const orbit = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(sunOrbit(), 3));
    const m = new THREE.LineDashedMaterial({ color: "#ffd38a", transparent: true, opacity: 0, dashSize: 900, gapSize: 1400, depthTest: false, depthWrite: false });
    const l = new THREE.Line(g, m);
    l.computeLineDistances();
    return l;
  }, []);

  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const o = milkyWayFade(cview.logD);
    g.visible = o > 0.005;
    if (!g.visible) return;
    placeLayer(g, GC_POS);
    g.quaternion.setFromRotationMatrix(GAL_MATRIX4);
    const pxScale = cview.heightPx / (2 * Math.tan((cview.fov * Math.PI) / 360));
    const pr = gl.getPixelRatio();
    updateSprite(lightMat, pxScale, 1 / cview.D, pr, 0.012 * o);
    updateSprite(dustMat, pxScale, 1 / cview.D, pr, 0.45 * o);
    setDiscOpacity(discMats, 0.42 * o);
    setOpacity(orbit.material, 0.35 * band(cview.logD, 4.1, 4.6, 5.3, 5.7));
  });

  // label anchors along each arm, at a point that is well inside the visible disc
  const armLabels = useMemo(() => {
    // azimuths where each arm is well clear of the others (radius falls as β grows)
    const at: Record<string, number> = {
      "Perseus Arm": -55,
      "Orion Spur": -14,
      "Sagittarius–Carina Arm": -46,
      "Scutum–Centaurus Arm": -115,
      "Norma–Outer Arm": -348,
    };
    return MW_ARMS.map((a) => {
      const b = at[a.name] ?? 60;
      const [x, y] = discPoint(armRadius(a, b), b);
      return { name: a.name, pos: fromGC(x, y) };
    });
  }, []);

  const sgrA = DEEP_SKY.find((d) => d.id === "sgr-a")!;
  const barEnd = useMemo(() => {
    const [x, y] = discPoint(4.4, 27);
    return fromGC(x, y);
  }, []);

  return (
    <>
      <group ref={group}>
        <GalaxyDisc spec={MW_DISC} mats={discMats} />
        <points geometry={lightGeom} material={lightMat} frustumCulled={false} renderOrder={4} />
        <points geometry={dustGeom} material={dustMat} frustumCulled={false} renderOrder={5} />
        <primitive object={orbit} />
      </group>

      <CosmicLabel
        at={GC_POS}
        range={[3.7, 4.1, 5.5, 5.9]}
        name="Sagittarius A*"
        sub="Black hole at the centre · 4.3 million Suns"
        kind="black-hole"
        onClick={() => skyStore.set({ selected: skyStore.get().selected?.id === sgrA.id ? null : sgrA })}
      />
      <CosmicLabel at={barEnd} range={[4.0, 4.4, 5.2, 5.5]} name="Galactic bar" kind="region" />
      {armLabels.map((a) => (
        <CosmicLabel key={a.name} at={a.pos} range={[4.15, 4.55, 5.3, 5.6]} name={a.name} kind="region" />
      ))}
      <CosmicLabel
        at={fromGC(-R0_LY * Math.cos(1.1), R0_LY * Math.sin(1.1))}
        range={[4.2, 4.6, 5.2, 5.5]}
        name="The Sun's orbit"
        sub="One lap every ~230 million years"
        kind="guide"
      />
      <CosmicLabel
        at={fromGC(0, 0, 0)}
        range={[5.75, 6.0, 9, 10]}
        name="Milky Way"
        sub="Our galaxy · ~100,000 ly across"
        kind="galaxy"
      />
      <YouAreHere />
    </>
  );
}

/** The Sun's position, with a small ring showing the planets' orbital plane tilted ~60° to the disc. */
function YouAreHere() {
  const ring = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); // ecliptic plane = scene xz
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: "#7dd3fc", transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  }, []);
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    placeLayer(g.current, SUN_ORIGIN);
    // a ring ~22 px across, whatever the zoom
    const pxPerUnit = cview.heightPx / (2 * Math.tan((cview.fov * Math.PI) / 360));
    g.current.scale.setScalar(11 / pxPerUnit);
    setOpacity(ring.material, 0.7 * band(cview.logD, 2.2, 2.8, 5.4, 5.8));
  });
  const sub = `Orion Spur · ${R0_LY.toLocaleString("en-US")} ly from the centre`;
  return (
    <>
      <group ref={g}>
        <primitive object={ring} />
      </group>
      <CosmicLabel at={SUN_ORIGIN} range={[2.2, 2.8, 5.4, 5.8]} name="You are here" sub={sub} kind="here" />
    </>
  );
}

