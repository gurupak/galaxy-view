"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowUp, Atom, Orbit, RotateCcw, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { askNova, novaUsage } from "@/lib/nova/client";
import { applySceneCommand, describeCommand } from "@/lib/nova/scene";
import { LEVELS, type NovaLevel, type NovaMessage } from "@/lib/nova/types";

const STARTERS: Record<"scene" | "page", string[]> = {
  scene: ["Show me Saturn's rings", "Why is Venus so hot?", "Which moon might have life?", "How long is a year on Neptune?"],
  page: ["How big is the Sun?", "What is a light-year?", "Why does Mars look red?", "How far away is the Andromeda galaxy?"],
};
const MAX_CHARS = 1000;

// Per-browser preferences until learner profiles land in the database.
const prefListeners = new Set<() => void>();
function usePref(key: string, fallback: string): [string, (v: string) => void] {
  const value = useSyncExternalStore(
    (l) => {
      prefListeners.add(l);
      return () => void prefListeners.delete(l);
    },
    () => {
      try {
        return localStorage.getItem(key) ?? fallback;
      } catch {
        return fallback;
      }
    },
    () => fallback,
  );
  const set = (v: string) => {
    try {
      localStorage.setItem(key, v);
    } catch {}
    prefListeners.forEach((l) => l());
  };
  return [value, set];
}

export function NovaChat({ sceneControl = false, className, initialQuestion = "" }: { sceneControl?: boolean; className?: string; initialQuestion?: string }) {
  const [messages, setMessages] = useState<NovaMessage[]>([]);
  const [input, setInput] = useState(initialQuestion.slice(0, MAX_CHARS)); // prefilled from a lesson's "Ask Nova", not sent
  const [busy, setBusy] = useState(false);
  const [levelPref, setLevel] = usePref("nova.level", "stargazer");
  const level = (LEVELS.some((l) => l.id === levelPref) ? levelPref : "stargazer") as NovaLevel;
  const [cameraPref, setCameraPref] = usePref("nova.camera", "on");
  const moveCamera = cameraPref === "on";
  const [deep, setDeep] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const conversation = useRef<string | undefined>(undefined);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    novaUsage().then(setLeft);
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const advanced = level === "navigator" || level === "astrophysicist";

  function patchLast(fn: (m: NovaMessage) => NovaMessage) {
    setMessages((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    setMessages((ms) => [...ms, { role: "user", content: message }, { role: "assistant", content: "", commands: [] }]);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      await askNova(
        { message, conversation_id: conversation.current, level, deep: advanced && deep },
        {
          onMeta: (id) => (conversation.current = id),
          onDelta: (t) => patchLast((m) => ({ ...m, content: m.content + t })),
          onReplace: (t) => patchLast((m) => ({ ...m, content: t })),
          onRetract: () => patchLast((m) => ({ ...m, content: "", commands: [] })),
          onCommand: (c) => {
            patchLast((m) => ({ ...m, commands: [...(m.commands ?? []), c] }));
            if (sceneControl && moveCamera) applySceneCommand(c);
          },
          onDone: setLeft,
          onError: (e) => patchLast((m) => ({ ...m, content: e, error: true })),
        },
        ctrl.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") patchLast((m) => ({ ...m, content: "Nova lost the connection. Please try again.", error: true }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  function newChat() {
    abort.current?.abort();
    conversation.current = undefined;
    setMessages([]);
  }

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 pb-3">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            title={l.hint}
            onClick={() => setLevel(l.id)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs transition-colors",
              level === l.id ? "border-primary/60 bg-primary/15 text-white" : "border-white/10 text-white/55 hover:text-white",
            )}
          >
            {l.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          {sceneControl && (
            <Button
              size="icon"
              variant="ghost"
              className={cn("size-7 rounded-full", moveCamera ? "text-primary" : "text-white/40")}
              title={moveCamera ? "Nova can move the camera (click to turn off)" : "Nova won't move the camera (click to turn on)"}
              aria-pressed={moveCamera}
              onClick={() => setCameraPref(moveCamera ? "off" : "on")}
            >
              <Orbit />
            </Button>
          )}
          <Button size="icon" variant="ghost" className="size-7 rounded-full text-white/55" title="New conversation" onClick={newChat}>
            <RotateCcw />
          </Button>
        </div>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4 pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-3 pt-2">
            <p className="flex items-center gap-2 text-sm text-white/70">
              <Sparkles className="size-4 text-primary" /> Hi, I&apos;m Nova. Ask me anything about space.
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTERS[sceneControl ? "scene" : "page"].map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-left text-xs text-white/75 hover:border-primary/40 hover:text-white">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary/20 px-3.5 py-2 text-sm text-white">
              {m.content}
            </div>
          ) : (
            <div key={i} className="max-w-[95%] space-y-2">
              {!!m.commands?.length && (
                <div className="flex flex-wrap gap-1.5">
                  {m.commands.map((c, j) => (
                    <span key={j} className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary">
                      <span className="size-1.5 animate-pulse rounded-full bg-primary" /> {describeCommand(c)}
                    </span>
                  ))}
                </div>
              )}
              <div className={cn("text-sm leading-relaxed", m.error ? "text-amber-200/90" : "text-white/85")}>
                {m.content ? <Markdown text={m.content} /> : busy && i === messages.length - 1 ? <Thinking /> : null}
              </div>
            </div>
          ),
        )}
      </div>

      <form
        className="border-t border-white/10 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5 focus-within:border-primary/40">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder="Ask Nova about planets, stars, galaxies…"
            aria-label="Ask Nova"
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-white/35"
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" className="size-9 rounded-full" onClick={() => abort.current?.abort()} aria-label="Stop">
              <Square />
            </Button>
          ) : (
            <Button type="submit" size="icon" className="size-9 rounded-full" disabled={!input.trim() || left === 0} aria-label="Send">
              <ArrowUp />
            </Button>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-white/40">
          {advanced ? (
            <label className="flex cursor-pointer items-center gap-1.5 hover:text-white/70">
              <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} className="accent-[var(--primary)]" />
              <Atom className="size-3.5" /> Explain the physics (slower)
            </label>
          ) : (
            <span>Answers use NASA reference data. Nova can still make mistakes.</span>
          )}
          {left !== null && <span className="shrink-0 tabular-nums">{left} questions left today</span>}
        </div>
      </form>
    </div>
  );
}

function Thinking() {
  return (
    <span className="inline-flex items-center gap-1 text-white/45">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 animate-pulse rounded-full bg-primary/70" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  );
}

/** Just enough Markdown for Nova's answers: paragraphs, bullet and numbered lists, **bold**, *italic* and links. */
function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className="space-y-2.5">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          const ordered = /^\s*\d/.test(lines[0]);
          const List = ordered ? "ol" : "ul";
          return (
            <List key={i} className={cn("space-y-1 pl-5", ordered ? "list-decimal" : "list-disc", "marker:text-primary/70")}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</li>
              ))}
            </List>
          );
        }
        if (/^#{1,4}\s/.test(block)) return <p key={i} className="font-medium text-white">{inline(block.replace(/^#+\s*/, ""))}</p>;
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1]) out.push(<strong key={m.index} className="font-semibold text-white">{m[1]}</strong>);
    else if (m[2]) out.push(<em key={m.index}>{m[2]}</em>);
    else out.push(<a key={m.index} href={m[4]} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
