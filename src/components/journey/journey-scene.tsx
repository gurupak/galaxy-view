"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { Sky } from "@/components/scene/sky";
import { StarField } from "@/components/scene/real-sky/star-field";
import { STAR_SPRITE_FRAGMENT, STAR_SPRITE_SIZE } from "@/components/scene/real-sky/star-sprite";
import { Ship } from "@/components/flight/ship";
import { flight } from "@/lib/flight/store";
import { aberrate, blackbodyRGB, relativity } from "@/lib/flight/relativity";
import { raDecToScene } from "@/lib/sky";
import { helio, nowSinceJ2000 } from "@/lib/ephemeris";
import { NEARBY_STARS } from "@/lib/nearby-stars.gen";
import { spectralTemp } from "@/lib/journey/destinations";
import { AU_LY, stateAtTau, type Trip } from "@/lib/journey/relativity";
import { frame, journeyStore, playback, shipYearsPerSecond, useJourney } from "@/lib/journey/store";
import { radialGlowTexture } from "@/lib/textures";

/*
 * The near light speed journey. The ship sits at the origin (metres, like flight mode) and the sky is
 * drawn as directions only. Stars near enough to shift as we travel (the Sun, the destination and the
 * catalogue's nearby stars) are real 3D points in light years: each frame they're placed where they
 * appear from the ship's position, and, with "real view" on, bent forward by aberration and
 * recoloured by the Doppler shift exactly as the flight mode's sky shaders do.
 */

/** Visual β is capped: the GPU works in 32-bit floats, which can't tell 0.999999c from c. */
const VIEW_BETA_CAP = 0.99999;
const SCENE_FAR = 1e6; // where the 3D stars are drawn (they're directions; size comes from magnitude)
const MIN_DIST_LY = AU_LY; // nothing is drawn closer than 1 AU (the ship parks about there)

const planckV = (t: number) => 1 / Math.expm1(Math.min(26_160 / Math.max(t, 1), 80));

interface SkyStar {
  name: string;
  pos: THREE.Vector3; // ly from the Sun, scene axes
  absmag: number;
  temp: number;
  /** extinction by dust at the start of the trip, magnitudes (fades with distance travelled toward it) */
  dust: number;
}

const SUN: SkyStar = { name: "Sun", pos: new THREE.Vector3(), absmag: 4.83, temp: 5772, dust: 0 };

/** The 3D stars: the Sun, every catalogue nearby star (≤ 1,500 ly) and the destination if it isn't one of them. */
function useSkyStars() {
  const destination = useJourney((s) => s.destination);
  return useMemo(() => {
    const list: SkyStar[] = [SUN];
    for (const s of NEARBY_STARS) {
      list.push({ name: s.name, pos: raDecToScene(s.ra, s.dec).multiplyScalar(s.name === destination.name ? destination.ly : s.ly), absmag: s.absmag, temp: spectralTemp(s.spect), dust: 0 });
    }
    let dest = list.findIndex((s) => s.name === destination.name);
    if (dest < 0) {
      list.push({ name: destination.name, pos: raDecToScene(destination.ra, destination.dec).multiplyScalar(destination.ly), absmag: destination.absmag, temp: destination.temp, dust: destination.dustMag ?? 0 });
      dest = list.length - 1;
    } else list[dest].temp = destination.temp;
    // the catalogue copies (fixed directions) of these stars are hidden from the background sky
    const hide = NEARBY_STARS.map((s) => raDecToScene(s.ra, s.dec));
    return { list, dest, hide, galaxy: destination.kind === "galaxy" };
  }, [destination]);
}

/** Where the ship starts: Earth's real position right now (so the Sun starts off to one side). */
function earthNowLy(out: THREE.Vector3) {
  const p = helio("earth", nowSinceJ2000());
  return out.set(p.x, p.z, -p.y).multiplyScalar(AU_LY);
}

