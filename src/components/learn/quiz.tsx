"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { submitQuiz } from "@/lib/learn/client";
import type { Answer, Question, QuizResult } from "@/lib/learn/types";

function initial(q: Question): Answer | undefined {
  if (q.kind === "order") return q.options;
  if (q.kind === "estimate") return Math.round((q.min + q.max) / 2 / q.step) * q.step;
  return undefined;
}

export function Quiz({ slug, questions, passScore, onGraded }: { slug: string; questions: Question[]; passScore: number; onGraded: (r: QuizResult) => void }) {
  const [answers, setAnswers] = useState<Record<string, Answer | undefined>>(() => Object.fromEntries(questions.map((q) => [q.id, initial(q)])));
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (id: string, a: Answer) => {
    setAnswers((s) => ({ ...s, [id]: a }));
  };
  const ready = questions.every((q) => answers[q.id] !== undefined);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await submitQuiz(slug, answers as Record<string, Answer>);
      setResult(r);
      onGraded(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't grade that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setResult(null);
    setAnswers(Object.fromEntries(questions.map((q) => [q.id, initial(q)])));
  }

  const byId = new Map(result?.results.map((r) => [r.id, r]));

  return (
    <div className="space-y-4">
      {questions.map((q, i) => {
        const r = byId.get(q.id);
        const a = answers[q.id];
        return (
          <fieldset key={q.id} disabled={!!result} className={cn("rounded-xl border p-4 transition-colors", r ? (r.correct ? "border-emerald-400/40 bg-emerald-400/[0.04]" : "border-rose-400/40 bg-rose-400/[0.04]") : "border-white/10 bg-white/[0.02]")}>
            <legend className="sr-only">Question {i + 1}</legend>
            <p className="mb-3 flex gap-2 text-sm text-white">
              <span className="font-mono text-white/40">{i + 1}.</span> {q.prompt}
            </p>

            {q.kind === "choice" && (
              <div className="grid gap-2 sm:grid-cols-2">
                {q.options.map((o, k) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => set(q.id, k)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                      a === k ? "border-primary bg-primary/15 text-white" : "border-white/10 text-white/75 hover:border-white/25",
                      r && r.answer === k && "border-emerald-400/70 text-emerald-100",
                    )}
                  >
                    {o}
                  </button>
                ))}
              </div>
            )}

            {q.kind === "truefalse" && (
              <div className="flex gap-2">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => set(q.id, v)}
                    className={cn(
                      "flex-1 rounded-lg border px-3 py-2 text-sm transition-colors",
                      a === v ? "border-primary bg-primary/15 text-white" : "border-white/10 text-white/75 hover:border-white/25",
                      r && r.answer === v && "border-emerald-400/70 text-emerald-100",
                    )}
                  >
                    {v ? "True" : "False"}
                  </button>
                ))}
              </div>
            )}

            {q.kind === "order" && (
              <ol className="space-y-1.5">
                {(a as string[]).map((item, k, arr) => (
                  <li key={item} className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-sm text-white/85">
                    <span className="w-4 font-mono text-xs text-white/40">{k + 1}</span>
                    <span className="flex-1">{item}</span>
                    <button type="button" aria-label={`Move ${item} up`} disabled={k === 0 || !!result} onClick={() => { const n = [...arr]; [n[k - 1], n[k]] = [n[k], n[k - 1]]; set(q.id, n); }} className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-20">
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button type="button" aria-label={`Move ${item} down`} disabled={k === arr.length - 1 || !!result} onClick={() => { const n = [...arr]; [n[k + 1], n[k]] = [n[k], n[k + 1]]; set(q.id, n); }} className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-20">
                      <ArrowDown className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {q.kind === "estimate" && (
              <div>
                <input
                  type="range"
                  min={q.min}
                  max={q.max}
                  step={q.step}
                  value={a as number}
                  onChange={(e) => set(q.id, Number(e.target.value))}
                  className="w-full accent-primary"
                  aria-label={q.prompt}
                />
                <p className="mt-1 text-center font-mono text-sm text-white">
                  {Number(a).toLocaleString()} <span className="text-white/50">{q.unit}</span>
                </p>
              </div>
            )}

            {r && (
              <div className="mt-3 flex gap-2 text-sm">
                {r.correct ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-300" /> : <X className="mt-0.5 size-4 shrink-0 text-rose-300" />}
                <p className="text-white/70">
                  {!r.correct && q.kind === "estimate" && <span className="text-white">Answer: {Number(r.answer).toLocaleString()} {q.unit}. </span>}
                  {!r.correct && q.kind === "order" && <span className="text-white">Order: {(r.answer as string[]).join(" → ")}. </span>}
                  {r.explanation}
                </p>
              </div>
            )}
          </fieldset>
        );
      })}

      {error && <p className="text-sm text-rose-300">{error}</p>}

      {!result ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-white/45">Pass with {Math.round(passScore * 100)}% or more. Graded on the server.</p>
          <Button onClick={submit} disabled={!ready || busy}>
            {busy && <Loader2 className="animate-spin" />} Check answers
          </Button>
        </div>
      ) : (
        <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4", result.passed ? "border-emerald-400/40" : "border-amber-400/40")}>
          <div>
            <p className="text-white">
              {result.correct} of {result.total} correct{result.passed ? ", passed!" : "."}
            </p>
            <p className="text-sm text-white/55">{result.passed ? (result.xp_gained ? `+${result.xp_gained} XP` : "Lesson complete.") : `You need ${Math.ceil(result.pass_score * result.total)} to pass. Read the explanations and try again.`}</p>
          </div>
          {!result.passed && (
            <Button variant="outline" onClick={retry}>
              <RotateCcw /> Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
