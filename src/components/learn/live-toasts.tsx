"use client";

import { useEffect, useRef, useState } from "react";
import { Flame, Sparkles } from "lucide-react";
import { onLearnEvent } from "@/lib/learn/client";
import type { LearnEvent } from "@/lib/learn/types";
import { BadgeIcon } from "./badge-icon";

type Toast = { id: number; kind: "xp" | "badge" | "level" | "streak"; title: string; detail?: string; icon?: string; amount?: number };

/**
 * Pops up XP, badges, streaks and level-ups the moment the server confirms them (via the live stream),
 * on every open tab. XP that arrives together is added up into one "+N XP".
 */
export function LiveToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const xpToast = useRef<{ id: number; until: number } | null>(null);

  useEffect(() => {
    const push = (t: Omit<Toast, "id">, ms = 4200) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), ms);
      return id;
    };
    return onLearnEvent((e: LearnEvent) => {
      if (e.type === "xp.gained") {
        const open = xpToast.current;
        if (open && open.until > Date.now()) {
          setToasts((ts) => ts.map((t) => (t.id === open.id ? { ...t, amount: (t.amount ?? 0) + e.amount, detail: `${e.xp_total} XP total` } : t)));
          return;
        }
        const id = push({ kind: "xp", title: "XP", amount: e.amount, detail: `${e.xp_total} XP total` }, 2600);
        xpToast.current = { id, until: Date.now() + 1800 };
      } else if (e.type === "badge.earned") {
        push({ kind: "badge", title: e.kind === "level" ? `New title: ${e.name}` : `Badge earned: ${e.name}`, detail: e.description, icon: e.icon }, 6000);
      } else if (e.type === "level.up") {
        push({ kind: "level", title: `Level complete: ${e.title}`, detail: "You've earned a new title." }, 7000);
      } else if (e.type === "streak.updated" && e.current > 1) {
        push({ kind: "streak", title: `${e.current}-day streak`, detail: e.current === e.longest ? "Your best yet!" : undefined });
      }
    });
  }, []);

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[min(92vw,360px)] -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-6 sm:translate-x-0" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="animate-in fade-in slide-in-from-bottom-3 pointer-events-auto flex items-center gap-3 rounded-xl border border-white/10 bg-black/80 px-4 py-3 shadow-2xl backdrop-blur-xl"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
            {t.kind === "xp" ? <Sparkles className="size-4" /> : t.kind === "streak" ? <Flame className="size-4 text-orange-300" /> : <BadgeIcon icon={t.icon ?? "star"} className="size-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white">{t.kind === "xp" ? `+${t.amount} XP` : t.title}</p>
            {t.detail && <p className="truncate text-xs text-white/55">{t.detail}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
