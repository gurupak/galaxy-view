import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseMap } from "@/components/learn/course-map";
import { getCatalog } from "@/lib/learn/server";

export const metadata: Metadata = { title: "Courses · Galaxy View" };

export default async function CoursesPage() {
  const res = await getCatalog();
  if (!res.ok) {
    return (
      <div className="pt-16 text-center">
        <h1 className="text-2xl font-light text-white">Courses are offline</h1>
        <p className="mt-2 text-white/60">{res.detail || "Please try again in a moment."}</p>
      </div>
    );
  }
  const cat = res.data;
  return (
    <div className="pt-8">
      <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">Courses</p>
      <h1 className="mt-3 text-3xl font-light tracking-tight text-white sm:text-4xl">From your backyard to the edge of the universe.</h1>
      <p className="mt-3 max-w-2xl text-white/60">
        Four levels, {cat.levels.reduce((n, l) => n + l.modules.length, 0)} modules and {cat.lessons_total} lessons, moving outward in scale. Each lesson is a short story told in the 3D explorer, a hands-on task, and a quick check.
      </p>
      {cat.guest && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] p-4">
          <p className="flex-1 text-sm text-white/75">
            You&apos;re exploring as a guest. Try <span className="text-white">Earth in space</span> for free; sign up to unlock every lesson and save your progress.
          </p>
          <Button asChild size="sm">
            <Link href="/sign-up?next=/courses">
              <Sparkles /> Sign up free
            </Link>
          </Button>
        </div>
      )}
      <CourseMap catalog={cat} />
    </div>
  );
}
