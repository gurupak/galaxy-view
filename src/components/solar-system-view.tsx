"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Overlay } from "./overlay";
import { SkyCard } from "./sky-card";
import { LoadingScreen } from "./scene/loading-screen";
import { CosmicOverlay } from "./cosmos/cosmic-overlay";
import { cosmosStore, useCosmos } from "@/lib/cosmos";
import { goToNow, viewStore } from "@/lib/store";
import { flightStore, leaveFlight, useFlight } from "@/lib/flight/store";
import { cn } from "@/lib/utils";

const SolarScene = dynamic(() => import("./scene/solar-scene"), { ssr: false });
const CosmicScene = dynamic(() => import("./cosmos/cosmic-scene"), { ssr: false });
// flight mode's code only downloads the first time someone presses Fly
const FlightScene = dynamic(() => import("./flight/flight-scene"), { ssr: false });
const FlightHud = dynamic(() => import("./flight/flight-hud").then((m) => m.FlightHud), { ssr: false });

const FADE_MS = 1100;

export function SolarSystemView({ member = false }: { member?: boolean }) {
  const mode = useCosmos((s) => s.mode);
  // the zoom-out canvas is created the first time it's needed, then kept (asleep) for quick returns
  const [cosmicMounted, setCosmicMounted] = useState(false);
  const [cosmicVisible, setCosmicVisible] = useState(false);

  useEffect(() => {
    flightStore.set({ member, tier: member ? flightStore.get().tier : "thrusters" });
  }, [member]);
  useEffect(() => {
    viewStore.set({ uiHidden: false, focus: null });
    cosmosStore.set({ mode: "solar" });
    goToNow(); // the explorer always opens on the real current moment
    return () => leaveFlight();
  }, []);

  // cross-fade between the two canvases
  useEffect(() => {
    if (mode === "entering") {
      const mount = setTimeout(() => setCosmicMounted(true), 0);
      const show = setTimeout(() => setCosmicVisible(true), 60);
      const done = setTimeout(() => cosmosStore.get().mode === "entering" && cosmosStore.set({ mode: "cosmos" }), FADE_MS + 120);
      return () => {
        clearTimeout(mount);
        clearTimeout(show);
        clearTimeout(done);
      };
    }
    if (mode === "leaving") {
      const hide = setTimeout(() => setCosmicVisible(false), 0);
      const done = setTimeout(() => cosmosStore.get().mode === "leaving" && cosmosStore.set({ mode: "solar" }), FADE_MS);
      return () => {
        clearTimeout(hide);
        clearTimeout(done);
      };
    }
  }, [mode]);

  const flying = useFlight((s) => s.active);
  useEffect(() => {
    if (!flying) goToNow(); // back from flight: the explorer resumes on the real clock
  }, [flying]);

  if (flying)
    return (
      <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
        <FlightScene />
        <FlightHud />
        <LoadingScreen />
      </main>
    );

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      {/* the solar canvas (and its HTML labels) fades out as the zoom-out canvas fades in */}
      <div
        className={cn("absolute inset-0 transition-opacity ease-in-out", cosmicVisible && "opacity-0", mode === "cosmos" && "invisible")}
        style={{ transitionDuration: `${FADE_MS}ms` }}
      >
        <SolarScene />
      </div>
      {cosmicMounted && (
        <div
          className={cn("absolute inset-0 transition-opacity ease-in-out", cosmicVisible ? "opacity-100" : "pointer-events-none opacity-0", mode === "solar" && "invisible")}
          style={{ transitionDuration: `${FADE_MS}ms` }}
        >
          <CosmicScene member={member} />
        </div>
      )}
      <LoadingScreen />
      <SkyCard />
      <Overlay member={member} />
      <CosmicOverlay member={member} />
    </main>
  );
}
