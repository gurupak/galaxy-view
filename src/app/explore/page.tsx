import type { Metadata } from "next";
import { SolarSystemView } from "@/components/solar-system-view";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Explore · Galaxy View" };

export default async function ExplorePage() {
  const session = await getSession();
  return <SolarSystemView member={!!session} />;
}
