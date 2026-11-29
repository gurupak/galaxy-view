// Same cookie names Better Auth uses, so proxy.ts keeps working when the stub is replaced.
export const SESSION_COOKIE = "better-auth.session_token";
export const SECURE_SESSION_COOKIE = "__Secure-better-auth.session_token";
export const ANON_COOKIE = "gv_anon"; // guest id; guest progress merges into the account at sign-up

export const MEMBER_ROUTES = ["/learn", "/dashboard", "/profile"];
export const AUTH_ROUTES = ["/sign-in", "/sign-up"];
