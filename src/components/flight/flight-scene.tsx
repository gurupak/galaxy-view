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
import { SUN_MIN_DISTANCE_KM, guardAltitude, proximityGuard, stepShip, type Obstacle } from "@/lib/flight/physics";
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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = nowSinceJ2000(); // flight always runs on the real clock (1×)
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
    if (!flightStore.get().paused) {
      acc.current += dt;
      let n = 0;
      while (acc.current >= STEP && n < 24) {
        stepShip(s, input, STEP);
        acc.current -= STEP;
        n++;
      }
      if (n === 24) acc.current = 0;
    }
    flight.blockedBy = proximityGuard(s, obstacles, minDist);
    ship.current?.quaternion.copy(s.quat);
  });
  return null;
}

/** Puts an object at (body − ship), in metres. */
function useFloating(index: number, group: React.RefObject<THREE.Object3D | null>) {
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const p = bodyPositions[index], s = flight.ship.pos;
    g.position.set((p.x - s.x) * M_PER_KM, (p.y - s.y) * M_PER_KM, (p.z - s.z) * M_PER_KM);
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
  useFloating(index, group);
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
          <meshStandardMaterial map={map} roughness={0.95} metalness={0} />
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
  useFloating(index, group);
  const map = prepColorTexture(useTexture(TEX.moon));
  const R = body.radiusKm * M_PER_KM;
  return (
    <group ref={group}>
      <mesh>
        <sphereGeometry args={[R, 128, 96]} />
        <meshStandardMaterial map={map} color={MOON_TINT[body.key] ?? "#ffffff"} roughness={1} />
      </mesh>
    </group>
  );
}

function SunBody() {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.Sprite>(null);
  const light = useRef<THREE.PointLight>(null);
  useFloating(0, group);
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
        <meshBasicMaterial map={tex} color={new THREE.Color(3.2, 2.9, 2.5)} toneMapped={false} />
      </mesh>
      <sprite ref={glow}>
        <spriteMaterial map={glowTex} blending={THREE.AdditiveBlending} depthWrite={false} depthTest={false} transparent toneMapped={false} color={new THREE.Color(1.4, 1.25, 1.0)} />
      </sprite>
      {/* sunlight: no falloff over the scene (the Sun is the only light source; brightness is tuned for the eye) */}
      <pointLight ref={light} intensity={2.6} decay={0} distance={0} color="#fff3e2" />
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
    const fov = 58 + 12 * Math.min(1, Math.log10(1 + speed) / Math.log10(501));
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
