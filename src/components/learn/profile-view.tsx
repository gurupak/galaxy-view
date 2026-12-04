"use client";

import { useState } from "react";
import { Check, Flame, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { updateProfile } from "@/lib/learn/client";
import type { Dashboard } from "@/lib/learn/types";
import { BadgeMedal } from "./badge-icon";
import { LiveDot } from "./dashboard-view";
import { useDashboard } from "./use-dashboard";

const HOMES = [
  ["earth", "Earth"], ["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"],
  ["uranus", "Uranus"], ["neptune", "Neptune"], ["pluto", "Pluto"], ["moon", "The Moon"], ["europa", "Europa"], ["titan", "Titan"], ["enceladus", "Enceladus"],
] as const;

const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-3 text-sm">
      <span className="text-white/70">{label}</span>
      {children}
    </label>
  );
}

const select = "rounded-md border border-white/15 bg-black/40 px-2 py-1.5 text-sm text-white outline-none focus:border-primary";

export function ProfileView({ initial, name, email }: { initial: Dashboard; name: string; email: string }) {
  const { data, setData, live } = useDashboard(initial);
  const p = data.profile;
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const earned = data.badges.filter((b) => b.earned_at);
  const planetsSeen = data.discoveries.filter((d) => PLANETS.includes(d)).length;

  async function save(key: string, patch: Parameters<typeof updateProfile>[0]) {
    setSaving(key);
    setError(null);
    try {
      const r = await updateProfile(patch);
      setData((d) => ({ ...d, profile: { ...d.profile, title: r.title, rank: r.rank, home_body: r.home_body, settings: r.settings } }));
      if (patch.settings && "nova_camera" in patch.settings) {
        try {
          localStorage.setItem("nova.camera", patch.settings.nova_camera ? "on" : "off");
        } catch {}
      }
      setSaved(key);
      setTimeout(() => setSaved((s) => (s === key ? null : s)), 1500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that.");
    } finally {
      setSaving(null);
    }
  }

  const status = (key: string) => (saving === key ? <Loader2 className="size-3.5 animate-spin text-white/50" /> : saved === key ? <Check className="size-3.5 text-emerald-300" /> : null);

  return (
    <div className="pt-8">
      <div className="flex flex-wrap items-center gap-5">
        <span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-primary/40 to-primary/5 text-2xl font-light text-white ring-1 ring-primary/40">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">{p.rank}</p>
          <h1 className="mt-1 truncate text-3xl font-light tracking-tight text-white">{name}</h1>
          <p className="truncate text-sm text-white/50">{email}</p>
        </div>
        <LiveDot live={live} />
      </div>

      <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/65">
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-4 text-primary" /> <span className="font-mono text-white">{p.xp_total.toLocaleString()}</span> XP
        </span>
        <span className="flex items-center gap-1.5">
          <Flame className="size-4 text-orange-300" /> <span className="font-mono text-white">{p.streak_current}</span>-day streak (best {p.streak_longest})
        </span>
        <span>
          <span className="font-mono text-white">{data.lessons_completed}</span> lessons
        </span>
        <span>
          <span className="font-mono text-white">{planetsSeen}</span>/8 planets and <span className="font-mono text-white">{data.discoveries.length - planetsSeen}</span> other worlds visited
        </span>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1.3fr]">
        <section className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2">
          <h2 className="pt-2 text-sm uppercase tracking-[0.25em] text-white/50">Settings</h2>
          <div className="divide-y divide-white/10">
            <Field label="Title shown on your profile">
              <span className="flex items-center gap-2">
                {status("title")}
                <select className={select} value={p.title} onChange={(e) => save("title", { title: e.target.value })}>
                  <option value="">Automatic (your highest level title)</option>
                  {earned.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
            <Field label="Home world">
              <span className="flex items-center gap-2">
                {status("home")}
                <select className={select} value={p.home_body} onChange={(e) => save("home", { home_body: e.target.value })}>
                  {HOMES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
            <Field label="Units">
              <span className="flex items-center gap-2">
                {status("units")}
                <select className={select} value={p.settings.units ?? "metric"} onChange={(e) => save("units", { settings: { units: e.target.value } })}>
                  <option value="metric">Metric (km, °C)</option>
                  <option value="imperial">Imperial (miles, °F)</option>
                </select>
              </span>
            </Field>
            <Field label="Let Nova move the camera">
              <span className="flex items-center gap-2">
                {status("camera")}
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={p.settings.nova_camera ?? true}
                  onChange={(e) => save("camera", { settings: { nova_camera: e.target.checked } })}
                />
              </span>
            </Field>
            <Field label="Time zone (for streaks)">
              <span className="flex items-center gap-2">
                {status("tz")}
                <button
                  type="button"
                  className="rounded-md border border-white/15 px-2 py-1.5 text-xs text-white/75 hover:border-white/30"
                  onClick={() => save("tz", { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
                  title="Use this device's time zone"
                >
                  {p.timezone}
                </button>
              </span>
            </Field>
          </div>
          {error && <p className="pb-2 text-sm text-rose-300">{error}</p>}
        </section>

        <section>
          <h2 className="text-sm uppercase tracking-[0.25em] text-white/50">
            Badges <span className="text-white/35">· {earned.length} earned</span>
          </h2>
          {(["module", "level", "special"] as const).map((kind) => (
            <div key={kind} className="mt-5">
              <p className="mb-3 text-xs text-white/40">{kind === "module" ? "Module badges" : kind === "level" ? "Level titles" : "Special badges"}</p>
              <div className={cn("grid gap-4", "grid-cols-4 sm:grid-cols-6")}>
                {data.badges
                  .filter((b) => b.kind === kind)
                  .map((b) => (
                    <BadgeMedal key={b.slug} badge={b} size="sm" />
                  ))}
              </div>
            </div>
          ))}
          <p className="mt-4 text-xs text-white/35">Hover a badge to see how to earn it. Locked ones are coming soon.</p>
        </section>
      </div>
    </div>
  );
}
