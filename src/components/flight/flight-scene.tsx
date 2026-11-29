"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { Sky } from "@/components/scene/sky";
import { StarField } from "@/components/scene/real-sky/star-field";
import { Ship } from "./ship";
import { useFlightInput } from "./use-flight-input";
import { PLANETS, SUN_ROTATION_HOURS } from "@/lib/solar-data";
import { MOON_TINT, poleFromMoons } from "@/lib/moons";
import { spinAngle } from "@/lib/motion";
import { TEX, polarRingGeometry, prepColorTexture, radialGlowTexture } from "@/lib/textures";
import { nowSinceJ2000 } from "@/lib/ephemeris";
import { setRealistic, sim } from "@/lib/store";
import {
  FLIGHT_BODIES, advanceBodies, bodyDisplacement, bodyIndex, bodyPositions, bodyVelocities, referenceBody, resetBodies, type FlightBody,
} from "@/lib/flight/bodies";
import { C_KM_S, SUN_MIN_DISTANCE_KM, guardAltitude, proximityGuard, stepShip, warpFactor, type Obstacle } from "@/lib/flight/physics";
import { aberrate, dopplerTint, relativity } from "@/lib/flight/relativity";
import { flight, flightStore, useFlight } from "@/lib/flight/store";

/*
 * Flight mode renders the Solar System at TRUE scale. One scene unit = 1 metre.
 * Floating origin: the ship always sits at (0,0,0) and every body is drawn at (body − ship), computed in
 * double precision on the CPU, so a 47 m ship and Neptune 4.5 billion km away both stay sharp.
 */

const M_PER_KM = 1000;
const STEP = 1 / 120; // physics runs at a fixed 120 Hz, whatever the frame rate

const obstacles: Obstacle[] = FLIGHT_BODIES.map((b, i) => ({ center: bodyPositions[i], radiusKm: b.radiusKm }));
const minDist = (i: number) => (i === 0 ? SUN_MIN_DISTANCE_KM : FLIGHT_BODIES[i].radiusKm + guardAltitude(FLIGHT_BODIES[i].radiusKm));

/** Where the ship appears: 22,000 km from Earth on its day side, Earth and the Moon ahead. */
function spawn() {
  const t = nowSinceJ2000();
  sim.time = t;
  resetBodies();
  advanceBodies(t);
  const earth = bodyPositions[bodyIndex("earth")];
  const toSun = earth.clone().negate().normalize();
  const side = toSun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.75);
  const s = flight.ship;
  s.pos.copy(earth).addScaledVector(side, 22_000).add(new THREE.Vector3(0, 3_500, 0));
  s.vel.set(0, 0, 0);
  s.angVel.set(0, 0, 0);
  // aim just beside Earth so the planet sits to one side of the ship in the chase view
  const aim = earth.clone().add(new THREE.Vector3().crossVectors(side, new THREE.Vector3(0, 1, 0)).multiplyScalar(-9_000));
  s.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(s.pos, aim, new THREE.Vector3(0, 1, 0)));
  flight.throttle = 0;
  flight.ref = bodyIndex("earth");
  s.tau = 0;
  s.earth = 0;
  s.gamma = 1;
  s.photon = false;
  flight.timeOffset = 0;
}

const beta = new THREE.Vector3();
const dir = new THREE.Vector3();
const from = new THREE.Vector3();
/** Observer velocity for the visuals (fraction of c), then each body's apparent place and Doppler factor. */
function updateApparent() {
  const s = flight.ship;
  const v = s.vel.length();
  // inside the warp bubble the sky stays undistorted (fiction); at exactly c, show the 0.99999c view
  const inWarp = !s.photon && s.gamma === 1 && v > C_KM_S;
  if (inWarp || v < 0.001 * C_KM_S) beta.set(0, 0, 0);
  else beta.copy(s.vel).divideScalar(Math.max(v, 1e-9)).multiplyScalar(Math.min(v / C_KM_S, 0.99999));
  relativity.uBeta.value.copy(beta);
  for (let i = 0; i < FLIGHT_BODIES.length; i++) {
    const a = flight.apparent[i].copy(bodyPositions[i]).sub(s.pos);
    const d = a.length();
    if (d > 0 && beta.lengthSq() > 0) {
      flight.doppler[i] = aberrate(dir.copy(a).divideScalar(d), beta, a);
      a.multiplyScalar(d);
    } else flight.doppler[i] = 1;
  }
}

