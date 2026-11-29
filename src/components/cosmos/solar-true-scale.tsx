"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { auToLy, band, smooth } from "@/lib/cosmos";
import { helio, orbitalPeriodS, YEAR_S, J2000_MS } from "@/lib/ephemeris";
import { PLANETS } from "@/lib/solar-data";
import { raDecToScene } from "@/lib/sky";
import { sim } from "@/lib/store";
import { CosmicLabel } from "./cosmic-label";
import { cview, placeLayer, setOpacity, setUniforms, SUN_ORIGIN } from "./view";

/*
 * The Solar System at its TRUE scale, which the close-up explorer can't show: planets on their
 * real orbits (JPL elements, real time), the Kuiper belt objects from the JPL Small-Body Database,
 * the two Voyagers where they really are today, the edge of the Sun's wind (heliopause) and the
 * Oort cloud. Everything is in light years from the Sun; 1 AU = 1/63,241 ly.
 */

const AU = auToLy(1);
// helio() returns ecliptic x, y, z (z north) → scene (x, z, −y)
const eclToScene = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, z, -y);

// ── planet orbits and dots ──────────────────────────────────────────────────────
function Planets() {
  const orbits = useMemo(
    () =>
      PLANETS.map((p) => {
        const pts: THREE.Vector3[] = [];
        const P = orbitalPeriodS(p.key);
        for (let i = 0; i <= 256; i++) {
          const h = helio(p.key, sim.time + (i / 256) * P);
          pts.push(eclToScene(h.x, h.y, h.z, new THREE.Vector3())); // in AU; the group scales AU → view
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#c9d6f5", transparent: true, opacity: 0.22, depthWrite: false, depthTest: false }));
      }),
    []
  );
  const dots = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PLANETS.length * 3), 3));
    const c = new Float32Array(PLANETS.length * 3);
    PLANETS.forEach((p, i) => new THREE.Color(p.palette[1]).toArray(c, i * 3));
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    return g;
  }, []);
  const dotMat = useMemo(() => new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, vertexColors: true, transparent: true, depthTest: false, depthWrite: false }), []);
  const group = useRef<THREE.Group>(null);
  const positions = useRef(PLANETS.map(() => new THREE.Vector3()));

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const o = 1 - smooth(-1.75, -1.25, cview.logD);
    g.visible = o > 0.01;
    if (!g.visible) return;
    // this layer is in AU: scale by AU/D
    placeLayer(g, SUN_ORIGIN);
    g.scale.multiplyScalar(AU);
    orbits.forEach((l) => setOpacity(l.material, 0.22 * o));
    setOpacity(dotMat, o);
    const a = dots.getAttribute("position") as THREE.BufferAttribute;
    PLANETS.forEach((p, i) => {
      const h = helio(p.key, sim.time);
      eclToScene(h.x, h.y, h.z, positions.current[i]);
      a.setXYZ(i, positions.current[i].x, positions.current[i].y, positions.current[i].z);
    });
    a.needsUpdate = true;
  });

  return (
    <>
      <group ref={group}>
        {orbits.map((l, i) => (
          <primitive key={i} object={l} />
        ))}
        <points geometry={dots} material={dotMat} renderOrder={3} />
      </group>
      {PLANETS.map((p, i) =>
        i >= 4 ? (
          <CosmicLabel key={p.key} at={() => positions.current[i].clone().multiplyScalar(AU)} range={[-9, -8, -1.95, -1.55]} name={p.name} kind="planet" />
        ) : null
      )}
    </>
  );
}

