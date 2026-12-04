import type { NextRequest } from "next/server";
import { getApiToken } from "@/lib/auth/session";
import { ANON_COOKIE } from "@/lib/auth/constants";

// Same-origin proxy to the FastAPI courses API. Members are forwarded with a 15-minute Better Auth JWT;
// guests with their gv_anon id, which only opens the preview lesson. The browser never holds a token.
const API = process.env.NOVA_API_URL || "http://localhost:8000";
const SLUG = "[a-z0-9-]{1,80}";
const ALLOWED: [RegExp, string[]][] = [
  [/^catalog$/, ["GET"]],
  [new RegExp(`^lessons/${SLUG}$`), ["GET"]],
  [new RegExp(`^lessons/${SLUG}/(progress|quiz)$`), ["POST"]],
  [/^me$/, ["GET", "PATCH"]],
  [/^me\/stream$/, ["GET"]],
  [/^badges$/, ["GET"]],
  [/^discoveries$/, ["POST"]],
];

async function forward(req: NextRequest, ctx: RouteContext<"/api/learn/[...path]">) {
  const path = (await ctx.params).path.join("/");
  if (!ALLOWED.some(([r, methods]) => r.test(path) && methods.includes(req.method)))
    return Response.json({ detail: "Not found." }, { status: 404 });

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = await getApiToken();
  const anon = req.cookies.get(ANON_COOKIE)?.value;
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (anon) headers["X-Guest-Id"] = anon;
  else return Response.json({ detail: "Sign in to save your progress." }, { status: 401 });

  let upstream: Response;
  try {
    upstream = await fetch(`${API}/learn/${path}`, {
      method: req.method,
      headers,
      body: req.method === "GET" ? undefined : await req.text(),
      signal: req.signal, // closing the live stream in the browser closes it upstream
      cache: "no-store",
    });
  } catch {
    return Response.json({ detail: "Courses are offline right now. Try again in a moment." }, { status: 503 });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
