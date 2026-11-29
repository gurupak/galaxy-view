"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { viewStore } from "@/lib/store";
import { LoadingScreen } from "@/components/scene/loading-screen";

const SolarScene = dynamic(() => import("@/components/scene/solar-scene"), { ssr: false });

/** The opening scene, playing on its own behind the splash headline. */
export function SplashBackdrop() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    viewStore.set({ paused: reduce.matches, focus: null, uiHidden: true });
    const onChange = () => viewStore.set({ paused: reduce.matches });
    reduce.addEventListener("change", onChange);
    return () => {
      reduce.removeEventListener("change", onChange);
      viewStore.set({ paused: false, uiHidden: false });
    };
  }, []);
  return (
    <div className="absolute inset-0" aria-hidden>
      <SolarScene mode="splash" />
      <LoadingScreen variant="veil" />
    </div>
  );
}
