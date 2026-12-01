import { Pool } from "pg";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { jwt } from "better-auth/plugins";
import { ANON_COOKIE } from "./constants.ts";

/**
 * Better Auth configuration shared by the Next.js app (server.ts) and the migration script.
 * Kept free of Next.js imports so `npm run db:migrate` can load it with plain Node.
 *
 * Storage: PostgreSQL. The FastAPI backend reads the same database (SQLModel) and verifies
 * requests with the JWTs this app issues (see the jwt plugin below and README "Auth").
 */

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * Links a guest's `gv_anon` id to the account created at sign-up.
 * Progress recorded while browsing as a guest is keyed by that id; the progress service
 * (FastAPI) moves those rows to `userId` when it sees a claim. The table is created by the
 * Better Auth migration so it exists before the backend does.
 */
const guestClaim = {
  id: "guest-claim",
  schema: {
    guestClaim: {
      modelName: "guest_claim",
      fields: {
        anonId: { type: "string", required: true, unique: true },
        userId: { type: "string", required: true, references: { model: "user", field: "id", onDelete: "cascade" }, index: true },
        claimedAt: { type: "date", required: true },
      },
    },
  },
} satisfies BetterAuthPlugin;

export function createAuthOptions(extraPlugins: BetterAuthPlugin[] = []) {
  return {
    appName: "Galaxy View",
    baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: new Pool({ connectionString: process.env.DATABASE_URL }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh the expiry at most once a day
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            const anonId = ctx?.getCookie(ANON_COOKIE);
            if (!ctx || !anonId) return;
            await ctx.context.adapter.create({
              model: "guestClaim",
              data: { anonId, userId: user.id, claimedAt: new Date() },
            });
            ctx.setCookie(ANON_COOKIE, "", { path: "/", maxAge: 0 });
          },
        },
      },
    },
    plugins: [
      guestClaim,
      // Issues short-lived EdDSA JWTs at /api/auth/token and publishes the public keys at
      // /api/auth/jwks, so FastAPI can verify a user without sharing the auth secret.
      jwt({ jwt: { issuer: baseURL, audience: baseURL, expirationTime: "15m" } }),
      ...extraPlugins,
    ],
  } satisfies BetterAuthOptions;
}
