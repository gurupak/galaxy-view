"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Overlay } from "./overlay";
import { viewStore } from "@/lib/store";

const SolarScene = dynamic(() => import("./scene/solar-scene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-xs uppercase tracking-[0.4em] text-white/40">Igniting the Sun…</div>
  ),
});

export function SolarSystemView({ member = false }: { member?: boolean }) {
  useEffect(() => {
    viewStore.set({ paused: false, uiHidden: false, focus: null });
  }, []);
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      <SolarScene />
      <Overlay member={member} />
    </main>
  );
}