/** Clock, body positions, physics. Mounted first so everything else reads this frame's state. */
function FlightLoop({ ship }: { ship: React.RefObject<THREE.Group | null> }) {
  const read = useFlightInput();
  const launch = useFlight((s) => s.launchNonce);
  const acc = useRef(0);
  const carry = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    setRealistic(true);
    spawn();
  }, [launch]);
  // the explorer shares the sky shaders: leave them undistorted
  useEffect(() => () => void relativity.uBeta.value.set(0, 0, 0), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    // flight runs on the real clock (1×), plus however far Earth has aged ahead of you through time dilation
    const t = nowSinceJ2000() + flight.timeOffset;
    sim.time = t;
    sim.wall += dt;
    advanceBodies(t);
    const s = flight.ship;

    // ride along with the body we're flying relative to (Earth carries us ~30 km/s round the Sun)
    s.pos.add(bodyDisplacement(flight.ref, carry));
    const ref = referenceBody(s.pos);
    if (ref !== flight.ref) {
      // same motion, new frame: v_new = v_old + v_oldBody − v_newBody
      s.vel.add(bodyVelocities[flight.ref]).sub(bodyVelocities[ref]);
      flight.ref = ref;
    }

    const input = read(dt);
    from.copy(s.pos);
    if (!flightStore.get().paused) {
      acc.current += dt;
      let n = 0;
      const earth0 = s.earth;
      while (acc.current >= STEP && n < 24) {
        stepShip(s, input, STEP);
        acc.current -= STEP;
        n++;
      }
      if (n === 24) acc.current = 0;
      flight.timeOffset += s.earth - earth0 - n * STEP;
    }
    flight.blockedBy = proximityGuard(s, obstacles, minDist, from);
    if (flight.blockedBy >= 0 && (s.vel.length() > 0.01 * C_KM_S || s.photon)) {
      // a fast path that would have hit a body: the drive cuts out at the safety limit
      s.vel.set(0, 0, 0);
      flight.throttle = 0;
      flight.emergencyAt = performance.now();
      flight.emergencyBody = flight.blockedBy;
    }
    if (s.arrived && flight.arrive.active) {
      flight.arrive.active = false;
      flight.throttle = 0;
      flight.arrivedAt = performance.now();
      flight.arrivedTarget = flight.arrive.target;
    }
    updateApparent();
    ship.current?.quaternion.copy(s.quat);
  });
  return null;
}

/** Puts an object at (body − ship), in metres. */
/**
 * Puts an object where it appears from the ship, in metres (aberration included). With `tint`, also
 * Doppler-shifts that material's colour as sunlight-coloured (5,800 K) light.
 */
function useFloating(index: number, group: React.RefObject<THREE.Object3D | null>, tint?: { mat: React.RefObject<THREE.Material & { color: THREE.Color } | null>; base: THREE.Color }) {
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.position.copy(flight.apparent[index]).multiplyScalar(M_PER_KM);
    const m = tint?.mat.current;
    if (m) m.color.copy(tint.base).multiply(dopplerTint(flight.doppler[index], 5800, c));
  });
}

function poleQuat(key: string) {
  const n = poleFromMoons(key);
  return n ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n) : new THREE.Quaternion();
}

