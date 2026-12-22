import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { localDate, nextFire, addDays, zonedToUtc } from "@/lib/time";

const id = () => crypto.randomUUID();

export const DEFAULT_TARGETS: s.Targets = {
  sleepHours: 7.5,
  waterMl: 2500,
  steps: 8000,
  workoutMinWeek: 150,
  studyHoursWeek: 6,
  focusMinDay: 180,
  proteinG: 100,
};

/** Returns settings, creating them (and a starter routine) on first run. */
export async function ensureSettings(db: DB, tz?: string): Promise<s.Settings> {
  const [row] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
  if (row) {
    // Adopt REMINDER_EMAIL once if no address has been saved yet, so Settings shows where emails go.
    const envEmail = process.env.REMINDER_EMAIL?.trim();
    if (!row.email && envEmail) {
      await db.update(s.settings).set({ email: envEmail }).where(eq(s.settings.id, 1));
      return { ...row, email: envEmail };
    }
    return row;
  }
  const timezone = tz && isValidTz(tz) ? tz : "UTC";
  const [created] = await db
    .insert(s.settings)
    .values({ id: 1, timezone, targets: DEFAULT_TARGETS, email: process.env.REMINDER_EMAIL?.trim() ?? "" })
    .onConflictDoNothing()
    .returning();
  if (!created) {
    const [again] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
    return again;
  }
  await seedStarter(db, timezone);
  return created;
}

