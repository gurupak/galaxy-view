import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "./server";

/** The signed-in user's session, verified against the database. Cached per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/**
 * A short-lived JWT for calling the FastAPI backend as the signed-in user
 * (`Authorization: Bearer <token>`). Null when signed out.
 */
export async function getApiToken(): Promise<string | null> {
  try {
    const { token } = await auth.api.getToken({ headers: await headers() });
    return token;
  } catch {
    return null;
  }
}
