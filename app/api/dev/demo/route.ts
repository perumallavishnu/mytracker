import { getDb, schema as s } from "@/lib/db";
import { ensureSettings } from "@/lib/server/seed";
import { json } from "@/lib/server/http";
import { addDays, localDate, dowOf } from "@/lib/time";

/** Development only: fills ~45 days of believable history so charts have something to show. */
export async function POST() {
  if (process.env.NODE_ENV === "production") return json({ error: "Not available" }, 404);
  const db = await getDb();
  const settings = await ensureSettings(db);
  const today = localDate(settings.timezone);
  const habits = await db.select().from(s.habits);
  // Backdate habits so history counts
  for (const h of habits) await db.update(s.habits).set({ createdAt: new Date(Date.now() - 60 * 86400e3).toISOString() }).where((await import("drizzle-orm")).eq(s.habits.id, h.id));
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const logs: (typeof s.habitLogs.$inferInsert)[] = [];
  const health: (typeof s.healthLogs.$inferInsert)[] = [];
  const focus: (typeof s.focusSessions.$inferInsert)[] = [];
  const tracks = await db.select().from(s.studyTracks);
  for (let i = 45; i >= 1; i--) {
    const d = addDays(today, -i);
    const dow = dowOf(d);
    const good = 0.55 + 0.4 * Math.sin(i / 6) ** 2;
    for (const h of habits) {
      if (!h.days.includes(dow)) continue;
      if (rnd() < good) logs.push({ habitId: h.id, date: d, count: h.target });
      else if (h.target > 1 && rnd() < 0.6) logs.push({ habitId: h.id, date: d, count: Math.ceil(h.target * rnd()) });
    }
    health.push({
      date: d,
      sleepHours: +(6 + rnd() * 2.2).toFixed(1),
      sleepQuality: 2 + Math.floor(rnd() * 4),
      waterMl: 1200 + Math.round(rnd() * 14) * 100,
      steps: 3500 + Math.round(rnd() * 9000),
      workoutMin: dow === 0 || dow === 3 ? 0 : Math.round(rnd() * 50),
      workoutType: "Run",
      mood: 2 + Math.floor(rnd() * 4),
      energy: 2 + Math.floor(rnd() * 4),
      weightKg: +(74 - i * 0.03 + rnd() * 0.6).toFixed(1),
      meals: [
        { id: crypto.randomUUID(), name: "Oats + eggs", kind: "whole", protein: 25, time: "08:30" },
        { id: crypto.randomUUID(), name: "Rice, dal, paneer", kind: rnd() < 0.7 ? "balanced" : "junk", protein: 30, time: "13:30" },
      ],
    });
    if (dow !== 0 && dow !== 6) {
      const start = new Date(`${d}T04:30:00Z`);
      focus.push({ id: crypto.randomUUID(), label: "Deep work", area: "work", kind: "pomodoro", startedAt: start.toISOString(), endedAt: new Date(start.getTime() + 50 * 60e3).toISOString(), minutes: 25 + Math.round(rnd() * 90), date: d });
    }
    if (rnd() < 0.7 && tracks.length) {
      const t = tracks[Math.floor(rnd() * tracks.length)];
      const start = new Date(`${d}T15:00:00Z`);
      focus.push({ id: crypto.randomUUID(), label: t.name, area: rnd() < 0.5 ? "study" : "skills", kind: "pomodoro", trackId: t.id, startedAt: start.toISOString(), endedAt: new Date(start.getTime() + 45 * 60e3).toISOString(), minutes: 25 + Math.round(rnd() * 35), date: d });
    }
  }
  if (logs.length) await db.insert(s.habitLogs).values(logs).onConflictDoNothing();
  if (health.length) await db.insert(s.healthLogs).values(health).onConflictDoNothing();
  if (focus.length) await db.insert(s.focusSessions).values(focus);
  return json({ logs: logs.length, health: health.length, focus: focus.length });
}
