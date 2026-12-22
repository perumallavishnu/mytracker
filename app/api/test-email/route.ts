import { getDb } from "@/lib/db";
import { ensureSettings } from "@/lib/server/seed";
import { sendMail, emailProvider } from "@/lib/server/email";
import { json } from "@/lib/server/http";
import { reminderRecipient } from "@/lib/server/engine";

export async function POST() {
  const db = await getDb();
  const settings = await ensureSettings(db);
  if (!emailProvider()) return json({ error: "No email provider set. Add RESEND_API_KEY or SMTP_* variables in Vercel." }, 400);
  const to = reminderRecipient(settings);
  if (!to) return json({ error: "Add your email address first." }, 400);
  try {
    await sendMail({ to, subject: "Lifeboard test email", heading: "Reminders are wired up", lines: ["If you can read this, email reminders will reach you."], cta: { label: "Open Lifeboard", href: "/" } });
    return json({ ok: true, to });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Sending failed" }, 502);
  }
}