function PlanetBody({ body, index }: { body: FlightBody; index: number }) {
  const def = PLANETS.find((p) => p.key === body.key)!;
  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFloating(index, group, { mat, base: white });
  const map = prepColorTexture(useTexture(TEX.planet(def.key)));
  const clouds = useTexture(TEX.earthClouds);
  const ringMap = useTexture(TEX.saturnRing);
  const R = body.radiusKm * M_PER_KM;
  const pole = useMemo(() => poleQuat(def.key), [def.key]);
  const ring = useMemo(() => (def.ring ? polarRingGeometry(R * def.ring.inner, R * def.ring.outer, 256, 1, true) : null), [def, R]);
  useFrame(() => {
    if (spin.current) spin.current.rotation.y = spinAngle(def.rotationHours, def.spin);
  });
  return (
    <group ref={group}>
      <group quaternion={pole}>
        <mesh ref={spin}>
          <sphereGeometry args={[R, 192, 128]} />
          <meshStandardMaterial ref={mat} map={map} roughness={0.95} metalness={0} />
          {def.key === "earth" && (
            <mesh scale={1.004}>
              <sphereGeometry args={[R, 192, 128]} />
              <meshStandardMaterial color="#ffffff" alphaMap={clouds} transparent depthWrite={false} roughness={1} />
            </mesh>
          )}
        </mesh>
        {ring && (
          <mesh geometry={ring} rotation={[-Math.PI / 2, 0, 0]}>
            <meshStandardMaterial map={prepColorTexture(ringMap)} transparent alphaTest={0.06} side={THREE.DoubleSide} roughness={1} depthWrite={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

function MoonBody({ body, index }: { body: FlightBody; index: number }) {
  const group = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const base = useMemo(() => new THREE.Color(MOON_TINT[body.key] ?? "#ffffff"), [body.key]);
  useFloating(index, group, { mat, base });
  const map = prepColorTexture(useTexture(TEX.moon));
  const R = body.radiusKm * M_PER_KM;
  return (
    <group ref={group}>
      <mesh>
        <sphereGeometry args={[R, 128, 96]} />
        <meshStandardMaterial ref={mat} map={map} color={base} roughness={1} />
      </mesh>
    </group>
  );
}

function SunBody() {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.Sprite>(null);
  const light = useRef<THREE.PointLight>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const base = useMemo(() => new THREE.Color(3.2, 2.9, 2.5), []);
  useFloating(0, group, { mat, base });
  const tex = prepColorTexture(useTexture(TEX.sun));
  const R = FLIGHT_BODIES[0].radiusKm * M_PER_KM;
  const glowTex = useMemo(
    () => radialGlowTexture([[0, "rgba(255,248,230,1)"], [0.08, "rgba(255,226,170,0.75)"], [0.25, "rgba(255,180,100,0.18)"], [1, "rgba(0,0,0,0)"]]),
    []
  );
  useEffect(() => () => glowTex.dispose(), [glowTex]);
  useFrame(() => {
    if (mesh.current) mesh.current.rotation.y = spinAngle(SUN_ROTATION_HOURS, 0.1);
    const g = group.current;
    if (!g || !glow.current) return;
    // glare keeps a steady size on screen (the eye's response to a light this bright), never smaller than the corona
    const d = g.position.length();
    const s = Math.max(R * 6, d * 0.16);
    glow.current.scale.set(s, s, 1);
  });
  return (
    <group ref={group}>
      <mesh ref={mesh}>
        <sphereGeometry args={[R, 96, 64]} />
        <meshBasicMaterial ref={mat} map={tex} color={base} toneMapped={false} />
      </mesh>
      <sprite ref={glow}>
        <spriteMaterial map={glowTex} blending={THREE.AdditiveBlending} depthWrite={false} depthTest={false} transparent toneMapped={false} color={new THREE.Color(1.4, 1.25, 1.0)} />
      </sprite>
      {/* sunlight: no falloff over the scene (the Sun is the only light source; brightness is tuned for the eye) */}
      <pointLight ref={light} intensity={2.6} decay={0} distance={0} color="#fff3e2" />
    </group>
  );
}

const STREAKS = 900;
const streakVertex = /* glsl */ `
  attribute vec3 seed; // x, y offset (m), phase
  attribute float tip; // 0 = tail, 1 = head
  uniform float uTime;
  uniform float uSpeed;
  uniform float uLength;
  varying float vTip;
  void main() {
    float range = 2400.0;
    float z = -mod(seed.z * range + uTime * uSpeed, range) + 300.0;
    vec3 p = vec3(seed.xy, z - tip * uLength);
    vTip = tip;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const streakFragment = /* glsl */ `
  uniform float uOpacity;
  varying float vTip;
  void main() {
    vec3 col = mix(vec3(0.35, 0.6, 1.0), vec3(0.9, 0.97, 1.0), vTip);
    gl_FragColor = vec4(col * uOpacity * (0.25 + 0.75 * vTip), 1.0);
  }
`;

/**
 * Warp (science fiction): streaks of stretched starlight stream past the ship, longer and faster
 * the higher the warp factor. Lives in the ship's frame, aligned with its motion.
 */
/** Built once, outside React (random seeds and per-frame uniform writes don't belong in render). */
function makeStreaks() {
  const seed = new Float32Array(STREAKS * 2 * 3), tip = new Float32Array(STREAKS * 2), pos = new Float32Array(STREAKS * 2 * 3);
  for (let i = 0; i < STREAKS; i++) {
    const a = Math.random() * Math.PI * 2, r = 40 + Math.pow(Math.random(), 0.7) * 700, ph = Math.random();
    for (let e = 0; e < 2; e++) {
      seed.set([Math.cos(a) * r, Math.sin(a) * r, ph], (i * 2 + e) * 3);
      tip[i * 2 + e] = e;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 3));
  geometry.setAttribute("tip", new THREE.BufferAttribute(tip, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSpeed: { value: 0 }, uLength: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: streakVertex,
    fragmentShader: streakFragment,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
  return { geometry, material, level: 0, q: new THREE.Quaternion(), z: new THREE.Vector3(0, 0, -1), d: new THREE.Vector3() };
}
let streaks: ReturnType<typeof makeStreaks> | null = null;
const getStreaks = () => (streaks ??= makeStreaks());

/**
 * Warp (science fiction): streaks of stretched starlight stream past the ship, longer and faster
 * the higher the warp factor. Lives in the ship's frame, aligned with its motion.
 */
function WarpStreaks() {
  const group = useRef<THREE.Group>(null);
  const lines = useRef<THREE.LineSegments>(null);
  useEffect(() => {
    const st = getStreaks();
    if (lines.current) {
      lines.current.geometry = st.geometry;
      lines.current.material = st.material;
    }
  }, []);
  useFrame((state, delta) => {
    const st = getStreaks();
    const s = flight.ship;
    const v = s.vel.length();
    const w = s.gamma === 1 && !s.photon ? warpFactor(v) : 0;
    st.level += ((w > 0 ? Math.min(1, 0.35 + w * 0.13) : 0) - st.level) * (1 - Math.exp(-delta * 3));
    const u = st.material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uOpacity.value = st.level * 1.6;
    u.uSpeed.value = 1500 + 2200 * w;
    u.uLength.value = 60 + 160 * w;
    const g = group.current;
    if (g) {
      g.visible = st.level > 0.01;
      if (v > 0) g.quaternion.copy(st.q.setFromUnitVectors(st.z, st.d.copy(s.vel).divideScalar(v)));
    }
  });
  return (
    <group ref={group} visible={false}>
      <lineSegments ref={lines} frustumCulled={false} />
    </group>
  );
}

const CAM = {
  near: { offset: new THREE.Vector3(0, 9, 52), look: new THREE.Vector3(0, 3, -40) },
  far: { offset: new THREE.Vector3(0, 30, 165), look: new THREE.Vector3(0, 4, -60) },
};

/** Chase cameras on a soft spring arm: the ship visibly leans into turns, switching views blends smoothly. */
function FlightCamera() {
  const view = useFlight((s) => s.camera);
  const launch = useFlight((s) => s.launchNonce);
  const snap = useRef(true);
  const v = useMemo(() => ({ want: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), wantUp: new THREE.Vector3(), arm: new THREE.Quaternion(), euler: new THREE.Euler() }), []);

  useEffect(() => {
    snap.current = true;
  }, [launch]);

  useFrame((state, delta) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const dt = Math.min(delta, 0.1);
    const q = flight.ship.quat;
    const c = CAM[view];
    // free look (right mouse): swing the arm around the ship; let go and it eases back behind
    const L = flight.look;
    if (!L.active) {
      const back = Math.exp(-dt * 2.5);
      L.yaw *= back;
      L.pitch *= back;
    }
    const swing = Math.min(1, Math.hypot(L.yaw, L.pitch) * 3);
    v.arm.setFromEuler(v.euler.set(L.pitch, L.yaw, 0, "YXZ"));
    v.want.copy(c.offset).applyQuaternion(v.arm).applyQuaternion(q);
    v.look.copy(c.look).multiplyScalar(1 - swing).applyQuaternion(q);
    v.wantUp.set(0, 1, 0).applyQuaternion(q);
    const k = snap.current ? 1 : 1 - Math.exp(-dt * 4.5);
    camera.position.lerp(v.want, k);
    v.up.lerp(v.wantUp, k).normalize();
    camera.up.copy(v.up);
    camera.lookAt(v.look);
    // a slightly wider view as speed builds
    const speed = flight.ship.vel.length();
    // near light speed, wider still: the sky crowds forward and a wide view shows the ring forming
    const b = relativity.uBeta.value.length();
    const fov = 58 + 12 * Math.min(1, Math.log10(1 + speed) / Math.log10(501)) + 14 * Math.max(0, (b - 0.3) / 0.7) + (warpFactor(speed) > 0 ? 6 : 0);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * (snap.current ? 1 : 1 - Math.exp(-dt * 2));
      camera.updateProjectionMatrix();
    }
    snap.current = false;
    flight.camera = camera;
  });
  return null;
}

function World() {
  const ship = useRef<THREE.Group>(null);
  return (
    <>
      <FlightLoop ship={ship} />
      <Sky />
      <StarField />
      <SunBody />
      {FLIGHT_BODIES.map((b, i) =>
        b.kind === "planet" ? <PlanetBody key={b.key} body={b} index={i} /> : b.kind === "moon" ? <MoonBody key={b.key} body={b} index={i} /> : null
      )}
      <Ship group={ship} />
      <WarpStreaks />
      <FlightCamera />
    </>
  );
}

export default function FlightScene() {
  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: false, logarithmicDepthBuffer: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 }}
      camera={{ fov: 58, near: 0.5, far: 1e14, position: [0, 9, 52] }}
    >
      <color attach="background" args={["#020306"]} />
      <ambientLight intensity={0.015} color="#8899bb" />
      <Suspense fallback={null}>
        <World />
      </Suspense>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.7} luminanceThreshold={1.0} luminanceSmoothing={0.25} radius={0.55} />
        <Vignette offset={0.25} darkness={0.7} />
      </EffectComposer>
    </Canvas>
  );
}
