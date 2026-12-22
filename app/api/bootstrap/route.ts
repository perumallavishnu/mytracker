import { asc, desc, gte } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { ensureSettings, isValidTz } from "@/lib/server/seed";
import { emailProvider } from "@/lib/server/email";
import { json, fail } from "@/lib/server/http";
import { addDays, localDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Everything the app needs, in one round trip. Pages read slices of it and mutate it optimistically. */
export async function GET(req: Request) {
  try {
    const db = await getDb();
    const tz = new URL(req.url).searchParams.get("tz") ?? undefined;
    const settings = await ensureSettings(db, tz);
    const today = localDate(settings.timezone);
    const since = (n: number) => addDays(today, -n);
    const [habits, logs, tasks, focus, tracks, topics, goals, milestones, health, reminders, reviews, boards] = await Promise.all([
      db.select().from(s.habits).orderBy(asc(s.habits.sort), asc(s.habits.createdAt)),
      db.select().from(s.habitLogs).where(gte(s.habitLogs.date, since(400))),
      db.select().from(s.tasks).orderBy(asc(s.tasks.sort), asc(s.tasks.createdAt)),
      db.select().from(s.focusSessions).where(gte(s.focusSessions.date, since(120))).orderBy(asc(s.focusSessions.startedAt)),
      db.select().from(s.studyTracks).orderBy(asc(s.studyTracks.sort)),
      db.select().from(s.studyTopics).orderBy(asc(s.studyTopics.sort)),
      db.select().from(s.goals).orderBy(asc(s.goals.sort)),
      db.select().from(s.milestones).orderBy(asc(s.milestones.sort)),
      db.select().from(s.healthLogs).where(gte(s.healthLogs.date, since(120))),
      db.select().from(s.reminders).orderBy(asc(s.reminders.createdAt)),
      db.select().from(s.reviews).where(gte(s.reviews.date, since(120))).orderBy(desc(s.reviews.date)),
      db.select({ id: s.boards.id, name: s.boards.name, sort: s.boards.sort, updatedAt: s.boards.updatedAt }).from(s.boards).orderBy(asc(s.boards.sort)),
    ]);
    return json({
      settings,
      env: { email: emailProvider(), auth: Boolean(process.env.APP_PASSWORD), cron: Boolean(process.env.CRON_SECRET), tzValid: isValidTz(settings.timezone) },
      habits,
      logs: logs.map((l) => [l.habitId, l.date, l.count] as const),
      tasks,
      focus,
      tracks,
      topics,
      goals,
      milestones,
      health,
      reminders,
      reviews,
      boards,
    });
  } catch (e) {
    return fail(e);
  }
}
