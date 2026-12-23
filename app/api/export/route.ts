import { getDb, schema as s } from "@/lib/db";
import { ensureSettings } from "@/lib/server/seed";
import { json, fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Everything you have entered, for the Excel export (images are referenced by URL, not inlined). */
export async function GET() {
  try {
    const db = await getDb();
    const settings = await ensureSettings(db);
    const [habits, habitLogs, tasks, focus, tracks, topics, goals, milestones, health, reminders, reviews, notifications, boards] = await Promise.all([
      db.select().from(s.habits),
      db.select().from(s.habitLogs),
      db.select().from(s.tasks),
      db.select().from(s.focusSessions),
      db.select().from(s.studyTracks),
      db.select().from(s.studyTopics),
      db.select().from(s.goals),
      db.select().from(s.milestones),
      db.select().from(s.healthLogs),
      db.select().from(s.reminders),
      db.select().from(s.reviews),
      db.select().from(s.notifications),
      db.select().from(s.boards),
    ]);
    return json({ exportedAt: new Date().toISOString(), settings, habits, habitLogs, tasks, focus, tracks, topics, goals, milestones, health, reminders, reviews, notifications, boards });
  } catch (e) {
    return fail(e);
  }
}
