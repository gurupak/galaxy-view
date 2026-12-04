// Creates or updates the Better Auth tables (user, session, account, verification, jwks, guest_claim).
// Usage: npm run db:migrate   (reads the database URL and BETTER_AUTH_SECRET from .env.local)
// Migrations use Neon's direct connection (DATABASE_URL_UNPOOLED): DDL and session state don't
// belong on the PgBouncer pooler. Falls back to DATABASE_URL for a plain local Postgres.
import { getMigrations } from "better-auth/db/migration";
import { createAuthOptions } from "../src/lib/auth/options.ts";

const options = createAuthOptions([], process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(options);
if (!toBeCreated.length && !toBeAdded.length) {
  console.log("Auth schema is up to date.");
} else {
  for (const t of toBeCreated) console.log(`create table ${t.table}`);
  for (const t of toBeAdded) console.log(`alter table ${t.table}: add ${Object.keys(t.fields).join(", ")}`);
  await runMigrations();
  console.log("Auth schema migrated.");
}
await options.database.end();
