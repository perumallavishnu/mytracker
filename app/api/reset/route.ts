import { replanSoon } from "@/lib/server/planner";
import { sql, getTableName } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { ensureSettings } from "@/lib/server/seed";
import { json, fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Every table that holds progress. Settings (name, email, timezone, theme, targets) are kept. */
const PROGRESS = [s.habitLogs, s.habits, s.tasks, s.focusSessions, s.studyTopics, s.studyTracks, s.milestones, s.goals, s.healthLogs, s.reminders, s.notifications, s.reviews, s.boards, s.assets];

/**
 * Delete all progress. One TRUNCATE statement, so it is all-or-nothing.
 * Body must be { "confirm": "RESET" } so a stray request can't wipe anything.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { confirm?: string };
    if (body.confirm !== "RESET") return json({ error: 'Send { "confirm": "RESET" } to reset.' }, 400);
    const db = await getDb();
    await ensureSettings(db); // settings must exist first, so starter data is never re-seeded
    const tables = PROGRESS.map((t) => `"${getTableName(t)}"`).join(", ");
    await db.execute(sql.raw(`TRUNCATE ${tables}`));
    // A fresh, empty board so the vision board opens ready to use.
    await db.insert(s.boards).values({ id: crypto.randomUUID(), name: "My vision board", doc: { items: [] } });
    replanSoon(db, "reset"); // cancels emails booked for deleted reminders
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
