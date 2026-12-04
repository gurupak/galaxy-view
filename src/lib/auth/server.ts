import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { createAuthOptions } from "./options";

// nextCookies() must stay last: it copies Set-Cookie from auth.api calls made in server actions.
export const auth = betterAuth(createAuthOptions([nextCookies()]));
