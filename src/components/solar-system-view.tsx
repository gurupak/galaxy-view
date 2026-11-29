"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Overlay } from "./overlay";
import { SkyCard } from "./sky-card";
import { LoadingScreen } from "./scene/loading-screen";
import { goToNow, viewStore } from "@/lib/store";
import { leaveFlight, useFlight } from "@/lib/flight/store";

const SolarScene = dynamic(() => import("./scene/solar-scene"), { ssr: false });
// flight mode's code only downloads the first time someone presses Fly
const FlightScene = dynamic(() => import("./flight/flight-scene"), { ssr: false });
const FlightHud = dynamic(() => import("./flight/flight-hud").then((m) => m.FlightHud), { ssr: false });

export function SolarSystemView({ member = false }: { member?: boolean }) {
  useEffect(() => {
    viewStore.set({ uiHidden: false, focus: null });
    goToNow(); // the explorer always opens on the real current moment
    return () => leaveFlight();
  }, []);
  const flying = useFlight((s) => s.active);
  useEffect(() => {
    if (!flying) goToNow(); // back from flight: the explorer resumes on the real clock
  }, [flying]);
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      {flying ? (
        <>
          <FlightScene />
          <FlightHud />
        </>
      ) : (
        <>
          <SolarScene />
          <SkyCard />
          <Overlay member={member} />
        </>
      )}
      <LoadingScreen />
    </main>
  );
}
