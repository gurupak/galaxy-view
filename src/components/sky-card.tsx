"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { formatLy, lightLeft, skyStore, useSky, type SkyObject } from "@/lib/sky";
import { useView } from "@/lib/store";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<SkyObject["kind"], string> = {
  "black-hole": "Black hole",
  galaxy: "Galaxy",
  "dwarf-galaxy": "Dwarf galaxy",
  star: "Star",
};

/** Detail card for a clicked sky label, plus the L (labels) and Esc keys for the sky layer. */
export function SkyCard() {
  const selected = useSky((s) => s.selected);
  const labels = useSky((s) => s.labels);
  const uiHidden = useView((s) => s.uiHidden);
  const helpOpen = useView((s) => s.helpOpen);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || helpOpen) return;
      const k = e.key.toLowerCase();
      if (k === "l") skyStore.set({ labels: !skyStore.get().labels, selected: null });
      else if (k === "escape" && skyStore.get().selected) skyStore.set({ selected: null });
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [helpOpen]);

  return (
    <div className={cn("pointer-events-none fixed inset-0 z-10 transition-opacity duration-500", uiHidden && "opacity-0")}>
      {!labels && (
        <p className="absolute right-4 top-16 text-[11px] text-white/35 sm:right-8 sm:top-[4.5rem]">
          Sky labels hidden · <Kbd>L</Kbd>
        </p>
      )}
      {selected && labels && <Card key={selected.id} obj={selected} />}
    </div>
  );
}

function Card({ obj }: { obj: SkyObject }) {
  const star = obj.kind === "star";
  const rows: [string, string][] = [
    ["Distance", `${obj.approx ? "≈ " : ""}${formatLy(obj.ly)}`],
    ["Light travel time", obj.ly >= 1e6 ? `${(obj.ly / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} million years` : `${obj.ly.toLocaleString("en-US", { maximumFractionDigits: 1 })} years`],
    ["The light you see left it", lightLeft(obj.ly)],
    ...(obj.extra ?? []),
    ["Visible by eye", obj.kind === "black-hole" ? "No, hidden behind dust" : obj.nakedEye ? "Yes, from a dark site" : "No, needs a telescope"],
  ];
  return (
    <div className="animate-in fade-in slide-in-from-right-2 pointer-events-auto absolute right-4 top-20 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-white/10 bg-black/45 p-4 backdrop-blur-md sm:right-8 sm:top-24">
      <button
        type="button"
        onClick={() => skyStore.set({ selected: null })}
        className="absolute right-2 top-2 rounded-full p-1 text-white/40 hover:bg-white/10 hover:text-white"
        aria-label="Close"
      >
        <X className="size-4" />
      </button>
      <p
        className={cn(
          "text-[10px] uppercase tracking-[0.3em]",
          obj.kind === "black-hole" ? "text-amber-300/85" : star ? "text-primary/80" : "text-sky-300/85"
        )}
      >
        {KIND_LABEL[obj.kind]}
      </p>
      <p className="mt-1 pr-6 text-lg font-medium text-white">{obj.name}</p>
      <p className="text-xs text-white/45">{obj.tag}</p>
      {obj.fact && <p className="mt-2 text-sm leading-relaxed text-white/70">{obj.fact}</p>}
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-white/10 pt-3 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-white/45">{k}</dt>
            <dd className="text-white/85">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] leading-relaxed text-white/40">
        Shown in its true direction in the sky; distances this large can&apos;t be drawn to scale. <Kbd>L</Kbd> hides labels.
      </p>
    </div>
  );
}
