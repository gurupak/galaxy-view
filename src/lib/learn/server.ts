import "server-only";
import { cookies } from "next/headers";
import { getApiToken } from "@/lib/auth/session";
import { ANON_COOKIE } from "@/lib/auth/constants";
import type { Catalog, Dashboard, Lesson } from "./types";

const API = process.env.NOVA_API_URL || "http://localhost:8000";

export type Fetched<T> = { ok: true; data: T } | { ok: false; status: number; detail: string };

/** Calls the courses API from a server component, as the signed-in member or the guest. */
async function learnGet<T>(path: string): Promise<Fetched<T>> {
  const headers: Record<string, string> = {};
  const token = await getApiToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  else {
    const anon = (await cookies()).get(ANON_COOKIE)?.value;
    if (anon) headers["X-Guest-Id"] = anon;
  }
  try {
    const res = await fetch(`${API}/learn/${path}`, { headers, cache: "no-store" });
    if (!res.ok) {
      const detail = await res.json().then((j) => (typeof j.detail === "string" ? j.detail : ""), () => "");
      return { ok: false, status: res.status, detail };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 503, detail: "Courses are offline right now. Try again in a moment." };
  }
}

export const getCatalog = () => learnGet<Catalog>("catalog");
export const getLesson = (slug: string) => learnGet<Lesson>(`lessons/${encodeURIComponent(slug)}`);
export const getDashboard = () => learnGet<Dashboard>("me");