// ── Kuiper belt and other small bodies (JPL SBDB), propagated to the simulated time ──
type Row = [string, string, number, number, number, number, number, number, number, number];
const DEG = Math.PI / 180;
function SmallBodiesTrue() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/data/small-bodies.json")
      .then((r) => r.json())
      .then((d: { bodies: Row[] }) => alive && setRows(d.bodies.filter((b) => b[2] > 0 && b[3] < 0.99)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const geom = useMemo(() => {
    if (!rows) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(rows.length * 3), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    return g;
  }, [rows]);
  const mat = useMemo(() => new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: "#a39a92", transparent: true, opacity: 0.6, depthTest: false, depthWrite: false }), []);
  const group = useRef<THREE.Group>(null);
  const frame = useRef(0);
  const v = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const g = group.current;
    if (!g || !geom || !rows) return;
    const o = 1 - smooth(-1.9, -1.4, cview.logD);
    g.visible = o > 0.01;
    if (!g.visible) return;
    placeLayer(g, SUN_ORIGIN);
    g.scale.multiplyScalar(AU);
    setOpacity(mat, 0.6 * o);
    if (frame.current++ % 15 !== 0) return;
    // Kepler propagation from each body's osculating elements
    const jd = (sim.time * 1000 + J2000_MS) / 86400000 + 2440587.5;
    const a = geom.getAttribute("position") as THREE.BufferAttribute;
    rows.forEach((r, i) => {
      const [, , sa, e, inc, om, w, ma, epoch] = r;
      const n = (0.9856076686 * DEG) / Math.pow(sa, 1.5);
      let M = (ma * DEG + n * (jd - epoch)) % (2 * Math.PI);
      if (M < 0) M += 2 * Math.PI;
      let E = M;
      for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      const xp = sa * (Math.cos(E) - e), yp = sa * Math.sqrt(1 - e * e) * Math.sin(E);
      const O = om * DEG, W = w * DEG, I = inc * DEG;
      const cO = Math.cos(O), sO = Math.sin(O), cW = Math.cos(W), sW = Math.sin(W), cI = Math.cos(I), sI = Math.sin(I);
      const x = (cW * cO - sW * sO * cI) * xp + (-sW * cO - cW * sO * cI) * yp;
      const y = (cW * sO + sW * cO * cI) * xp + (-sW * sO + cW * cO * cI) * yp;
      const z = sW * sI * xp + cW * sI * yp;
      eclToScene(x, y, z, v);
      a.setXYZ(i, v.x, v.y, v.z);
    });
    a.needsUpdate = true;
  });

  return <group ref={group}>{geom && <points geometry={geom} material={mat} renderOrder={1} />}</group>;
}

// ── Voyager 1 and 2: real distance today, real direction ────────────────────────
// NASA/JPL mission status: on 2024-01-01 Voyager 1 was 162.4 AU from the Sun, moving out at
// 3.58 AU/yr toward RA 17h13m, Dec +12° (Ophiuchus); Voyager 2 136.4 AU, 3.25 AU/yr toward
// RA 20h06m, Dec −59° (Pavo).
const T_2024 = (Date.UTC(2024, 0, 1) - J2000_MS) / 1000;
export const VOYAGERS = [
  { name: "Voyager 1", au0: 162.4, rate: 3.58, dir: raDecToScene(258.3, 12.0), launched: 1977 },
  { name: "Voyager 2", au0: 136.4, rate: 3.25, dir: raDecToScene(301.5, -59.0), launched: 1977 },
];
export const voyagerAU = (v: (typeof VOYAGERS)[number], t = sim.time) => v.au0 + (v.rate * (t - T_2024)) / YEAR_S;

function lightTime(au: number) {
  const h = (au * 499.005) / 3600;
  return h < 48 ? `${h.toFixed(1)} light hours` : `${(h / 24).toFixed(2)} light days`;
}

function Voyagers() {
  return (
    <>
      {VOYAGERS.map((v) => (
        <CosmicLabel
          key={v.name}
          at={() => v.dir.clone().multiplyScalar(voyagerAU(v) * AU)}
          range={[-9, -8, -1.7, -1.25]}
          name={v.name}
          sub={`${voyagerAU(v).toFixed(1)} AU · ${lightTime(voyagerAU(v))}`}
          kind="probe"
        />
      ))}
    </>
  );
}

