"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { auth } from "./server";

export interface AuthState {
  error?: string;
  /** Echoed back so the form keeps what was typed (React resets the form after an action). */
  name?: string;
  email?: string;
}

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function friendly(err: unknown, fallback: string): { error: string } {
  if (err instanceof APIError) {
    const code = (err.body as { code?: string } | undefined)?.code;
    if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
      return { error: "An account with that email already exists. Try signing in." };
    if (code === "INVALID_EMAIL_OR_PASSWORD") return { error: "That email and password don't match." };
    if (code === "PASSWORD_TOO_SHORT") return { error: "Use at least 8 characters for your password." };
    if (code === "PASSWORD_TOO_LONG") return { error: "That password is too long." };
    if (err.status === "TOO_MANY_REQUESTS") return { error: "Too many attempts. Wait a minute and try again." };
  }
  console.error("[auth]", err);
  return { error: fallback };
}

export async function signUpAction(_: AuthState, form: FormData): Promise<AuthState> {
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const keep = { name, email };
  if (!name) return { ...keep, error: "Tell us what to call you." };
  if (!EMAIL.test(email)) return { ...keep, error: "That email doesn't look right." };
  if (password.length < 8) return { ...keep, error: "Use at least 8 characters for your password." };
  try {
    // Creates the user, links the guest id (see options.ts) and signs in; nextCookies() sets the cookie.
    await auth.api.signUpEmail({ body: { name, email, password }, headers: await headers() });
  } catch (err) {
    return { ...keep, ...friendly(err, "We couldn't create your account. Please try again.") };
  }
  redirect(safeNext(form.get("next")));
}

export async function signInAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { email, error: "Enter your email and password." };
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch (err) {
    return { email, ...friendly(err, "We couldn't sign you in. Please try again.") };
  }
  redirect(safeNext(form.get("next")));
}

export async function signOutAction() {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch (err) {
    console.error("[auth] sign-out", err);
  }
  redirect("/");
}
