import {
  Atom, Award, CircleDot, Eye, Flame, Globe, Lock, MessageCircle, Moon, Orbit, Rocket, Share2, Sparkles, Star, Sun, Target, Telescope, Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { BadgeInfo } from "@/lib/learn/types";

const ICONS: Record<string, LucideIcon> = {
  atom: Atom, "circle-dot": CircleDot, eye: Eye, flame: Flame, globe: Globe, "message-circle": MessageCircle, moon: Moon,
  orbit: Orbit, rocket: Rocket, share: Share2, sparkles: Sparkles, star: Star, sun: Sun, target: Target, telescope: Telescope, zap: Zap,
};

export function BadgeIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? Award;
  return <Icon className={className} />;
}

/** A round badge medallion. Unearned badges are dimmed; coming-soon ones show a lock. */
export function BadgeMedal({ badge, size = "md" }: { badge: BadgeInfo; size?: "sm" | "md" }) {
  const earned = !!badge.earned_at;
  const tone = badge.kind === "level" ? "from-amber-300/30 to-amber-600/10 text-amber-200 ring-amber-300/40" : badge.kind === "module" ? "from-primary/30 to-primary/5 text-primary ring-primary/40" : "from-sky-300/25 to-sky-600/5 text-sky-200 ring-sky-300/30";
  return (
    <div className="flex flex-col items-center gap-1.5 text-center" title={`${badge.name}: ${badge.description}`}>
      <span
        className={cn(
          "relative grid place-items-center rounded-full bg-gradient-to-b ring-1",
          size === "sm" ? "size-10" : "size-14",
          earned ? tone : "from-white/5 to-transparent text-white/25 ring-white/10",
        )}
      >
        <BadgeIcon icon={badge.icon} className={size === "sm" ? "size-4" : "size-6"} />
        {!earned && badge.coming_soon && <Lock className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full bg-black p-0.5 text-white/50" />}
      </span>
      <span className={cn("text-[11px] leading-tight", earned ? "text-white/85" : "text-white/40")}>{badge.name}</span>
    </div>
  );
}
