import Link from "next/link";
import { Check, Clock, Lock, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Catalog, CatalogLesson } from "@/lib/learn/types";
import { BadgeIcon } from "./badge-icon";

function LessonRow({ l, n }: { l: CatalogLesson; n: string }) {
  const done = l.progress?.status === "completed";
  const started = !!l.progress && !done;
  const body = (
    <>
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full border font-mono text-[11px]",
          done ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300" : started ? "border-primary/60 text-primary" : "border-white/15 text-white/45",
        )}
      >
        {done ? <Check className="size-4" /> : !l.available ? <Clock className="size-3.5" /> : l.locked ? <Lock className="size-3.5" /> : n}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm", l.available ? "text-white" : "text-white/45")}>{l.title}</span>
        <span className="block truncate text-xs text-white/45">{l.available ? l.summary : "Coming soon"}</span>
      </span>
      {l.available && !l.locked && (
        <span className="hidden shrink-0 items-center gap-1 text-xs text-white/40 sm:flex">
          {started ? `${l.progress!.percent}%` : `${l.minutes} min`}
          <Play className="size-3" />
        </span>
      )}
      {l.available && l.locked && <span className="shrink-0 text-xs text-white/40">Members</span>}
    </>
  );
  const cls = "flex items-center gap-3 rounded-lg px-3 py-2.5";
  if (!l.available) return <li className={cls}>{body}</li>;
  return (
    <li>
      <Link href={l.locked ? `/sign-up?next=/courses/${l.slug}` : `/courses/${l.slug}`} className={cn(cls, "transition-colors hover:bg-white/[0.04]")}>
        {body}
      </Link>
    </li>
  );
}

export function CourseMap({ catalog }: { catalog: Catalog }) {
  return (
    <div className="mt-10 space-y-12">
      {catalog.levels.map((lv, li) => {
        const lessons = lv.modules.flatMap((m) => m.lessons);
        const done = lessons.filter((l) => l.progress?.status === "completed").length;
        const written = lessons.filter((l) => l.available).length;
        return (
          <section key={lv.slug} id={lv.slug}>
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-white/40">
                  Level {li + 1} · {lv.tagline}
                </p>
                <h2 className="mt-1 text-2xl font-light text-white">{lv.title}</h2>
                <p className="mt-1 text-sm text-white/55">
                  {lv.scale}. {lv.audience}
                </p>
              </div>
              <p className="text-sm text-white/50">
                {written === 0 ? "Coming soon" : `${done} of ${lessons.length} done`}
              </p>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {lv.modules.map((m, mi) => (
                <div key={m.slug} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="flex items-center gap-3 px-3 pb-2 pt-1">
                    <span className={cn("grid size-9 place-items-center rounded-full ring-1", m.badge.earned_at ? "bg-primary/20 text-primary ring-primary/40" : "bg-white/5 text-white/40 ring-white/10")} title={`Badge: ${m.badge.name}`}>
                      <BadgeIcon icon={m.badge.icon} className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Module {li * 4 + mi + 1}</p>
                      <h3 className="truncate text-white">{m.title}</h3>
                    </div>
                  </div>
                  <ul>
                    {m.lessons.map((l, i) => (
                      <LessonRow key={l.slug} l={l} n={String(i + 1)} />
                    ))}
                  </ul>
                  <p className="px-3 pt-2 text-xs text-white/35">Badge: {m.badge.name}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
