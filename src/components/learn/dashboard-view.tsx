"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Flame, Orbit, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Dashboard } from "@/lib/learn/types";
import { BadgeMedal } from "./badge-icon";
import { useDashboard } from "./use-dashboard";

const SOURCE_LABEL: Record<string, string> = {
  lesson: "Lesson finished", quiz: "Quiz passed", perfect: "Perfect quiz", module: "Module complete", level: "Level complete",
  badge: "Badge bonus", streak: "Daily streak", discovery: "New discovery",
};

function pretty(slug: string) {
  return slug.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function LiveDot({ live }: { live: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-white/45" title={live ? "Progress updates appear here instantly" : "Connecting…"}>
      <span className={cn("size-1.5 rounded-full", live ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400" : "bg-white/30")} /> {live ? "Live" : "Connecting"}
    </span>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Flame; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <p className="flex items-center gap-1.5 text-xs uppercase tracking-[0.2em] text-white/45">
        <Icon className="size-3.5" /> {label}
      </p>
      <p className="mt-2 font-mono text-2xl text-white tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-white/40">{hint}</p>}
    </div>
  );
}

export function DashboardView({ initial, name }: { initial: Dashboard; name: string }) {
  const { data, live } = useDashboard(initial);
  const p = data.profile;
  const earned = data.badges.filter((b) => b.earned_at);
  const shelf = [...earned, ...data.badges.filter((b) => !b.earned_at && !b.coming_soon)].slice(0, 12);

  return (
    <div className="pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">Dashboard</p>
          <h1 className="mt-3 text-3xl font-light tracking-tight text-white sm:text-4xl">Welcome aboard, {name}.</h1>
          <p className="mt-2 text-white/60">
            <span className="text-white">{p.rank}</span> · {data.levels.find((l) => l.slug === p.level)?.title ?? "Stargazer"} level
          </p>
        </div>
        <LiveDot live={live} />
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Sparkles} label="XP" value={p.xp_total.toLocaleString()} />
        <Stat icon={Flame} label="Streak" value={`${p.streak_current} ${p.streak_current === 1 ? "day" : "days"}`} hint={`Best: ${p.streak_longest}`} />
        <Stat icon={BookOpen} label="Lessons" value={`${data.lessons_completed}`} hint={`of ${data.lessons_total}`} />
        <Stat icon={Trophy} label="Badges" value={`${earned.length}`} hint={`of ${data.badges.filter((b) => !b.coming_soon).length}`} />
      </div>

      {data.next_lesson ? (
        <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/[0.08] to-transparent p-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-[0.25em] text-primary/80">{data.lessons_completed ? "Up next" : "Start here"}</p>
            <p className="mt-1 text-xl text-white">{data.next_lesson.title}</p>
            <p className="mt-1 text-sm text-white/55">
              {data.next_lesson.level} · {data.next_lesson.module} · {data.next_lesson.minutes} min
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" className="border-white/15">
              <Link href={`/explore?lesson=${data.next_lesson.slug}`}>
                <Orbit /> In 3D
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/courses/${data.next_lesson.slug}`}>
                Continue <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-emerald-400/30 p-5 text-white/75">You&apos;ve finished every lesson written so far. New levels are on the way.</div>
      )}

      {data.in_progress.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {data.in_progress.map((l) => (
            <Link key={l.lesson} href={`/courses/${l.lesson}`} className="rounded-full border border-white/10 px-3 py-1.5 text-sm text-white/70 hover:border-white/25">
              {l.title} <span className="text-white/40">· {l.percent}%</span>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="text-sm uppercase tracking-[0.25em] text-white/50">Course progress</h2>
          <div className="mt-4 space-y-5">
            {data.levels.map((lv) => (
              <div key={lv.slug}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-white">{lv.title}</span>
                  <span className="text-white/45">{lv.written === 0 ? "Coming soon" : `${lv.completed}/${lv.lessons}`}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${(100 * lv.completed) / lv.lessons}%` }} />
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {lv.modules.map((m) => (
                    <div key={m.slug} className="truncate text-[11px] text-white/40" title={`${m.title}: ${m.completed}/${m.lessons}`}>
                      <div className="mb-1 h-1 rounded-full bg-white/10">
                        <div className={cn("h-full rounded-full", m.completed === m.lessons ? "bg-emerald-400" : "bg-primary/70")} style={{ width: `${(100 * m.completed) / m.lessons}%` }} />
                      </div>
                      {m.title}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <Button asChild variant="link" className="mt-3 px-0 text-primary">
            <Link href="/courses">See the full course map</Link>
          </Button>
        </section>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm uppercase tracking-[0.25em] text-white/50">Badges</h2>
            <Link href="/profile" className="text-xs text-white/45 hover:text-white">
              All badges
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3">
            {shelf.map((b) => (
              <BadgeMedal key={b.slug} badge={b} size="sm" />
            ))}
          </div>

          <h2 className="mt-8 text-sm uppercase tracking-[0.25em] text-white/50">Recent activity</h2>
          {data.activity.length === 0 ? (
            <p className="mt-3 text-sm text-white/45">Nothing yet. Finish a lesson or visit a planet in the explorer.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {data.activity.map((a) => (
                <li key={`${a.source}:${a.source_id}`} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-white/70">
                    {SOURCE_LABEL[a.source] ?? pretty(a.source)}
                    {a.source !== "streak" && <span className="text-white/40"> · {pretty(a.source_id)}</span>}
                  </span>
                  <span className="shrink-0 font-mono text-primary">+{a.amount}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
