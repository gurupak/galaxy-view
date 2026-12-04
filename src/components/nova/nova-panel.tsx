"use client";

import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NovaChat } from "./nova-chat";

/** Nova beside the 3D scene: the scene stays interactive and Nova's scene commands play on it. */
export function NovaPanel({ onClose }: { onClose: () => void }) {
  return (
    <aside
      className="animate-in fade-in slide-in-from-right-4 pointer-events-auto fixed inset-x-2 bottom-2 top-auto z-30 flex h-[70dvh] flex-col rounded-2xl border border-white/10 bg-black/70 p-4 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:right-6 sm:top-20 sm:bottom-20 sm:h-auto sm:w-[400px]"
      aria-label="Nova, the AI teacher"
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-primary/20 text-primary">
          <Sparkles className="size-4" />
        </span>
        <div className="flex-1">
          <p className="text-sm font-medium text-white">Nova</p>
          <p className="text-[11px] text-white/45">Your astronomy teacher</p>
        </div>
        <Button size="icon" variant="ghost" className="size-8 rounded-full" onClick={onClose} aria-label="Close Nova">
          <X />
        </Button>
      </div>
      <NovaChat sceneControl className="min-h-0 flex-1" />
    </aside>
  );
}
