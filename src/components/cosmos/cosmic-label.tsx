"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { band, cosmosStore } from "@/lib/cosmos";
import { useSky } from "@/lib/sky";
import { cn } from "@/lib/utils";
import { cview } from "./view";

export type LabelKind = "star" | "planet" | "galaxy" | "black-hole" | "region" | "here" | "probe" | "guide";

/**
 * A label pinned to a point given in light years from the Sun. It fades in and out with the zoom
 * (`range` = [in-start, in-end, out-start, out-end] in log10 light years) and hides with the L key.
 */
export function CosmicLabel({
  at,
  range,
  name,
  sub,
  kind = "star",
  onClick,
  children,
}: {
  at: THREE.Vector3 | (() => THREE.Vector3);
  range: [number, number, number, number];
  name: string;
  sub?: string;
  kind?: LabelKind;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  const el = useRef<HTMLDivElement>(null);
  const labels = useSky((s) => s.labels);
  const shown = labels || kind === "here";

  useFrame(() => {
    const p = typeof at === "function" ? at() : at;
    const o = shown ? band(cview.logD, ...range) : 0;
    if (g.current) {
      const k = 1 / cview.D;
      g.current.position.set((p.x - cview.target.x) * k, (p.y - cview.target.y) * k, (p.z - cview.target.z) * k);
    }
    if (el.current) {
      el.current.style.opacity = String(o);
      // hidden (so it can't take clicks) unless the zoom-out view is the one in front
      const mode = cosmosStore.get().mode;
      el.current.style.visibility = o < 0.03 || (mode !== "cosmos" && mode !== "entering") ? "hidden" : "visible";
    }
  });

  const Tag = onClick ? "button" : "div";
  return (
    <group ref={g}>
      <Html zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
        <div ref={el} style={{ opacity: 0, visibility: "hidden" }} className="transition-[opacity] duration-150">
          <Tag
            {...(onClick ? { type: "button" as const, onClick, "aria-label": `${name}: details` } : {})}
            className={cn("group absolute left-0 top-0 block size-0 select-none outline-none", onClick ? "pointer-events-auto cursor-pointer" : "pointer-events-none")}
          >
            <span
              className={cn(
                "absolute left-0 top-0 block -translate-x-1/2 -translate-y-1/2 rounded-full border",
                kind === "star" && "size-3.5 border-transparent group-hover:border-white/50",
                kind === "planet" && "size-2.5 border-white/30",
                kind === "probe" && "size-2 rotate-45 rounded-none border-emerald-300/70",
                kind === "galaxy" && "size-7 border-sky-300/45 group-hover:border-sky-200",
                kind === "black-hole" && "size-5 border-amber-300/70 shadow-[0_0_12px_rgba(251,191,36,0.45)]",
                kind === "here" && "size-4 border-primary shadow-[0_0_10px_var(--color-primary)]",
                (kind === "region" || kind === "guide") && "size-0 border-0"
              )}
            />
            <span
              className={cn(
                "absolute top-0 -translate-y-1/2 whitespace-nowrap leading-tight",
                kind === "region" || kind === "guide" ? "left-0 -translate-x-1/2 text-center" : "left-3.5",
                kind === "star" && "text-[10px] text-white/45 group-hover:text-white/90",
                kind === "planet" && "text-[10px] text-white/55",
                kind === "probe" && "text-[10px] text-emerald-200/80",
                kind === "galaxy" && "left-5 text-[11px] tracking-wide text-white/70 group-hover:text-white",
                kind === "black-hole" && "text-[11px] text-amber-100/85",
                kind === "here" && "left-4 text-[11px] font-medium text-primary",
                kind === "region" && "text-[11px] uppercase tracking-[0.25em] text-white/35",
                kind === "guide" && "text-[10px] text-sky-200/45"
              )}
            >
              {name}
              {sub && <span className="block text-[9.5px] font-normal normal-case tracking-normal text-white/40">{sub}</span>}
            </span>
          </Tag>
          {children}
        </div>
      </Html>
    </group>
  );
}
