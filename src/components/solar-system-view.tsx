"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Overlay } from "./overlay";
import { SkyCard } from "./sky-card";
import { LoadingScreen } from "./scene/loading-screen";
import { goToNow, viewStore } from "@/lib/store";

const SolarScene = dynamic(() => import("./scene/solar-scene"), { ssr: false });

export function SolarSystemView({ member = false }: { member?: boolean }) {
  useEffect(() => {
    viewStore.set({ uiHidden: false, focus: null });
    goToNow(); // the explorer always opens on the real current moment
  }, []);
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      <SolarScene />
      <LoadingScreen />
      <SkyCard />
      <Overlay member={member} />
    </main>
  );
}
