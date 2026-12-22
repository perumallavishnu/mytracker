import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { tick } from "@/lib/server/engine";
import { SESSION_COOKIE, verifySession, safeEqual } from "@/lib/server/auth";
import { json, fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The scheduler. Called by:
 *  - Vercel Cron (daily on Hobby) with `Authorization: Bearer $CRON_SECRET`
 *  - a free external cron (cron-job.org, every 5 min) with the same header or ?secret=
 *  - every open Lifeboard tab, once a minute, with the session cookie
 */
async function handle(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret") ?? "";
  const bySecret = Boolean(secret && given && safeEqual(given, secret));
  const bySession = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!bySecret && !bySession) return json({ error: "Unauthorized" }, 401);
  try {
    const db = await getDb();
    const result = await tick(db, { forceDigest: url.searchParams.get("digest") === "1" && bySecret });
    return json(result);
  } catch (e) {
    return fail(e);
  }
}

export const GET = handle;
export const POST = handle;