const starVertex = /* glsl */ `
  attribute float mag;
  attribute vec3 tint;
  uniform float pixelRatio;
  varying vec3 vColor;
  ${STAR_SPRITE_SIZE}
  void main() {
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww;
    float size;
    starSprite(mag, tint, 1.15, pixelRatio, size, vColor);
  }
`;

const scratch = { rel: new THREE.Vector3(), dir: new THREE.Vector3(), tint: new THREE.Color(), beta: new THREE.Vector3(), ship: new THREE.Vector3() };

/** Apparent direction, magnitude and tint of a star seen from `ship` (ly) moving at `beta` (fraction of c). */
function observe(s: SkyStar, ship: THREE.Vector3, beta: THREE.Vector3, startDist: number, outDir: THREE.Vector3, outTint: THREE.Color): number {
  const rel = scratch.rel.copy(s.pos).sub(ship);
  const d = Math.max(rel.length(), MIN_DIST_LY);
  rel.normalize();
  // the star is at rest in the home frame, so light reaching us now comes from where it is now
  const D = aberrate(rel, beta, outDir);
  let mag = s.absmag + 5 * Math.log10(d / 3.26156 / 10);
  if (s.dust > 0) mag += s.dust * Math.min(1, d / Math.max(startDist, 1e-9));
  if (D !== 1) {
    // point source: visible flux × D^-2 × (black body at D·T over black body at T, at 550 nm), as in the sky shaders
    const f = Math.min(planckV(D * s.temp) / planckV(s.temp) / (D * D), 30);
    mag -= 2.5 * Math.log10(Math.max(f, 1e-30));
  }
  blackbodyRGB(D * s.temp, outTint);
  outTint.setRGB(0.35 + 0.65 * outTint.r, 0.35 + 0.65 * outTint.g, 0.35 + 0.65 * outTint.b);
  return mag;
}

/**
 * The route, set at each launch: the ship leaves from Earth's real position and flies straight at the
 * destination. Module state (one journey scene exists at a time), written in effects, read in frames.
 */
const route = {
  start: new THREE.Vector3(),
  toward: new THREE.Vector3(1, 0, 0),
  /** flip axis: perpendicular to the route, roughly "sideways" */
  axis: new THREE.Vector3(0, 0, 1),
  /** "up" for the ship and camera: perpendicular to the route, as close to ecliptic north as it can be */
  up: new THREE.Vector3(0, 1, 0),
  /** each 3D star's distance from the launch point, ly */
  startDist: [] as number[],
  destDir: new THREE.Vector3(),
  sunDir: new THREE.Vector3(),
};
function setRoute(stars: ReturnType<typeof useSkyStars>) {
  earthNowLy(route.start);
  route.toward.copy(stars.list[stars.dest].pos).sub(route.start).normalize();
  route.axis.crossVectors(route.toward, new THREE.Vector3(0, 1, 0));
  if (route.axis.lengthSq() < 1e-6) route.axis.set(1, 0, 0);
  route.axis.normalize();
  route.up.crossVectors(route.axis, route.toward).normalize();
  route.startDist = stars.list.map((s) => s.pos.distanceTo(route.start));
  frame.destDir = route.destDir;
  frame.sunDir = route.sunDir;
}

/** Ship position (ly, scene axes) for a trip state: from Earth, straight toward the destination. */
const shipPos = (x: number, out: THREE.Vector3) => out.copy(route.start).addScaledVector(route.toward, x);

