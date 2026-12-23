import "server-only";
import { after } from "next/server";
import { and, eq, gt, inArray, isNotNull, isNull, lt, lte, ne } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { addDays, dowOf, nextFire, zonedParts, zonedToUtc } from "@/lib/time";
import { canSchedule, cancelMail, scheduleMail, type Mail } from "./email";
import { ensureSettings } from "./seed";

/**
 * Books reminder emails ahead with Resend, so each one is delivered at its exact time even when
 * no browser tab is open and no cron job runs. The plan covers the next 48 hours and is refreshed
 * whenever a reminder, task, habit, habit check-in or setting changes, and on every scheduler tick.
 * Firings that are no longer wanted (deleted, edited, habit already done, email turned off) are
 * cancelled with Resend. Safe to run concurrently: bookings and cancellations are claimed with
 * conditional writes first.
 */
const HORIZON_MS = 48 * 3600_000;
const BOOK_LEAD_MS = 2 * 60_000; // closer than this, the tick sends it directly instead
const KEEP_GUARD_MS = 20_000; // never touch a booking that is about to go out
const MAX_PER_SOURCE = 30;
const RETRY_FAILED_AFTER_MS = 10 * 60_000;

type Want = { id: string; slot: string; fireAt: Date; mail: Omit<Mail, "to"> };

export const slotOf = (kind: string, sourceId: string, fireAt: Date) => `${kind}:${sourceId}:${fireAt.toISOString()}`;

/** Same wording as the notifications the tick creates. */
export const taskBody = (t: s.Task, minsToDue: number) => {
  const when = minsToDue > 0 ? `Due in ${minsToDue} min` : minsToDue === 0 ? "Due now" : `Overdue by ${-minsToDue} min`;
  return `${when}. Timer set for ${t.durationMin} min${t.checklist.length ? ` · ${t.checklist.filter((c) => !c.done).length} steps left` : ""}.`;
};
export const HABIT_BODY = "Still open for today. Keep the streak alive.";

function hash(str: string) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function want(kind: string, sourceId: string, fireAt: Date, title: string, body: string, href: string | null): Want {
  const slot = slotOf(kind, sourceId, fireAt);
  const mail = { subject: title, heading: title, lines: [body].filter(Boolean), cta: href ? { label: "Open Lifeboard", href } : undefined };
  return { slot, id: `${slot}:${hash(JSON.stringify(mail))}`, fireAt, mail };
}

async function wanted(db: DB, settings: s.Settings, now: Date): Promise<Want[]> {
  const tz = settings.timezone;
  const from = new Date(now.getTime() + KEEP_GUARD_MS);
  const until = now.getTime() + HORIZON_MS;
  const out: Want[] = [];

  for (const r of await db.select().from(s.reminders).where(eq(s.reminders.active, true))) {
    let at = nextFire(r, tz, from);
    for (let n = 0; at && at.getTime() <= until && n < MAX_PER_SOURCE; n++) {
      out.push(want("reminder", r.id, at, r.title, r.body, r.href));
      at = r.repeat === "once" ? null : nextFire(r, tz, at);
    }
  }

  const tasks = await db
    .select()
    .from(s.tasks)
    .where(and(ne(s.tasks.status, "done"), isNotNull(s.tasks.dueAt), isNotNull(s.tasks.remindBeforeMin), isNull(s.tasks.remindedAt)));
  for (const t of tasks) {
    const before = t.remindBeforeMin ?? 0;
    const at = new Date(new Date(t.dueAt!).getTime() - before * 60_000);
    if (at < from || at.getTime() > until) continue;
    out.push(want("task", t.id, at, t.title, taskBody(t, before), `/tasks?focus=${t.id}`));
  }

  const habits = await db.select().from(s.habits).where(and(eq(s.habits.archived, false), isNotNull(s.habits.reminderTime)));
  if (habits.length) {
    const today = zonedParts(tz, now).date;
    const logs = await db.select().from(s.habitLogs).where(and(eq(s.habitLogs.date, today), inArray(s.habitLogs.habitId, habits.map((h) => h.id))));
    for (const h of habits) {
      for (let i = 0; i < 3; i++) {
        const date = addDays(today, i);
        if (!h.days.includes(dowOf(date)) || h.lastRemindedDate === date) continue;
        if (i === 0 && (logs.find((l) => l.habitId === h.id)?.count ?? 0) >= h.target) continue; // already done today
        const at = zonedToUtc(date, h.reminderTime!, tz);
        if (at < from || at.getTime() > until) continue;
        out.push(want("habit", h.id, at, h.name, HABIT_BODY, "/habits"));
      }
    }
  }
  return out;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs one plan at a time per server instance; requests that arrive while one runs are folded
 * into a single follow-up run, which sees the latest data. (Instances still coordinate through
 * the conditional writes below.)
 */
let running: Promise<PlanResult> | null = null;
let again = false;
export async function planEmails(db: DB, now?: Date): Promise<PlanResult> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let r = await planOnce(db, now ?? new Date());
    while (again) {
      again = false;
      r = await planOnce(db, new Date());
    }
    return r;
  })().finally(() => (running = null));
  return running;
}

