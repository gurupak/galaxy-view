import type { Metadata } from "next";
import { SolarSystemView } from "@/components/solar-system-view";
import { LessonPanel } from "@/components/learn/lesson-panel";
import { DiscoveryTracker } from "@/components/learn/discovery-tracker";
import { LiveToasts } from "@/components/learn/live-toasts";
import { getSession } from "@/lib/auth/session";
import { getLesson } from "@/lib/learn/server";

export const metadata: Metadata = { title: "Explore · Galaxy View" };

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const { lesson: slug, step } = await searchParams;
  const [session, lesson] = await Promise.all([
    getSession(),
    typeof slug === "string" && /^[a-z0-9-]{1,80}$/.test(slug) ? getLesson(slug) : Promise.resolve(null),
  ]);
  const initialStep = typeof step === "string" && /^\d+$/.test(step) ? Number(step) : undefined;
  return (
    <>
      <SolarSystemView member={!!session} />
      {/* ?lesson=<slug>: take the lesson inside the scene (guests: the preview lesson only) */}
      {lesson?.ok && <LessonPanel key={lesson.data.slug} lesson={lesson.data} initialStep={initialStep} />}
      {session && <DiscoveryTracker />}
      {session && <LiveToasts />}
    </>
  );
}
