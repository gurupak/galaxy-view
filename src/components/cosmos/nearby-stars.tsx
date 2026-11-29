"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { band } from "@/lib/cosmos";
import { NEARBY_STARS } from "@/lib/nearby-stars.gen";
import { bvToRgb, CONSTELLATIONS, EQ_TO_SCENE, raDecToScene, skyStore, STAR_NOTES, type SkyObject } from "@/lib/sky";
import { STAR_SPRITE_FRAGMENT, STAR_SPRITE_SIZE, starTint } from "@/components/scene/real-sky/star-sprite";
import { CosmicLabel } from "./cosmic-label";
import { cview, placeLayer, setUniforms, SUN_ORIGIN } from "./view";

/*
 * The stars around us in 3D: every HYG star within 300 light years plus luminous ones to 1,500,
 * at their real distances, and the Sun among them. Each star's brightness is worked out from its
 * true luminosity (absolute magnitude) and its real distance from the camera, so flying out you
 * watch the Sun fade into one star among many. The look is the shared star sprite.
 */

const vertex = /* glsl */ `
  attribute float absMag;
  attribute vec3 tint;
  uniform float lyPerUnit;
  uniform float exposure;
  uniform float pixelRatio;
  uniform float opacity;
  varying vec3 vColor;
  ${STAR_SPRITE_SIZE}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
    float dLy = max(length(world.xyz - cameraPosition) * lyPerUnit, 1e-7);
    // apparent magnitude m = M + 5 log10(d / 10 pc), brightened by the zoom's exposure
    float mag = absMag + 5.0 * log2(dLy / 32.6156) * 0.30103 - exposure;
    float size;
    starSprite(mag, tint, 1.0, pixelRatio, size, vColor);
    vColor *= opacity;
  }
`;

function useNearbyGeometry() {
  const [geom, setGeom] = useState<THREE.BufferGeometry | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/data/stars-3d.bin")
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (!alive) return;
        const raw = new Float32Array(buf);
        const n = raw.length / 5 + 1; // + the Sun
        const pos = new Float32Array(n * 3), mag = new Float32Array(n), tint = new Float32Array(n * 3);
        const v = new THREE.Vector3();
        for (let i = 0; i < n - 1; i++) {
          v.set(raw[i * 5], raw[i * 5 + 1], raw[i * 5 + 2]).applyMatrix3(EQ_TO_SCENE);
          pos.set([v.x, v.y, v.z], i * 3);
          mag[i] = raw[i * 5 + 3];
          tint.set(starTint(bvToRgb(raw[i * 5 + 4])), i * 3);
        }
        // the Sun: absolute magnitude 4.83, B−V 0.65
        mag[n - 1] = 4.83;
        tint.set(starTint(bvToRgb(0.65)), (n - 1) * 3);
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("absMag", new THREE.BufferAttribute(mag, 1));
        g.setAttribute("tint", new THREE.BufferAttribute(tint, 3));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
        setGeom(g);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => () => geom?.dispose(), [geom]);
  return geom;
}

/** How much the zoom brightens stars (magnitudes), so the neighbourhood stays readable as it shrinks. */
const exposureFor = (logD: number) => Math.max(0, logD - 0.9) * 1.8;

const NEARBY_OBJECTS: SkyObject[] = NEARBY_STARS.map((s) => ({
  id: `near-${s.name}`,
  name: s.name,
  kind: "star" as const,
  tag: `Star in ${CONSTELLATIONS[s.con] ?? s.con} · ${s.spect.replace(/\.+$/, "").trim()}`,
  ra: s.ra,
  dec: s.dec,
  ly: s.ly,
  nakedEye: s.mag <= 6,
  approx: s.name === "Deneb",
  fact: STAR_NOTES[s.name] ?? "",
  extra: [
    ["Brightness from Earth", `magnitude ${s.mag.toFixed(2)}`],
    ["True brightness", `${Math.pow(10, -0.4 * (s.absmag - 4.83)).toLocaleString("en-US", { maximumSignificantDigits: 2 })} × the Sun`],
  ],
}));

export function NearbyStars() {
  const geom = useNearbyGeometry();
  const gl = useThree((s) => s.gl);
  const group = useRef<THREE.Group>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { lyPerUnit: { value: 1 }, exposure: { value: 0 }, pixelRatio: { value: 1 }, opacity: { value: 1 } },
        vertexShader: vertex,
        fragmentShader: STAR_SPRITE_FRAGMENT,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    if (!group.current) return;
    placeLayer(group.current, SUN_ORIGIN);
    const o = 1 - band(cview.logD, 3.1, 3.85, 99, 100);
    group.current.visible = o > 0.01;
    setUniforms(material, { lyPerUnit: cview.D, exposure: exposureFor(cview.logD), pixelRatio: gl.getPixelRatio(), opacity: o });
  });

  const labels = useMemo(
    () =>
      NEARBY_OBJECTS.map((o) => {
        const at = raDecToScene(o.ra, o.dec).multiplyScalar(o.ly);
        const l = Math.log10(o.ly);
        // a star's label shows while the view is a few times wider than its distance
        return { o, at, range: [l - 1.25, l - 0.85, l + 1.0, l + 1.5] as [number, number, number, number] };
      }),
    []
  );

  return (
    <>
      <CosmicLabel at={SUN_ORIGIN} range={[-0.6, -0.2, 2.2, 2.6]} name="The Sun" sub="Our star" kind="here" />
      <group ref={group}>{geom && <points geometry={geom} material={material} frustumCulled={false} renderOrder={2} />}</group>
      {labels.map(({ o, at, range }) => (
        <CosmicLabel
          key={o.id}
          at={at}
          range={range}
          name={o.name}
          sub={o.ly < 30 ? `${o.ly.toFixed(1)} ly` : undefined}
          onClick={() => skyStore.set({ selected: skyStore.get().selected?.id === o.id ? null : o })}
        />
      ))}
    </>
  );
}