type PlanResult = { booked: number; canceled: number; failed: number; active: boolean };

async function planOnce(db: DB, now: Date): Promise<PlanResult> {
  const result: PlanResult = { booked: 0, canceled: 0, failed: 0, active: canSchedule() };
  if (!canSchedule()) return result;
  const settings = await ensureSettings(db);
  const to = settings.email.trim() || process.env.REMINDER_EMAIL?.trim() || "";
  const wants = settings.emailEnabled && to ? await wanted(db, settings, now) : [];
  const j = s.emailJobs;
  const guard = new Date(now.getTime() + KEEP_GUARD_MS).toISOString();

  // Housekeeping: forget old rows, and let failed bookings be tried again after a while.
  await db.delete(j).where(lt(j.fireAt, new Date(now.getTime() - 7 * 86400_000).toISOString()));
  await db.delete(j).where(and(eq(j.status, "failed"), lt(j.createdAt, new Date(now.getTime() - RETRY_FAILED_AFTER_MS).toISOString())));

  const live = await db.select().from(j).where(and(inArray(j.status, ["booking", "scheduled"]), gt(j.fireAt, guard)));
  const wantIds = new Set(wants.map((w) => w.id));

  // 1. Cancel bookings that are no longer wanted.
  for (const job of live) {
    if (wantIds.has(job.id) || job.status !== "scheduled") continue;
    const [claim] = await db.update(j).set({ status: "canceling" }).where(and(eq(j.id, job.id), eq(j.status, "scheduled"))).returning({ id: j.id });
    if (!claim) continue;
    try {
      if (job.providerId) await cancelMail(job.providerId);
      await db.update(j).set({ status: "canceled" }).where(eq(j.id, job.id));
      result.canceled++;
    } catch (e) {
      // Put it back; the next plan tries again.
      await db.update(j).set({ status: "scheduled", error: String(e instanceof Error ? e.message : e).slice(0, 500) }).where(eq(j.id, job.id));
    }
    await pause(150);
  }

  // 2. Book what is wanted and not booked yet.
  const liveIds = new Set(live.map((x) => x.id));
  const minBook = now.getTime() + BOOK_LEAD_MS;
  for (const w of wants) {
    if (liveIds.has(w.id) || w.fireAt.getTime() < minBook) continue;
    // A firing canceled earlier (habit undone, reminder re-enabled) can be booked again.
    await db.delete(j).where(and(eq(j.id, w.id), eq(j.status, "canceled")));
    const [claim] = await db.insert(j).values({ id: w.id, slot: w.slot, fireAt: w.fireAt.toISOString(), status: "booking" }).onConflictDoNothing().returning({ id: j.id });
    if (!claim) continue;
    try {
      const providerId = await scheduleMail({ ...w.mail, to }, w.fireAt);
      await db.update(j).set({ status: "scheduled", providerId, error: null }).where(eq(j.id, w.id));
      result.booked++;
    } catch (e) {
      await db.update(j).set({ status: "failed", error: String(e instanceof Error ? e.message : e).slice(0, 500) }).where(eq(j.id, w.id));
      result.failed++;
      console.error("[planner] booking failed", w.slot, e);
    }
    await pause(250); // stay well inside Resend's rate limit
  }
  // A booking whose call died mid-flight would block its slot forever; release it.
  await db.delete(j).where(and(eq(j.status, "booking"), isNull(j.providerId), lte(j.createdAt, new Date(now.getTime() - 5 * 60_000).toISOString())));
  return result;
}

/** True when this firing's email was booked ahead, so the tick must not send it again. */
export async function isBooked(db: DB, slot: string) {
  const [row] = await db.select({ id: s.emailJobs.id }).from(s.emailJobs).where(and(eq(s.emailJobs.slot, slot), inArray(s.emailJobs.status, ["booking", "scheduled", "canceling"]))).limit(1);
  return Boolean(row);
}

const PLAN_ON = new Set(["reminders", "tasks", "habits", "settings", "reset"]);
/** After a write that can change upcoming reminders, refresh the bookings once the response is sent. */
export function replanSoon(db: DB, resource: string) {
  if (!PLAN_ON.has(resource) || !canSchedule()) return;
  after(() => planEmails(db).catch((e) => console.error("[planner] replan failed", e)));
}
