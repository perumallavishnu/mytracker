import "server-only";
import { and, eq, gte, isNotNull, isNull, lte, ne, or, sql, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { localDate, nextFire, zonedParts, zonedToUtc, minutesOf, addDays } from "@/lib/time";
import { sendMail } from "./email";
import { ensureSettings } from "./seed";
import { planEmails, isBooked, slotOf, taskBody, HABIT_BODY } from "./planner";

const STALE_MS = 3 * 60 * 60 * 1000; // don't send reminders that are more than 3 h late
const MAX_EMAIL_ATTEMPTS = 5; // a queued email is retried on the next ticks, then marked failed
const EMAIL_RETRY_WINDOW_MS = 6 * 60 * 60 * 1000; // stop retrying emails older than this
const RETRY_GAP_MS = 60 * 1000; // wait at least a minute between attempts at the same email
const SEND_LEASE_MS = 2 * 60 * 1000; // a "sending" claim older than this was abandoned and may be retried

type Fired = { title: string; body: string; href?: string | null; kind: string; browser?: boolean; slot?: string };

/** Where reminder emails go: the address in Settings, else the REMINDER_EMAIL env var. */
export const reminderRecipient = (settings: s.Settings) => settings.email.trim() || process.env.REMINDER_EMAIL?.trim() || "";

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
    fired.push({ title: r.title, body: r.body, href: r.href, kind: "reminder", browser: r.browser, slot: slotOf("reminder", r.id, new Date(r.nextAt)) });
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
    fired.push({
      title: t.title,
      body: taskBody(t, Math.round((dueAt - now.getTime()) / 60000)),
      href: `/tasks?focus=${t.id}`,
      kind: "task",
      slot: slotOf("task", t.id, new Date(fireAt)),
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
      fired.push({ title: h.name, body: HABIT_BODY, href: "/habits", kind: "habit", slot: slotOf("habit", h.id, zonedToUtc(local.date, h.reminderTime!, tz)) });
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

  // 5. Record every reminder, and queue an email for each one when email is on.
  const to = reminderRecipient(settings);
  const wantEmail = settings.emailEnabled && Boolean(to);
  for (const f of fired) {
    // Emails booked ahead with Resend go out on their own at the exact time; don't send twice.
    const booked = wantEmail && f.slot ? await isBooked(db, f.slot) : false;
    await db.insert(s.notifications).values({
      id: crypto.randomUUID(),
      title: f.title,
      body: f.body,
      kind: f.kind,
      href: f.href ?? null,
      read: f.browser === false,
      emailStatus: booked ? "sent" : wantEmail ? "pending" : "none",
      emailed: booked,
    });
  }

  // 6. Deliver queued emails (new ones, and retries of earlier failures).
  const emails = wantEmail ? await deliverQueuedEmails(db, to, now) : { sent: 0, failed: 0 };

  // Keep the inbox small
  await db.delete(s.notifications).where(lte(s.notifications.createdAt, new Date(now.getTime() - 30 * 86400000).toISOString()));

  // 7. Book upcoming reminder emails ahead, so they arrive on time with the app closed.
  let planned: Awaited<ReturnType<typeof planEmails>> | { error: string };
  try {
    planned = await planEmails(db, now);
  } catch (e) {
    planned = { error: e instanceof Error ? e.message : String(e) };
    console.error("[tick] planning emails failed", e);
  }

  return { fired: fired.length, digest, emails, planned, at: nowIso };
}

/**
 * Sends every queued reminder email. A tick claims an email by moving it to "sending" with a
 * timestamp, using a conditional UPDATE, so a second tick running at the same time (or a moment
 * later, while the first send is still in flight) skips it. A claim older than SEND_LEASE_MS is
 * treated as abandoned (the function crashed mid-send) and can be claimed again.
 */
async function deliverQueuedEmails(db: DB, to: string, now: Date) {
  const nowIso = now.toISOString();
  const since = new Date(now.getTime() - EMAIL_RETRY_WINDOW_MS).toISOString();
  const retryBefore = new Date(now.getTime() - RETRY_GAP_MS).toISOString();
  const leaseBefore = new Date(now.getTime() - SEND_LEASE_MS).toISOString();
  const n = s.notifications;
  const claimable = or(
    and(eq(n.emailStatus, "pending"), or(isNull(n.emailLastTryAt), lte(n.emailLastTryAt, retryBefore))),
    and(eq(n.emailStatus, "sending"), lte(n.emailLastTryAt, leaseBefore)),
  );
  const queue = await db
    .select()
    .from(n)
    .where(and(gte(n.createdAt, since), claimable))
    .orderBy(n.createdAt)
    .limit(25);
  let sent = 0;
  let failed = 0;
  for (const row of queue) {
    const [claim] = await db
      .update(n)
      .set({ emailStatus: "sending", emailAttempts: sql`${n.emailAttempts} + 1`, emailLastTryAt: nowIso })
      .where(and(eq(n.id, row.id), claimable))
      .returning({ attempts: n.emailAttempts });
    if (!claim) continue;
    let error: string | null = null;
    try {
      const ok = await sendMail({
        to,
        subject: row.title,
        heading: row.title,
        lines: [row.body].filter(Boolean),
        cta: row.href ? { label: "Open Lifeboard", href: row.href } : undefined,
      });
      if (!ok) error = "No email provider is configured. Set RESEND_API_KEY, or SMTP_HOST, SMTP_USER and SMTP_PASS.";
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      console.error("[tick] email failed", row.id, error);
    }
    if (!error) {
      sent++;
      await db.update(n).set({ emailStatus: "sent", emailed: true, emailError: null }).where(eq(n.id, row.id));
    } else {
      const giveUp = claim.attempts >= MAX_EMAIL_ATTEMPTS;
      if (giveUp) failed++;
      await db.update(n).set({ emailStatus: giveUp ? "failed" : "pending", emailError: error.slice(0, 500) }).where(eq(n.id, row.id));
    }
  }
  // Anything not delivered within the retry window has missed its moment.
  await db
    .update(n)
    .set({ emailStatus: "failed", emailError: sql`coalesce(${n.emailError}, 'Not delivered within 6 hours')` })
    .where(and(inArray(n.emailStatus, ["pending", "sending"]), lte(n.createdAt, since)));
  return { sent, failed };
}

async function sendDigest(db: DB, settings: s.Settings, date: string) {
  const to = reminderRecipient(settings);
  if (!settings.emailEnabled || !to) return;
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
    await sendMail({ to, subject: `Your day · ${date}`, heading: `Good morning${settings.name ? `, ${settings.name}` : ""}`, lines, cta: { label: "Open today", href: "/" } });
  } catch (e) {
    console.error("[digest] email failed", e);
  }
  await db.insert(s.notifications).values({ id: crypto.randomUUID(), title: "Morning digest", body: lines.join(" "), kind: "digest", href: "/" });
}