export function isValidTz(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

async function seedStarter(db: DB, tz: string) {
  const today = localDate(tz);
  const all = [0, 1, 2, 3, 4, 5, 6];
  const weekdays = [1, 2, 3, 4, 5];
  const habitRows: (typeof s.habits.$inferInsert)[] = [
    { name: "Drink water", area: "food", icon: "droplet", target: 8, unit: "glasses", days: all, reminderTime: "11:00" },
    { name: "Deep work block (90 min)", area: "work", icon: "brain", target: 1, days: weekdays, reminderTime: "09:30" },
    { name: "Solve 1 DSA problem", area: "skills", icon: "code", target: 1, days: all, reminderTime: "20:00", reminderEmail: true },
    { name: "Study session (45 min)", area: "study", icon: "book", target: 1, days: all, reminderTime: "21:00" },
    { name: "Workout or run (30 min)", area: "fitness", icon: "dumbbell", target: 1, days: [1, 2, 4, 5, 6], reminderTime: "07:00" },
    { name: "8,000 steps", area: "fitness", icon: "footprints", target: 1, days: all },
    { name: "Protein in every meal", area: "food", icon: "salad", target: 3, unit: "meals", days: all },
    { name: "Meditate 10 min", area: "mind", icon: "leaf", target: 1, days: all, reminderTime: "07:30" },
    { name: "Read 20 pages", area: "mind", icon: "library", target: 1, days: all },
    { name: "Screens off by 23:00", area: "sleep", icon: "moon", target: 1, days: all, reminderTime: "22:30" },
    { name: "Call family or a friend", area: "life", icon: "phone", target: 1, days: [0, 3, 6] },
    { name: "Plan tomorrow (5 min)", area: "work", icon: "list", target: 1, days: weekdays, reminderTime: "18:30" },
  ].map((h, i) => ({ id: id(), sort: i, ...h }) as typeof s.habits.$inferInsert);
  await db.insert(s.habits).values(habitRows);

  const at = (date: string, hm: string) => zonedToUtc(date, hm, tz).toISOString();
  await db.insert(s.tasks).values([
    { id: id(), title: "Review open pull requests", list: "work", area: "work", priority: 2, durationMin: 30, dueAt: at(today, "11:00"), remindBeforeMin: 10, sort: 0 },
    { id: id(), title: "Write design doc: notification service", list: "work", area: "work", priority: 1, durationMin: 90, dueAt: at(addDays(today, 1), "15:00"), remindBeforeMin: 30, remindEmail: true, sort: 1,
      checklist: [
        { id: id(), text: "Problem statement and goals", done: false },
        { id: id(), text: "API and data model", done: false },
        { id: id(), text: "Failure modes", done: false },
      ] },
    { id: id(), title: "Book dentist appointment", list: "personal", area: "life", priority: 3, durationMin: 15, sort: 2 },
    { id: id(), title: "Meal prep for the week", list: "personal", area: "food", priority: 2, durationMin: 60, sort: 3 },
  ]);

  const tracks = [
    { name: "Data structures & algorithms", description: "Pattern-first: learn the pattern, then 3–5 problems each.", color: "skills", weeklyHours: 3,
      topics: ["Arrays & hashing", "Two pointers", "Sliding window", "Binary search", "Trees & BST", "Graphs: BFS / DFS", "Heaps & intervals", "Dynamic programming"] },
    { name: "System design", description: "One building block a week, then one full design on Sunday.", color: "study", weeklyHours: 2,
      topics: ["Caching strategies", "Load balancing", "Databases: indexes, replication, sharding", "Queues & event streams", "Rate limiting", "Design a URL shortener", "Design a news feed"] },
    { name: "Cloud & DevOps", description: "Hands-on: deploy something small after each topic.", color: "work", weeklyHours: 1,
      topics: ["Docker fundamentals", "CI/CD pipelines", "Kubernetes basics", "Observability: logs, metrics, traces"] },
  ];
  for (const [i, t] of tracks.entries()) {
    const trackId = id();
    await db.insert(s.studyTracks).values({ id: trackId, name: t.name, description: t.description, color: t.color, weeklyHours: t.weeklyHours, sort: i });
    await db.insert(s.studyTopics).values(t.topics.map((title, j) => ({ id: id(), trackId, title, sort: j, status: (j === 0 ? "learning" : "todo") as "learning" | "todo" })));
  }

  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const goals = [
    { title: "Reach the next engineering level", area: "work", why: "Own bigger problems and be paid for it.", ms: ["Agree promotion criteria with manager", "Lead one cross-team project", "Write 4 design docs", "Mentor a junior engineer"] },
    { title: "Solve 200 DSA problems", area: "skills", why: "Interview-ready at any time, not just when job hunting.", ms: ["50 problems", "100 problems", "150 problems", "200 problems"] },
    { title: "Ship 2 side projects", area: "study", why: "Learn by building in public.", ms: ["Project 1: scope + MVP", "Project 1: launch", "Project 2: scope + MVP", "Project 2: launch"] },
    { title: "Run a 10K under 55 min", area: "fitness", why: "Energy for long days and a sharper head.", ms: ["Run 5K without stopping", "Run 8K", "10K in any time", "10K under 55 min"] },
    { title: "Sleep 7.5 h on 80% of nights", area: "sleep", why: "Everything else depends on it.", ms: [] },
    { title: "Read 12 books", area: "mind", why: "One a month: half technical, half not.", ms: [] },
  ];
  for (const [i, g] of goals.entries()) {
    const goalId = id();
    await db.insert(s.goals).values({ id: goalId, title: g.title, area: g.area as s.Area, why: g.why, year, targetDate: `${year}-12-31`, sort: i });
    if (g.ms.length)
      await db.insert(s.milestones).values(g.ms.map((title, j) => ({ id: id(), goalId, title, sort: j, dueDate: `${year}-${String((j + 1) * 3).padStart(2, "0")}-28` })));
  }

  const rem = (r: Omit<typeof s.reminders.$inferInsert, "id">) => {
    const row = { id: id(), days: [1], onDate: null, untilTime: null, ...r } as typeof s.reminders.$inferInsert;
    row.nextAt = nextFire(row as never, tz, new Date())?.toISOString() ?? null;
    return row;
  };
  await db.insert(s.reminders).values([
    rem({ title: "Stand, stretch, look 20 ft away", body: "Two minutes away from the screen.", repeat: "hourly", time: "10:30", untilTime: "17:30", email: false, browser: true, href: "/health" }),
    rem({ title: "Shut down work and plan tomorrow", body: "Close loops, write tomorrow's top 3.", repeat: "weekdays", time: "18:30", email: true, browser: true, href: "/tasks" }),
    rem({ title: "Weekly review", body: "Wins, blockers, lessons, next week's focus.", repeat: "weekly", time: "19:00", days: [0], email: true, browser: true, href: "/playbook" }),
  ]);

  await db.insert(s.boards).values({ id: id(), name: `Vision ${year}`, doc: { items: starterBoard(year) } });
}

function starterBoard(year: number) {
  const n = (x: number, y: number, text: string, color: string, w = 220, h = 160) => ({ id: id(), type: "note", x, y, w, h, rot: 0, text, color });
  const a = n(0, 0, `${year}: the year I level up`, "blue", 280, 170);
  const b = n(380, -140, "Staff-level ownership at work", "violet");
  const c = n(400, 120, "Run a 10K under 55 min", "lime");
  const d = n(-360, -120, "Sleep 7.5 h, every night", "indigo");
  const e = n(-340, 150, "2 side projects shipped", "amber");
  const arrow = (from: { id: string }, to: { id: string }) => ({ id: id(), type: "arrow", from: { id: from.id }, to: { id: to.id }, color: "ink", x: 0, y: 0, w: 0, h: 0, rot: 0 });
  return [
    a, b, c, d, e,
    arrow(a, b), arrow(a, c), arrow(a, d), arrow(a, e),
    { id: id(), type: "sticker", x: 210, y: -60, w: 84, h: 84, rot: -8, sticker: "rocket" },
    { id: id(), type: "sticker", x: -140, y: 220, w: 76, h: 76, rot: 6, sticker: "star" },
    { id: id(), type: "text", x: -360, y: -300, w: 520, h: 60, rot: 0, text: "Drop images here. Drag to move, pinch or Ctrl + scroll to zoom.", size: 18 },
  ];
}
