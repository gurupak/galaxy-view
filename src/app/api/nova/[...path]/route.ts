import type { NextRequest } from "next/server";
import { getApiToken } from "@/lib/auth/session";

// Same-origin proxy to the FastAPI backend. The browser never holds the JWT: this handler swaps the
// Better Auth session cookie for a 15-minute token and forwards the call, streaming the answer back.
const API = process.env.NOVA_API_URL || "http://localhost:8000";
const ALLOWED = [/^chat$/, /^usage$/, /^conversations$/, /^conversations\/[0-9a-f-]{36}$/];

async function forward(req: NextRequest, ctx: RouteContext<"/api/nova/[...path]">) {
  const path = (await ctx.params).path.join("/");
  if (!ALLOWED.some((r) => r.test(path))) return Response.json({ detail: "Not found." }, { status: 404 });

  const token = await getApiToken();
  if (!token) return Response.json({ detail: "Sign in to talk to Nova." }, { status: 401 });

  let upstream: Response;
  try {
    upstream = await fetch(`${API}/nova/${path}`, {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: req.method === "POST" ? await req.text() : undefined,
      signal: req.signal, // the browser closing the stream stops the model run
      cache: "no-store",
    });
  } catch {
    return Response.json({ detail: "Nova is offline right now. Try again in a moment." }, { status: 503 });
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