function NearbyStars({ stars }: { stars: ReturnType<typeof useSkyStars> }) {
  const gl = useThree((s) => s.gl);
  const { geometry, material } = useMemo(() => {
    const n = stars.list.length;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("mag", new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const m = new THREE.ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 } },
      vertexShader: starVertex,
      fragmentShader: STAR_SPRITE_FRAGMENT,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    return { geometry: g, material: m };
  }, [stars]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  const points = useRef<THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>>(null);

  // glare around anything brighter than about Venus (the eye's response; it's what makes "arriving" read)
  const glow = useRef<THREE.Sprite>(null);
  const sunGlow = useRef<THREE.Sprite>(null);
  const glowTex = useMemo(() => radialGlowTexture([[0, "rgba(255,255,255,1)"], [0.1, "rgba(255,240,220,0.6)"], [0.35, "rgba(255,210,170,0.12)"], [1, "rgba(0,0,0,0)"]]), []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  useFrame(() => {
    const pts = points.current;
    if (!pts) return;
    const v = scratch;
    pts.material.uniforms.pixelRatio.value = gl.getPixelRatio();
    const geo = pts.geometry;
    const st = frame.state;
    const ship = shipPos(st.x, scratch.ship);
    const beta = scratch.beta.set(0, 0, 0);
    const real = journeyStore.get().realView;
    frame.viewCapped = false;
    if (real && Math.abs(st.beta) > 1e-4) {
      const b = Math.min(1 - st.oneMinusBeta, VIEW_BETA_CAP);
      frame.viewCapped = 1 - st.oneMinusBeta > VIEW_BETA_CAP;
      beta.copy(route.toward).multiplyScalar(Math.sign(st.beta) * b);
    }
    relativity.uBeta.value.copy(beta);
    const pos = geo.attributes.position.array as Float32Array;
    const mag = geo.attributes.mag.array as Float32Array;
    const tint = geo.attributes.tint.array as Float32Array;
    stars.list.forEach((s, i) => {
      let m = observe(s, ship, beta, route.startDist[i] ?? 1, v.dir, v.tint);
      if (stars.galaxy && i === stars.dest) m = Math.max(m, -12); // drawn as a glow below as well
      pos.set([v.dir.x * SCENE_FAR, v.dir.y * SCENE_FAR, v.dir.z * SCENE_FAR], i * 3);
      mag[i] = m;
      tint.set([v.tint.r, v.tint.g, v.tint.b], i * 3);
      if (i === stars.dest) {
        route.destDir.copy(v.dir);
        frame.destMag = m;
        placeGlow(glow.current, v.dir, m, v.tint, stars.galaxy ? galaxyAngle(s, ship) : 0);
      }
      if (i === 0) {
        route.sunDir.copy(v.dir);
        frame.sunMag = m;
        placeGlow(sunGlow.current, v.dir, m, v.tint, 0);
      }
    });
    geo.attributes.position.needsUpdate = true;
    geo.attributes.mag.needsUpdate = true;
    geo.attributes.tint.needsUpdate = true;
  });

  return (
    <>
      <points ref={points} geometry={geometry} material={material} renderOrder={-8} frustumCulled={false} />
      <sprite ref={glow} renderOrder={-7} frustumCulled={false}>
        <spriteMaterial map={glowTex} blending={THREE.AdditiveBlending} depthWrite={false} depthTest={false} transparent toneMapped={false} />
      </sprite>
      <sprite ref={sunGlow} renderOrder={-7} frustumCulled={false}>
        <spriteMaterial map={glowTex} blending={THREE.AdditiveBlending} depthWrite={false} depthTest={false} transparent toneMapped={false} />
      </sprite>
    </>
  );
}

/** Angular radius (radians) of a galaxy destination: ~50,000 ly for Andromeda's disc, ~5,000 ly for the bulge. */
function galaxyAngle(s: SkyStar, ship: THREE.Vector3) {
  const r = s.name.startsWith("Andromeda") ? 55_000 : 5_000;
  return Math.atan(r / Math.max(s.pos.distanceTo(ship), 1));
}

const GLOW_DIST = 1e5;
function placeGlow(sprite: THREE.Sprite | null, dir: THREE.Vector3, mag: number, tint: THREE.Color, angle: number) {
  if (!sprite) return;
  // the sprite is drawn in camera-relative space: the camera is a few hundred metres from the ship
  const brightness = Math.pow(10, -0.4 * (mag + 4)); // 1 at magnitude −4 (Venus at its brightest)
  const strength = Math.min(1, Math.max(0, Math.log10(brightness + 1e-9) / 4 + 0.25));
  // a galaxy we're inside of is a soft wash over the whole sky, not a blinding disc
  const size = Math.min(Math.max(angle * 2.4, 0.01 + 0.25 * strength), 3) * GLOW_DIST;
  sprite.visible = strength > 0.01 || angle > 0.002;
  sprite.position.copy(dir).multiplyScalar(GLOW_DIST);
  sprite.scale.set(size, size, 1);
  const m = sprite.material as THREE.SpriteMaterial;
  const a = angle > 0 ? Math.min(0.45, Math.max(strength * 0.6, angle * 6)) : strength;
  m.color.setRGB(tint.r * a * 1.6, tint.g * a * 1.6, tint.b * a * 1.6);
}

/** Advances the playback clock and works out this frame's trip state. Mounted first. */
function JourneyLoop() {
  useFrame((_, delta) => {
    const st = journeyStore.get();
    const trip = st.trip;
    if (st.playing && !st.setup) {
      const before = playback.tau;
      playback.tau = Math.min(trip.tauTotal, playback.tau + Math.min(delta, 0.1) * shipYearsPerSecond(st));
      // a round trip pauses on arrival, so there's time to take in the clocks before heading home
      if (trip.plan.roundTrip && before < trip.arriveTau && playback.tau >= trip.arriveTau) {
        playback.tau = trip.arriveTau;
        journeyStore.set({ playing: false });
      }
      if (playback.tau >= trip.tauTotal) journeyStore.set({ playing: false });
    }
    frame.state = stateAtTau(trip, playback.tau);
    // fade the Earth sky as it stops applying: background stars by ~1,000 ly, the Milky Way band by ~5,000 ly
    const far = frame.state.x;
    frame.skyFade = 1 - smooth((Math.log10(Math.max(far, 1)) - 2) / 1); // 100 → 1,000 ly
  });
  return null;
}
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const bandFade = () => 1 - smooth((Math.log10(Math.max(frame.state.x, 1)) - 2.7) / 1);

/** Which way the ship's nose points along the route: +1 toward the destination, −1 toward home. */
function noseSign(trip: Trip, i: number) {
  const s = trip.segments[i];
  if (s.phase === "stay") return -1;
  return s.phase === "decel" ? -s.dir : s.dir;
}

/**
 * Ship attitude and engine. A real ship flips end over end at the midpoint and brakes with its engine
 * pointing ahead; the flip is animated over a short window around each change of direction (the physics
 * treats it as instant: at these distances a minutes-long flip changes nothing measurable).
 */
const rig = { face: new THREE.Vector3(), m: new THREE.Matrix4(), origin: new THREE.Vector3() };
const stopEngine = () => {
  flight.ship.thrust = 0;
};

function ShipRig({ group }: { group: React.RefObject<THREE.Group | null> }) {
  useEffect(() => stopEngine, []);

  useFrame(() => {
    const trip = journeyStore.get().trip;
    const segs = trip.segments;
    const st = frame.state;
    const i = st.segment;
    const tau = st.tau;
    const w = Math.max(trip.tauTotal * 0.012, 1e-6);
    // facing angle: 0 = nose to the destination, π = nose home; blended across segment boundaries
    const angleOf = (j: number) => (noseSign(trip, j) > 0 ? 0 : Math.PI);
    let theta = angleOf(i);
    let flipping = 0;
    const blend = (j0: number, j1: number, at: number) => {
      const a0 = angleOf(j0), a1 = angleOf(j1);
      if (a0 === a1) return null;
      const p = smooth((tau - (at - w)) / (2 * w));
      flipping = Math.max(flipping, 1 - Math.abs(2 * p - 1));
      return a0 + (a1 - a0) * p;
    };
    if (i > 0 && tau < segs[i].tau0 + w) theta = blend(i - 1, i, segs[i].tau0) ?? theta;
    if (i < segs.length - 1 && tau > segs[i].tau1 - w) theta = blend(i, i + 1, segs[i].tau1) ?? theta;
    if (st.tau >= trip.tauTotal) theta = angleOf(segs.length - 1);
    rig.face.copy(route.toward).applyAxisAngle(route.axis, theta);
    rig.m.lookAt(rig.origin, rig.face, route.up);
    group.current?.quaternion.setFromRotationMatrix(rig.m);
    // engine: full while burning, cut for the flip; none while coasting (and a cruise trip only burns instantly)
    const burning = st.phase === "accel" || st.phase === "decel";
    const done = st.tau >= trip.tauTotal;
    flight.ship.thrust = burning && !done ? 0.85 * (1 - flipping) : 0;
    flight.boost = false;
  });
  return null;
}

/** Orbit camera round the ship; it swings behind the ship whenever the direction of travel reverses. */
const cam = { leg: 0, swing: 0, q: new THREE.Quaternion() };

function placeCamera(camera: THREE.PerspectiveCamera, controls: OrbitControlsImpl | null) {
  // behind and a little above the ship, looking along the route
  camera.position.copy(route.toward).multiplyScalar(-118).addScaledVector(route.up, 26).addScaledVector(route.axis, 30);
  camera.up.copy(route.up);
  controls?.target.set(0, 0, 0);
  controls?.update();
  cam.leg = 0;
  cam.swing = 0;
}

function JourneyCamera() {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const stars = useSkyStars();
  const nonce = useJourney((s) => s.launchNonce);
  useEffect(() => placeCamera(camera, controls.current), [stars, nonce, camera]);

  useFrame((state, delta) => {
    const c = state.camera as THREE.PerspectiveCamera;
    frame.camera = c;
    const leg = frame.state.leg;
    if (leg !== cam.leg) {
      cam.leg = leg;
      cam.swing += Math.PI; // swing round to stay behind the ship
    }
    if (Math.abs(cam.swing) > 1e-4) {
      const step = Math.sign(cam.swing) * Math.min(Math.abs(cam.swing), delta * 2.2);
      cam.swing -= step;
      c.position.applyQuaternion(cam.q.setFromAxisAngle(c.up, step));
      controls.current?.update();
    }
  });
  return <OrbitControls ref={controls} makeDefault enablePan={false} minDistance={45} maxDistance={600} rotateSpeed={0.5} enableDamping dampingFactor={0.08} />;
}

function World() {
  const ship = useRef<THREE.Group>(null);
  const stars = useSkyStars();
  const nonce = useJourney((s) => s.launchNonce);
  // layout effects run before every child's plain effects, so the route is ready when they read it
  useLayoutEffect(() => setRoute(stars), [stars, nonce]);
  // the explorer shares the sky shaders: leave them undistorted
  useEffect(() => () => void relativity.uBeta.value.set(0, 0, 0), []);
  return (
    <>
      <JourneyLoop />
      <Sky fade={bandFade} />
      <StarField fade={() => frame.skyFade} hide={stars.hide} />
      <NearbyStars stars={stars} />
      <Ship group={ship} />
      <ShipRig group={ship} />
      <JourneyCamera />
      {/* key light standing in for the nearest bright star, so the hull reads */}
      <directionalLight position={[-60, 40, 80]} intensity={1.1} color="#fff1e0" />
    </>
  );
}

export default function JourneyScene() {
  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 }}
      camera={{ fov: 60, near: 0.5, far: 2e6, position: [0, 30, 120] }}
    >
      <color attach="background" args={["#020306"]} />
      <ambientLight intensity={0.05} color="#8899bb" />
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
