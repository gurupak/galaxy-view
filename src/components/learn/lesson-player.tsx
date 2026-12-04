"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Compass, ExternalLink, Orbit, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { viewStore } from "@/lib/store";
import { onLearnEvent, reportStep } from "@/lib/learn/client";
import { goalMet, markTaskDone, playCommands, taskDone } from "@/lib/learn/scene";
import type { Lesson, LessonCommand, QuizResult } from "@/lib/learn/types";
import { RichText } from "./rich-text";
import { Quiz } from "./quiz";
import { BadgeIcon } from "./badge-icon";

type Step =
  | { kind: "hook"; label: string }
  | { kind: "card"; label: string; index: number }
  | { kind: "explore"; label: string }
  | { kind: "quiz"; label: string }
  | { kind: "recap"; label: string };

function stepsOf(lesson: Lesson): Step[] {
  return [
    { kind: "hook", label: "Hook" },
    ...lesson.cards.map((c, index) => ({ kind: "card" as const, label: c.title, index })),
    { kind: "explore", label: "Explore" },
    { kind: "quiz", label: "Check" },
    { kind: "recap", label: "Recap" },
  ];
}

function sceneFor(lesson: Lesson, s: Step): LessonCommand[] {
  if (s.kind === "hook") return lesson.hook.scene;
  if (s.kind === "card") return lesson.cards[s.index].scene;
  // The explore task is the learner's to do: start from the full view; "Show me" plays the lesson's moves.
  if (s.kind === "explore") return lesson.explore.goal ? [{ type: "reset_view" }] : lesson.explore.scene;
  return [];
}

/**
 * One lesson, beat by beat: hook, explain cards, an explorer task, a quiz graded on the server, recap.
 * `scene` is true inside the 3D explorer: each beat then plays its camera moves and the explore task is
 * checked live from the camera. On the plain page the scene beats link into the explorer instead.
 */
