import { NextResponse, type NextRequest } from "next/server";
import { ANON_COOKIE, AUTH_ROUTES, MEMBER_ROUTES, SECURE_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/auth/constants";

// Next.js 16 renamed `middleware.ts` to `proxy.ts`.
// This is an optimistic check (cookie present?). Member pages re-check the session on the server,
// and the FastAPI backend will verify the Better Auth JWT, so the UI is never the only gate.
const matches = (path: string, routes: string[]) => routes.some((r) => path === r || path.startsWith(`${r}/`));

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = request.cookies.has(SESSION_COOKIE) || request.cookies.has(SECURE_SESSION_COOKIE);

  if (!signedIn && matches(pathname, MEMBER_ROUTES)) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (signedIn && matches(pathname, AUTH_ROUTES)) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  const response = NextResponse.next();
  if (!signedIn && !request.cookies.has(ANON_COOKIE)) {
    response.cookies.set(ANON_COOKIE, crypto.randomUUID(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 });
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
