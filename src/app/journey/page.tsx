import type { Metadata } from "next";
import { JourneyView } from "@/components/journey/journey-view";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Near light speed journey · Galaxy View",
  description: "Fly to Proxima Centauri close to light speed and watch your clock fall behind Earth's: the twin paradox, with real special relativity.",
};

export default async function JourneyPage({ searchParams }: PageProps<"/journey">) {
  const [session, params] = await Promise.all([getSession(), searchParams]);
  const to = typeof params.to === "string" ? params.to : null;
  return <JourneyView member={!!session} to={to} />;
}
