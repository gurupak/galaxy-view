import type { SceneCommand } from "@/lib/nova/types";

export type LessonCommand = SceneCommand;

export interface Progress {
  lesson: string;
  status: "started" | "completed";
  step: number;
  percent: number;
  best_score: number;
}

export interface BadgeInfo {
  slug: string;
  name: string;
  description: string;
  icon: string;
  kind: "module" | "level" | "special";
  coming_soon?: boolean;
  earned_at?: string | null;
}

export interface CatalogLesson {
  slug: string;
  title: string;
  summary: string;
  minutes: number;
  available: boolean;
  locked: boolean;
  progress: Progress | null;
}

export interface CatalogModule {
  slug: string;
  title: string;
  scenes: string;
  badge: BadgeInfo;
  lessons: CatalogLesson[];
}

export interface CatalogLevel {
  slug: string;
  title: string;
  tagline: string;
  audience: string;
  scale: string;
  modules: CatalogModule[];
}

export interface Catalog {
  levels: CatalogLevel[];
  preview_lesson: string;
  guest: boolean;
  lessons_total: number;
  lessons_written: number;
}

export type Question =
  | { id: string; kind: "choice"; prompt: string; options: string[] }
  | { id: string; kind: "truefalse"; prompt: string }
  | { id: string; kind: "order"; prompt: string; options: string[] }
  | { id: string; kind: "estimate"; prompt: string; min: number; max: number; step: number; unit: string };

export type Answer = number | boolean | string[];

export interface Lesson {
  slug: string;
  title: string;
  summary: string;
  minutes: number;
  level: { slug: string; title: string };
  module: { slug: string; title: string; badge: BadgeInfo; lessons: { slug: string; title: string; available: boolean }[] };
  hook: { caption: string; scene: LessonCommand[] };
  cards: { title: string; body: string; scene: LessonCommand[] }[];
  explore: { task: string; hint: string; goal: { type: "focus"; target: string } | null; scene: LessonCommand[] };
  quiz: Question[];
  pass_score: number;
  recap: string[];
  sources: { title: string; url: string }[];
  ask_nova: string[];
  progress: Progress | null;
  next: { slug: string; title: string } | null;
  guest: boolean;
}

export interface QuizResult {
  correct: number;
  total: number;
  score: number;
  passed: boolean;
  pass_score: number;
  perfect_first_try: boolean;
  xp_gained: number;
  results: { id: string; correct: boolean; answer: number | boolean | string[]; explanation: string }[];
  progress: Progress;
}

export interface Dashboard {
  profile: {
    title: string;
    rank: string;
    home_body: string;
    xp_total: number;
    streak_current: number;
    streak_longest: number;
    timezone: string;
    settings: { units?: "metric" | "imperial"; reduced_motion?: boolean; nova_camera?: boolean };
    level: string;
  };
  levels: {
    slug: string;
    title: string;
    tagline: string;
    lessons: number;
    written: number;
    completed: number;
    modules: { slug: string; title: string; badge: string; lessons: number; completed: number }[];
  }[];
  next_lesson: { slug: string; title: string; summary: string; minutes: number; module: string; level: string } | null;
  in_progress: (Progress & { title: string })[];
  lessons_completed: number;
  lessons_total: number;
  badges: BadgeInfo[];
  discoveries: string[];
  activity: { source: string; source_id: string; amount: number; at: string }[];
  xp_values: Record<string, number>;
}

/** Events on /api/learn/me/stream. */
export type LearnEvent =
  | { type: "ready" }
  | { type: "xp.gained"; amount: number; source: string; source_id: string; xp_total: number }
  | { type: "badge.earned"; slug: string; name: string; icon: string; kind: string; description: string }
  | { type: "level.up"; level: string; title: string }
  | { type: "streak.updated"; current: number; longest: number }
  | { type: "progress.updated"; lesson: string; status: string; percent: number }
  | { type: "quiz.graded"; lesson: string; correct: number; total: number; passed: boolean }
  | { type: "discovery"; body: string; kind: string }
  | { type: "profile.updated"; title: string; rank: string; home_body: string };
