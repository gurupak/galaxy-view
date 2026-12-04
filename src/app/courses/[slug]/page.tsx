import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LessonPlayer } from "@/components/learn/lesson-player";
import { getLesson } from "@/lib/learn/server";

export async function generateMetadata({ params }: PageProps<"/courses/[slug]">): Promise<Metadata> {
  const res = await getLesson((await params).slug);
  return { title: res.ok ? `${res.data.title} · Galaxy View` : "Lesson · Galaxy View" };
}

export default async function LessonPage({ params, searchParams }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const { step } = await searchParams;
  const res = await getLesson(slug);

  if (!res.ok && res.status === 404) notFound();
  if (!res.ok && res.status === 403) {
    return (
      <div className="mx-auto max-w-lg pt-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/15 text-primary">
          <Lock className="size-5" />
        </span>
        <h1 className="mt-4 text-2xl font-light text-white">This lesson is for members</h1>
        <p className="mt-2 text-white/60">Signing up is free. It unlocks every lesson, saves your progress and earns you badges. You can still take the first lesson as a guest.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href={`/sign-up?next=/courses/${slug}`}>
              <Sparkles /> Sign up free
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/courses/earth-in-space">Try the free lesson</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!res.ok) {
    return (
      <div className="pt-16 text-center">
        <h1 className="text-2xl font-light text-white">Lessons are offline</h1>
        <p className="mt-2 text-white/60">{res.detail || "Please try again in a moment."}</p>
      </div>
    );
  }

  const lesson = res.data;
  const initial = typeof step === "string" && /^\d+$/.test(step) ? Number(step) : undefined;
  return (
    <div className="pt-4">
      <Link href="/courses" className="inline-flex items-center gap-1 text-sm text-white/50 hover:text-white">
        <ChevronLeft className="size-4" /> All courses
      </Link>
      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5 sm:p-8">
        <LessonPlayer key={lesson.slug} lesson={lesson} initialStep={initial} />
      </div>
      <ol className="mt-6 flex flex-wrap gap-2 text-xs">
        {lesson.module.lessons.map((l, i) => (
          <li key={l.slug}>
            {l.available && (!lesson.guest || l.slug === lesson.slug) ? (
              <Link href={`/courses/${l.slug}`} className={l.slug === lesson.slug ? "rounded-full bg-white/10 px-3 py-1 text-white" : "rounded-full px-3 py-1 text-white/50 hover:text-white"}>
                {i + 1}. {l.title}
              </Link>
            ) : (
              <span className="rounded-full px-3 py-1 text-white/30">
                {i + 1}. {l.title}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
