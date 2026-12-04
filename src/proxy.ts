import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { ANON_COOKIE, MEMBER_ROUTES } from "@/lib/auth/constants";

// Next.js 16 renamed `middleware.ts` to `proxy.ts`.
// This is an optimistic check (Better Auth session cookie present?). The member layout re-checks the
// session against the database, and the FastAPI backend verifies the Better Auth JWT, so the UI is
// never the only gate. Signed-in users are sent away from /sign-in and /sign-up by the (auth) layout,
// which checks the real session: doing it here on a stale cookie would loop with the member layout.
const matches = (path: string, routes: string[]) => routes.some((r) => path === r || path.startsWith(`${r}/`));

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = !!getSessionCookie(request);

  if (!signedIn && matches(pathname, MEMBER_ROUTES)) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (signedIn || request.cookies.has(ANON_COOKIE)) return NextResponse.next();
  // A new guest: the id goes on the request too, so this very render (e.g. /courses) can use it.
  const anon = crypto.randomUUID();
  request.cookies.set(ANON_COOKIE, anon);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(ANON_COOKIE, anon, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 });
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
