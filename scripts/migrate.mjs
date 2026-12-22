// Applies SQL migrations in ./drizzle to Neon. Runs before `next build` on Vercel.
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("[migrate] DATABASE_URL not set — skipping (local dev uses PGlite and migrates on start).");
  process.exit(0);
}
const db = drizzle({ client: neon(url) });
await migrate(db, { migrationsFolder: "./drizzle" });
console.log("[migrate] Neon schema is up to date.");
