import "server-only";
import { and, eq, gte, isNotNull, isNull, lte, ne, or, sql, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { localDate, nextFire, zonedParts, minutesOf, addDays } from "@/lib/time";
import { sendMail } from "./email";
import { ensureSettings } from "./seed";

const STALE_MS = 3 * 60 * 60 * 1000; // don't send reminders that are more than 3 h late

type Fired = { title: string; body: string; href?: string | null; email: boolean; kind: string; browser?: boolean };

/**
 * One pass of the scheduler. Safe to run concurrently (Vercel cron, an external
 * cron, and any open browser tab all call it): every send is claimed with a
 * conditional UPDATE first, so each reminder fires once.
 */
export async function tick(db: DB, opts: { forceDigest?: boolean } = {}) {
  const settings = await ensureSettings(db);
  const tz = settings.timezone;
  const now = new Date();
  const nowIso = now.toISOString();
  const local = zonedParts(tz, now);
  const fired: Fired[] = [];

  // 1. Scheduled reminders
  const due = await db
    .select()
    .from(s.reminders)
    .where(and(eq(s.reminders.active, true), or(isNull(s.reminders.nextAt), lte(s.reminders.nextAt, nowIso))));
  for (const r of due) {
    if (!r.nextAt) {
      const next = nextFire(r, tz, now);
      await db.update(s.reminders).set({ nextAt: next?.toISOString() ?? null, active: next != null }).where(eq(s.reminders.id, r.id));
      continue;
    }
    const late = now.getTime() - new Date(r.nextAt).getTime() > STALE_MS;
    const next = r.repeat === "once" ? null : nextFire(r, tz, now);
    const claimed = await db
      .update(s.reminders)
      .set({ nextAt: next?.toISOString() ?? null, lastSentAt: late ? r.lastSentAt : nowIso, active: r.repeat === "once" ? false : r.active })
      .where(and(eq(s.reminders.id, r.id), eq(s.reminders.nextAt, r.nextAt)))
      .returning({ id: s.reminders.id });
    if (!claimed.length || late) continue;
    fired.push({ title: r.title, body: r.body, href: r.href, email: r.email, kind: "reminder", browser: r.browser });
  }

  // 2. Tasks: remind N minutes before they are due
  const taskRows = await db
    .select()
    .from(s.tasks)
    .where(and(ne(s.tasks.status, "done"), isNotNull(s.tasks.dueAt), isNotNull(s.tasks.remindBeforeMin), isNull(s.tasks.remindedAt)));
  for (const t of taskRows) {
    const dueAt = new Date(t.dueAt!).getTime();
    const fireAt = dueAt - (t.remindBeforeMin ?? 0) * 60000;
    if (fireAt > now.getTime()) continue;
    const claimed = await db
      .update(s.tasks)
      .set({ remindedAt: nowIso })
      .where(and(eq(s.tasks.id, t.id), isNull(s.tasks.remindedAt)))
      .returning({ id: s.tasks.id });
    if (!claimed.length || now.getTime() - dueAt > STALE_MS) continue;
    const mins = Math.round((dueAt - now.getTime()) / 60000);
    const when = mins > 0 ? `Due in ${mins} min` : mins === 0 ? "Due now" : `Overdue by ${-mins} min`;
    fired.push({
      title: t.title,
      body: `${when}. Timer set for ${t.durationMin} min${t.checklist.length ? ` · ${t.checklist.filter((c) => !c.done).length} steps left` : ""}.`,
      href: `/tasks?focus=${t.id}`,
      email: t.remindEmail,
      kind: "task",
    });
  }

  // 3. Habits with a reminder time that are not done yet today
  const habitRows = await db
    .select()
    .from(s.habits)
    .where(and(eq(s.habits.archived, false), isNotNull(s.habits.reminderTime)));
  const pending = habitRows.filter((h) => {
    if (!h.days.includes(local.dow) || h.lastRemindedDate === local.date) return false;
    const diff = minutesOf(local.time) - minutesOf(h.reminderTime!);
    return diff >= 0 && diff <= 180;
  });
  if (pending.length) {
    const logs = await db
      .select()
      .from(s.habitLogs)
      .where(and(eq(s.habitLogs.date, local.date), inArray(s.habitLogs.habitId, pending.map((h) => h.id))));
    for (const h of pending) {
      const done = (logs.find((l) => l.habitId === h.id)?.count ?? 0) >= h.target;
      const claimed = await db
        .update(s.habits)
        .set({ lastRemindedDate: local.date })
        .where(and(eq(s.habits.id, h.id), sql`${s.habits.lastRemindedDate} is distinct from ${local.date}`))
        .returning({ id: s.habits.id });
      if (!claimed.length || done) continue;
      fired.push({ title: h.name, body: "Still open for today. Keep the streak alive.", href: "/habits", email: h.reminderEmail, kind: "habit" });
    }
  }

  // 4. Morning digest by email
  let digest = false;
  if (settings.digestEnabled && settings.lastDigestDate !== local.date) {
    const diff = minutesOf(local.time) - minutesOf(settings.digestTime);
    if (opts.forceDigest || (diff >= 0 && diff <= 360)) {
      const claimed = await db
        .update(s.settings)
        .set({ lastDigestDate: local.date })
        .where(and(eq(s.settings.id, 1), sql`${s.settings.lastDigestDate} is distinct from ${local.date}`))
        .returning({ id: s.settings.id });
      if (claimed.length) {
        digest = true;
        await sendDigest(db, settings, local.date);
      }
    }
  }

  // 5. Record + deliver
  for (const f of fired) {
    let emailed = false;
    if (f.email && settings.emailEnabled && settings.email) {
      try {
        emailed = await sendMail({
          to: settings.email,
          subject: f.title,
          heading: f.title,
          lines: [f.body].filter(Boolean),
          cta: f.href ? { label: "Open Lifeboard", href: f.href } : undefined,
        });
      } catch (e) {
        console.error("[tick] email failed", e);
      }
    }
    await db.insert(s.notifications).values({ id: crypto.randomUUID(), title: f.title, body: f.body, kind: f.kind, href: f.href ?? null, emailed, read: f.browser === false });
  }

  // Keep the inbox small
  await db.delete(s.notifications).where(lte(s.notifications.createdAt, new Date(now.getTime() - 30 * 86400000).toISOString()));

  return { fired: fired.length, digest, at: nowIso };
}

async function sendDigest(db: DB, settings: s.Settings, date: string) {
  if (!settings.emailEnabled || !settings.email) return;
  const tz = settings.timezone;
  const dow = zonedParts(tz).dow;
  const habits = (await db.select().from(s.habits).where(eq(s.habits.archived, false))).filter((h) => h.days.includes(dow));
  const open = await db.select().from(s.tasks).where(ne(s.tasks.status, "done"));
  const dueToday = open.filter((t) => t.dueAt && localDate(tz, new Date(t.dueAt)) <= date);
  const yesterday = addDays(date, -1);
  const [health] = await db.select().from(s.healthLogs).where(eq(s.healthLogs.date, yesterday));
  const focus = await db.select().from(s.focusSessions).where(gte(s.focusSessions.date, yesterday));
  const focusMin = focus.filter((f) => f.date === yesterday).reduce((a, f) => a + f.minutes, 0);
  const lines = [
    `${habits.length} habits on today's list.`,
    dueToday.length
      ? `${dueToday.length} task${dueToday.length > 1 ? "s" : ""} due: ${dueToday.slice(0, 5).map((t) => t.title).join(" · ")}`
      : "No tasks due today. Pick one thing that moves a goal.",
    `Yesterday: ${focusMin} focus min${health?.sleepHours ? ` · slept ${health.sleepHours} h` : ""}${health?.waterMl ? ` · ${(health.waterMl / 1000).toFixed(1)} L water` : ""}.`,
  ];
  try {
    await sendMail({ to: settings.email, subject: `Your day · ${date}`, heading: `Good morning${settings.name ? `, ${settings.name}` : ""}`, lines, cta: { label: "Open today", href: "/" } });
  } catch (e) {
    console.error("[digest] email failed", e);
  }
  await db.insert(s.notifications).values({ id: crypto.randomUUID(), title: "Morning digest", body: lines.join(" "), kind: "digest", href: "/" });
}