export function LessonPlayer({ lesson, scene = false, initialStep, compact = false }: { lesson: Lesson; scene?: boolean; initialStep?: number; compact?: boolean }) {
  const steps = stepsOf(lesson);
  const exploreIndex = steps.findIndex((s) => s.kind === "explore");
  const quizIndex = steps.findIndex((s) => s.kind === "quiz");
  const completed = lesson.progress?.status === "completed";
  const [step, setStep] = useState(() => {
    if (initialStep !== undefined) return Math.max(0, Math.min(initialStep, steps.length - 1));
    if (lesson.progress && !completed) return Math.min(lesson.progress.step, steps.length - 1);
    return 0;
  });
  const reported = useRef(lesson.progress?.step ?? -1);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [badges, setBadges] = useState<{ name: string; icon: string; description: string }[]>([]);
  const [explored, setExplored] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const current = steps[step];
  const passed = completed || !!result?.passed;

  // Save the furthest step (also counts today towards the streak).
  useEffect(() => {
    if (step > reported.current) {
      reported.current = step;
      reportStep(lesson.slug, step, steps.length).catch(() => {});
    }
  }, [step, lesson.slug, steps.length]);

  // Camera moves for this beat, inside the explorer.
  useEffect(() => {
    if (scene) playCommands(sceneFor(lesson, steps[step]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, scene]);

  // The explore task: watched live in the explorer, remembered for the plain page.
  useEffect(() => {
    if (current.kind !== "explore") return;
    const check = () => {
      if (goalMet(lesson.explore.goal)) {
        setExplored(true);
        markTaskDone(lesson.slug);
      }
    };
    const t = setTimeout(() => (scene ? check() : setExplored(taskDone(lesson.slug))), 0);
    const unsub = scene ? viewStore.subscribe(check) : () => {};
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [current.kind, scene, lesson.explore.goal, lesson.slug]);

  // Badges earned while this lesson is open, for the recap.
  useEffect(() => {
    if (lesson.guest) return;
    return onLearnEvent((e) => {
      if (e.type === "badge.earned") setBadges((b) => (b.some((x) => x.name === e.name) ? b : [...b, { name: e.name, icon: e.icon, description: e.description }]));
    });
  }, [lesson.guest]);

  function go(n: number) {
    setStep(Math.max(0, Math.min(n, steps.length - 1)));
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const canContinue = current.kind !== "quiz" || passed;
  const sceneHref = (s: number) => `/explore?lesson=${lesson.slug}&step=${s}`;

  return (
    <div ref={top} className={cn("flex min-h-0 flex-col", compact ? "gap-3" : "gap-5")}>
      {/* progress */}
      <div>
        <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.25em] text-white/45">
          <span className="truncate">{lesson.module.title}</span>
          <span className="shrink-0 font-mono">
            {step + 1}/{steps.length}
          </span>
        </div>
        <div className="mt-2 flex gap-1" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} aria-label="Lesson progress">
          {steps.map((s, i) => (
            <button
              key={i}
              type="button"
              title={s.label}
              aria-label={`Go to ${s.label}`}
              onClick={() => (i <= Math.max(reported.current, step) || completed ? go(i) : undefined)}
              className={cn("h-1.5 flex-1 rounded-full transition-colors", i < step || completed ? "bg-primary" : i === step ? "bg-primary/60" : "bg-white/10")}
            />
          ))}
        </div>
      </div>

      <div className={cn("min-h-0 flex-1", compact && "overflow-y-auto pr-1 [scrollbar-width:thin]")}>
        {current.kind === "hook" && (
          <div className="space-y-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-primary/90">
              {lesson.level.title} · {lesson.minutes} min
            </p>
            <h2 className={cn("font-light tracking-tight text-white", compact ? "text-2xl" : "text-3xl sm:text-4xl")}>{lesson.title}</h2>
            <p className="text-lg leading-relaxed text-white/75">&ldquo;{lesson.hook.caption}&rdquo;</p>
            {!scene && lesson.hook.scene.length > 0 && (
              <Button asChild variant="outline" className="rounded-full border-white/15">
                <Link href={sceneHref(0)}>
                  <Clapperboard /> Take this lesson inside the 3D explorer
                </Link>
              </Button>
            )}
            {completed && (
              <p className="flex items-center gap-2 text-sm text-emerald-300">
                <Check className="size-4" /> You&apos;ve completed this lesson. Review it any time.
              </p>
            )}
          </div>
        )}

        {current.kind === "card" && (
          <div>
            <h3 className={cn("mb-3 font-medium text-white", compact ? "text-lg" : "text-2xl")}>{lesson.cards[current.index].title}</h3>
            <RichText text={lesson.cards[current.index].body} className="leading-relaxed text-white/75" />
            {!scene && lesson.cards[current.index].scene.length > 0 && (
              <Link href={sceneHref(step)} className="mt-4 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                <Orbit className="size-4" /> See it in 3D
              </Link>
            )}
          </div>
        )}

        {current.kind === "explore" && (
          <div className="space-y-4">
            <h3 className={cn("flex items-center gap-2 font-medium text-white", compact ? "text-lg" : "text-2xl")}>
              <Compass className="size-5 text-primary" /> Your turn
            </h3>
            <p className="leading-relaxed text-white/80">{lesson.explore.task}</p>
            {lesson.explore.hint && <p className="text-sm text-white/50">Hint: {lesson.explore.hint}</p>}
            {explored ? (
              <p className="flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/[0.06] px-3 py-2 text-sm text-emerald-200">
                <Check className="size-4" /> Task complete. Nice flying!
              </p>
            ) : scene ? (
              <div className="space-y-2">
                <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/60">Use the explorer behind this panel. This box turns green when you&apos;ve done it.</p>
                {lesson.explore.scene.length > 0 && (
                  <Button variant="ghost" size="sm" className="text-white/60" onClick={() => playCommands(lesson.explore.scene)}>
                    <Orbit /> Show me
                  </Button>
                )}
              </div>
            ) : (
              <Button asChild>
                <Link href={sceneHref(exploreIndex)}>
                  <Orbit /> Open the 3D explorer
                </Link>
              </Button>
            )}
          </div>
        )}

        {current.kind === "quiz" && (
          <div>
            <h3 className={cn("mb-4 font-medium text-white", compact ? "text-lg" : "text-2xl")}>Check what you learned</h3>
            {completed && !result && <p className="mb-4 text-sm text-emerald-300">You&apos;ve passed this one already. Take it again for practice, or skip ahead.</p>}
            <Quiz slug={lesson.slug} questions={lesson.quiz} passScore={lesson.pass_score} onGraded={setResult} />
          </div>
        )}

        {current.kind === "recap" && (
          <div className="space-y-5">
            <h3 className={cn("flex items-center gap-2 font-medium text-white", compact ? "text-lg" : "text-2xl")}>
              <Trophy className="size-5 text-primary" /> {passed ? "Lesson complete" : "Recap"}
            </h3>
            <ul className="space-y-2">
              {lesson.recap.map((r) => (
                <li key={r} className="flex gap-2 text-white/80">
                  <Sparkles className="mt-1 size-4 shrink-0 text-primary" /> {r}
                </li>
              ))}
            </ul>

            {result?.xp_gained ? <p className="font-mono text-lg text-primary">+{result.xp_gained} XP</p> : null}
            {badges.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {badges.map((b) => (
                  <div key={b.name} className="flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-sm text-white">
                    <BadgeIcon icon={b.icon} className="size-4 text-primary" /> {b.name}
                  </div>
                ))}
              </div>
            )}

            {lesson.guest && (
              <div className="rounded-xl border border-primary/30 bg-primary/[0.06] p-4">
                <p className="text-white">Save this lesson and keep going</p>
                <p className="mt-1 text-sm text-white/60">Sign up free and this lesson counts: you start with XP and the First Light badge, and the other 15 Stargazer lessons unlock.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href="/sign-up?next=/dashboard">
                      <Sparkles /> Sign up free
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/sign-in?next=/dashboard">Sign in</Link>
                  </Button>
                </div>
              </div>
            )}

            {!lesson.guest && lesson.ask_nova.length > 0 && (
              <div>
                <p className="mb-2 text-sm text-white/55">Curious? Ask Nova:</p>
                <div className="flex flex-wrap gap-2">
                  {lesson.ask_nova.map((q) => (
                    <Link key={q} href={`/learn?ask=${encodeURIComponent(q)}`} className="rounded-full border border-white/10 px-3 py-1 text-sm text-white/75 hover:border-primary/50 hover:text-white">
                      {q}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-xs uppercase tracking-[0.2em] text-white/40">Sources</p>
              <ul className="space-y-1 text-sm">
                {lesson.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-white/60 hover:text-white">
                      {s.title} <ExternalLink className="size-3" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* navigation */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-4">
        <Button variant="ghost" onClick={() => go(step - 1)} disabled={step === 0}>
          <ArrowLeft /> Back
        </Button>
        {current.kind === "recap" ? (
          lesson.next && !lesson.guest ? (
            <Button asChild>
              <Link href={scene ? `/explore?lesson=${lesson.next.slug}` : `/courses/${lesson.next.slug}`}>
                Next: {lesson.next.title} <ArrowRight />
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href={lesson.guest ? "/courses" : "/dashboard"}>{lesson.guest ? "See all courses" : "Back to dashboard"}</Link>
            </Button>
          )
        ) : (
          <Button onClick={() => go(step + 1)} disabled={!canContinue} title={!canContinue ? "Pass the check to continue" : undefined}>
            {current.kind === "explore" && !explored ? "Skip for now" : step + 1 === quizIndex ? "Take the check" : "Continue"} <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  );
}
