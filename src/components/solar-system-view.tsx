"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Overlay } from "./overlay";
import { LoadingScreen } from "./scene/loading-screen";
import { viewStore } from "@/lib/store";

const SolarScene = dynamic(() => import("./scene/solar-scene"), { ssr: false });

export function SolarSystemView({ member = false }: { member?: boolean }) {
  useEffect(() => {
    viewStore.set({ paused: false, uiHidden: false, focus: null });
  }, []);
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      <SolarScene />
      <LoadingScreen />
      <Overlay member={member} />
    </main>
  );
}
