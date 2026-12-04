"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronUp, GraduationCap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Lesson } from "@/lib/learn/types";
import { LessonPlayer } from "./lesson-player";

/** A lesson played inside the 3D explorer: each beat moves the camera, and the explore task is checked live. */
export function LessonPanel({ lesson, initialStep }: { lesson: Lesson; initialStep?: number }) {
  const [open, setOpen] = useState(true);
  return (
    <aside
      aria-label={`Lesson: ${lesson.title}`}
      className={cn(
        "animate-in fade-in slide-in-from-right-4 pointer-events-auto fixed inset-x-2 bottom-2 z-30 flex flex-col rounded-2xl border border-white/10 bg-black/75 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:right-6 sm:top-20 sm:w-[400px]",
        open ? "h-[58dvh] p-4 sm:bottom-20 sm:h-auto" : "h-auto px-4 py-3 sm:bottom-auto",
      )}
    >
      <div className={cn("flex items-center gap-2", open && "mb-3")}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/20 text-primary">
          <GraduationCap className="size-4" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{lesson.title}</p>
        <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={() => setOpen((o) => !o)} aria-label={open ? "Minimise lesson" : "Show lesson"}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </Button>
        <Button asChild size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Leave the lesson">
          <Link href={`/courses/${lesson.slug}`}>
            <X />
          </Link>
        </Button>
      </div>
      {/* kept mounted while minimised, so the player keeps its step and quiz answers */}
      <div className={cn("min-h-0 flex-1", !open && "hidden")}>
        <LessonPlayer lesson={lesson} scene initialStep={initialStep} compact />
      </div>
    </aside>
  );
}
