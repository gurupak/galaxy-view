import "server-only";
import { cookies } from "next/headers";
import { SECURE_SESSION_COOKIE, SESSION_COOKIE } from "./constants";

/**
 * STUB AUTH — development only.
 * The cookie holds an unsigned base64 JSON payload so the gated flow can be built and tested.
 * Replace with Better Auth (`auth.api.getSession({ headers })`) before anything goes live.
 */
export interface StubUser {
  name: string;
  email: string;
}

export async function getSession(): Promise<{ user: StubUser } | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value ?? jar.get(SECURE_SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const user = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as StubUser;
    if (!user?.email) return null;
    return { user };
  } catch {
    return null;
  }
}

export function encodeStubSession(user: StubUser) {
  return Buffer.from(JSON.stringify(user), "utf8").toString("base64url");
}