// ── heliosphere: where the solar wind meets interstellar space (invisible; drawn as a faint outline) ──
// The interstellar wind blows from ecliptic longitude 255.7°, latitude 5.1° (IBEX), so the bubble's
// nose points that way. Voyager 1 crossed the termination shock at 94 AU (2004) and the heliopause
// at 121.6 AU (2012); Voyager 2 at 84 AU (2007) and 119 AU (2018). The tail is long and uncertain.
const NOSE = (() => {
  const l = 255.7 * DEG, b = 5.1 * DEG;
  return new THREE.Vector3(Math.cos(b) * Math.cos(l), Math.sin(b), -Math.cos(b) * Math.sin(l)).normalize();
})();

const rimVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const rimFragment = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 9.0);
    gl_FragColor = vec4(color * rim * opacity, 1.0);
  }
`;

function Heliosphere() {
  const group = useRef<THREE.Group>(null);
  const mats = useMemo(
    () =>
      [
        { r: 160, offset: -40, color: "#8fb3ff", k: 0.16 }, // heliopause: 120 AU at the nose, ~200 AU toward the tail
        { r: 120, offset: -28, color: "#9fd0ff", k: 0.06 }, // termination shock: ~90 AU at the nose
      ].map((s) => ({
        ...s,
        mat: new THREE.ShaderMaterial({
          uniforms: { color: { value: new THREE.Color(s.color) }, opacity: { value: 0 } },
          vertexShader: rimVertex,
          fragmentShader: rimFragment,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      })),
    []
  );
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const o = band(cview.logD, -9, -8, -1.65, -1.15);
    g.visible = o > 0.01;
    if (!g.visible) return;
    placeLayer(g, SUN_ORIGIN);
    g.scale.multiplyScalar(AU);
    mats.forEach((m) => setUniforms(m.mat, { opacity: o * m.k }));
  });
  return (
    <>
      <group ref={group}>
        {mats.map((m, i) => (
          <mesh key={i} material={m.mat} position={NOSE.clone().multiplyScalar(m.offset)} scale={m.r} renderOrder={0}>
            <sphereGeometry args={[1, 64, 32]} />
          </mesh>
        ))}
      </group>
      <CosmicLabel
        at={NOSE.clone().multiplyScalar(124 * AU)}
        range={[-9, -8, -1.7, -1.3]}
        name="Heliopause"
        sub="Edge of the Sun's wind · ~120 AU · invisible"
        kind="guide"
      />
    </>
  );
}

function lcg(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// ── Oort cloud: trillions of icy bodies, never seen directly (inferred from long-period comets) ──
function OortCloud() {
  const { geom, mat } = useMemo(() => {
    const rnd = lcg(7);
    const n = 9000;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // inner (Hills) cloud 2,000–20,000 AU flattened toward the ecliptic; outer cloud a sphere to ~100,000 AU
      const inner = rnd() < 0.45;
      const r = inner ? 2000 * Math.pow(10, Math.sqrt(rnd())) : 20000 * Math.pow(5, Math.pow(rnd(), 0.7));
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      pos.set([r * s * Math.cos(a), r * u * (inner ? 0.45 : 1), r * s * Math.sin(a)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const m = new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, color: "#b9c3d6", transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    return { geom: g, mat: m };
  }, []);
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const o = band(cview.logD, -1.9, -1.2, 0.9, 1.5);
    g.visible = o > 0.01;
    if (!g.visible) return;
    placeLayer(g, SUN_ORIGIN);
    g.scale.multiplyScalar(AU);
    setOpacity(mat, 0.13 * o);
  });
  return (
    <>
      <group ref={group}>
        <points geometry={geom} material={mat} renderOrder={1} />
      </group>
      <CosmicLabel
        at={new THREE.Vector3(0.75, 0.25, 0.75)}
        range={[-1.6, -1.1, 0.9, 1.4]}
        name="Oort Cloud"
        sub="Icy bodies out to ~1.6 light years · never seen directly"
        kind="region"
      />
    </>
  );
}

export function SolarTrueScale() {
  return (
    <>
      <OortCloud />
      <Heliosphere />
      <SmallBodiesTrue />
      <Planets />
      <Voyagers />
    </>
  );
}
