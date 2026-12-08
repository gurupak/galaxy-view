"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { LoadingScreen } from "@/components/scene/loading-screen";
import { JourneyHud } from "./journey-hud";
import { DESTINATIONS } from "@/lib/journey/destinations";
import { GUEST_SETTINGS, journeyStore, playback } from "@/lib/journey/store";

const JourneyScene = dynamic(() => import("./journey-scene"), { ssr: false });

export function JourneyView({ member, to }: { member: boolean; to: string | null }) {
  useEffect(() => {
    const dest = DESTINATIONS.find((d) => d.key === to);
    playback.tau = 0;
    if (member) journeyStore.set({ member, setup: true, playing: false, ...(dest ? { dest: dest.key } : {}) });
    // guests: Proxima Centauri on a 1 g rocket (round trip, stay and age are theirs to set)
    else {
      const s = journeyStore.get();
      journeyStore.set({ ...GUEST_SETTINGS, roundTrip: s.roundTrip, stayYears: s.stayYears, age: s.age, member, setup: true, playing: false, gate: dest && !dest.guest ? `Flying to ${dest.name}` : null });
    }
  }, [member, to]);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030407]">
      <JourneyScene />
      <JourneyHud />
      <LoadingScreen />
    </main>
  );
}
