import { desc, eq, ne } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { emailProvider } from "@/lib/server/email";
import { json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** "deepikapotnuru1@gmail.com" → "de***@gmail.com" */
const maskEmail = (e: string) => (e.includes("@") ? `${e.slice(0, 2)}***@${e.split("@")[1]}` : e ? "set" : "");

/**
 * Public setup check: open /api/health in a browser to see why reminders or emails aren't working.
 * Reports only yes/no facts and masked values, never secrets. It does not create or change data.
 */
export async function GET() {
  const checks: Record<string, unknown> = {};
  const problems: string[] = [];

  const url = process.env.DATABASE_URL;
  const dbHost = url ? (() => { try { return new URL(url).hostname.split(".")[0]; } catch { return "unparseable"; } })() : null;
  checks.database = { configured: Boolean(url), endpoint: dbHost };
  if (!url) problems.push("DATABASE_URL is not set in Vercel, so the app has no database. Add it and redeploy.");

  const provider = emailProvider();
  checks.emailProvider = provider ?? "none";
  if (!provider) problems.push("No email provider: set RESEND_API_KEY, or SMTP_HOST + SMTP_USER + SMTP_PASS, in Vercel and redeploy.");
  if (provider === "smtp") checks.smtp = { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), user: maskEmail(process.env.SMTP_USER ?? ""), passwordSet: Boolean(process.env.SMTP_PASS) };
  if (provider === "smtp" && !process.env.SMTP_PASS) problems.push("SMTP_PASS is empty. For Gmail use a 16-character App Password.");

  checks.cronSecret = Boolean(process.env.CRON_SECRET);
  if (!process.env.CRON_SECRET) problems.push("CRON_SECRET is not set, so the GitHub Actions / cron-job.org schedule cannot run reminders while the app is closed.");
  checks.appUrl = process.env.APP_URL ?? null;
  checks.signInRequired = Boolean(process.env.APP_PASSWORD);

  if (url) {
    try {
      const db = await getDb();
      const [settings] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
      const recipient = settings?.email || process.env.REMINDER_EMAIL || "";
      checks.app = settings
        ? { initialised: true, timezone: settings.timezone, emailEnabled: settings.emailEnabled, sendsTo: maskEmail(recipient) }
        : { initialised: false, sendsTo: maskEmail(recipient) };
      if (!settings) problems.push("The database is empty: sign in to the app once so it creates its settings and starter data.");
      else if (!settings.emailEnabled) problems.push("Email reminders are switched off in Settings.");
      if (!recipient) problems.push("No recipient: set REMINDER_EMAIL in Vercel or the address in Settings.");
      const last = await db
        .select({ at: s.notifications.createdAt, status: s.notifications.emailStatus, tries: s.notifications.emailAttempts, error: s.notifications.emailError })
        .from(s.notifications)
        .where(ne(s.notifications.emailStatus, "none"))
        .orderBy(desc(s.notifications.createdAt))
        .limit(5);
      checks.recentEmails = last;
      const failed = last.find((e) => e.status === "failed" || (e.status === "pending" && e.error));
      if (failed?.error) problems.push(`Last email error: ${failed.error}`);
      checks.databaseReachable = true;
    } catch (e) {
      checks.databaseReachable = false;
      problems.push(`Database error: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`);
    }
  }

  return json({ ok: problems.length === 0, problems, checks, at: new Date().toISOString() });
}
