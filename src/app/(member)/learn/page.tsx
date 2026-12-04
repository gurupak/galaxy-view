import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, Orbit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NovaChat } from "@/components/nova/nova-chat";

export const metadata: Metadata = { title: "Learn with Nova · Galaxy View" };

export default async function LearnPage({ searchParams }: PageProps<"/learn">) {
  const { ask } = await searchParams;
  return (
    <div className="pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">Learn with Nova</p>
          <h1 className="mt-3 text-3xl font-light tracking-tight text-white sm:text-4xl">Ask anything about space.</h1>
          <p className="mt-3 max-w-xl text-white/60">
            Nova answers at your level using NASA reference data. Open it inside the explorer and it flies the camera to what it&apos;s explaining.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="rounded-full border-white/15">
            <Link href="/courses">
              <GraduationCap /> Courses
            </Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full border-white/15">
            <Link href="/explore?nova=1">
              <Orbit /> Ask Nova in the 3D explorer
            </Link>
          </Button>
        </div>
      </div>
      <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
        <NovaChat className="h-[min(68dvh,640px)]" initialQuestion={typeof ask === "string" ? ask : ""} />
      </div>
    </div>
  );
}
