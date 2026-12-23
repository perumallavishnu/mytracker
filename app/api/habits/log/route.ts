import { replanSoon } from "@/lib/server/planner";
import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { json, fail } from "@/lib/server/http";

/** Set today's count for a habit. count = 0 clears the day. */
export async function POST(req: Request) {
  try {
    const { habitId, date, count } = (await req.json()) as { habitId: string; date: string; count: number };
    if (!habitId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "habitId and date are required" }, 400);
    const db = await getDb();
    if (!count || count <= 0) {
      await db.delete(s.habitLogs).where(and(eq(s.habitLogs.habitId, habitId), eq(s.habitLogs.date, date)));
    } else {
      await db
        .insert(s.habitLogs)
        .values({ habitId, date, count })
        .onConflictDoUpdate({ target: [s.habitLogs.habitId, s.habitLogs.date], set: { count } });
    }
    replanSoon(db, "habits");
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
