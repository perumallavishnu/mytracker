"use client";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Send, Download, LogOut, Check } from "lucide-react";
import { useStore, db, send, clearStoreSnapshot } from "@/lib/client/store";
import { Card, PageHeader, Field } from "@/components/ui";
import { ExportButton, ResetButton } from "@/components/reset";
import clsx from "clsx";
import { useTheme, ThemeSwatch } from "@/components/shell";
import { THEMES } from "@/lib/client/themes";
import type { Settings, Targets } from "@/lib/db/schema";

const TARGETS: { key: keyof Targets; label: string; step: number; unit: string }[] = [
  { key: "sleepHours", label: "Sleep per night", step: 0.5, unit: "h" },
  { key: "waterMl", label: "Water per day", step: 250, unit: "ml" },
  { key: "steps", label: "Steps per day", step: 500, unit: "" },
  { key: "workoutMinWeek", label: "Exercise per week", step: 10, unit: "min" },
  { key: "studyHoursWeek", label: "Study per week", step: 0.5, unit: "h" },
  { key: "focusMinDay", label: "Focus per workday", step: 15, unit: "min" },
  { key: "proteinG", label: "Protein per day", step: 5, unit: "g" },
];

export default function SettingsPage() {
  const { data } = useStore();
  const { theme, set: setTheme } = useTheme();
  const [f, setF] = useState<Settings | null>(null);
  const [testing, setTesting] = useState(false);
  const zones = useMemo(() => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"]), []);
  useEffect(() => {
    if (data && !f) setF(data.settings);
  }, [data, f]);
  if (!data || !f) return <div className="skeleton h-96" />;
  const changed = JSON.stringify(f) !== JSON.stringify(data.settings);
  const save = async () => {
    const { id, updatedAt, lastDigestDate, ...patch } = f; // eslint-disable-line @typescript-eslint/no-unused-vars
    await db.settings(patch);
    toast.success("Settings saved");
  };
  const testEmail = async () => {
    setTesting(true);
    try {
      if (changed) await save();
      const r = (await send("POST", "/api/test-email")) as { to?: string };
      toast.success(`Test email sent to ${r.to ?? f.email}`, { description: "Check the inbox and the spam folder." });
    } catch (e) {
      toast.error("Test email failed", { description: e instanceof Error ? e.message : undefined });
    }
    setTesting(false);
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lifeboard-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <>
      <PageHeader title="Settings" figure="cabinet" sub="Profile, reminders, targets and delivery." actions={<button className="btn btn-primary" disabled={!changed} onClick={save}><Check size={16} /> Save changes</button>} />
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Profile">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Your name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Used in greetings" /></Field>
            <Field label="Send reminders to"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@example.com" /></Field>
            <Field label="Time zone" hint={f.timezone !== browserTz ? `This browser is in ${browserTz}` : "Matches this browser"} className="sm:col-span-2">
              <div className="flex gap-2">
                <select className="input" value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select>
                {f.timezone !== browserTz && <button className="btn" onClick={() => setF({ ...f, timezone: browserTz })}>Use {browserTz}</button>}
              </div>
            </Field>
            <div className="field sm:col-span-2">
              <span className="label" id="theme-label">Theme</span>
              <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {THEMES.map((t) => (
                  <button key={t.id} type="button" role="radio" aria-checked={theme.id === t.id} onClick={() => setTheme(t.id)}
                    className={clsx("flex items-center gap-3 p-2.5 rounded-xl border text-left cursor-pointer transition-colors", theme.id === t.id ? "border-accent bg-accent-soft" : "border-line bg-surface-2 hover:border-line-strong")}>
                    <ThemeSwatch id={t.id} size={38} />
                    <span className="min-w-0"><span className="block text-sm font-semibold truncate">{t.name}</span><span className="block text-xs muted truncate">{t.blurb}</span></span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Email reminders" id="delivery">
          <div className="space-y-4">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span><span className="block text-sm font-medium">Email every reminder</span><span className="block text-xs muted">Scheduled reminders, task reminders and habit reminders. Failed sends are retried up to 5 times.</span></span>
              <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={f.emailEnabled} onChange={(e) => setF({ ...f, emailEnabled: e.target.checked })} />
            </label>
            <div className="flex items-end gap-4">
              <label className="flex items-center gap-3 cursor-pointer flex-1">
                <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={f.digestEnabled} onChange={(e) => setF({ ...f, digestEnabled: e.target.checked })} />
                <span><span className="block text-sm font-medium">Morning digest</span><span className="block text-xs muted">Today&apos;s habits, due tasks, and yesterday&apos;s numbers.</span></span>
              </label>
              <input className="input num !w-28" type="time" value={f.digestTime} onChange={(e) => setF({ ...f, digestTime: e.target.value })} aria-label="Digest time" disabled={!f.digestEnabled} />
            </div>
            <div className="rounded-xl bg-surface-2 p-3 text-sm flex items-center justify-between gap-3">
              <span>Provider: <b>{data.env.email === "resend" ? "Resend" : data.env.email === "smtp" ? "SMTP" : "not configured"}</b></span>
              <button className="btn btn-sm" onClick={testEmail} disabled={testing || !f.email || !data.env.email}><Send size={14} /> {testing ? "Sending…" : "Send test email"}</button>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">How delivery is set up (free)</summary>
              <ol className="list-decimal pl-5 mt-2 space-y-2 muted">
                <li><b className="text-ink">Email</b>: in Vercel → Settings → Environment Variables add either <code className="num text-xs">RESEND_API_KEY</code> (Resend free tier: 3,000 emails a month) or Gmail SMTP: <code className="num text-xs">SMTP_HOST=smtp.gmail.com</code>, <code className="num text-xs">SMTP_PORT=465</code>, <code className="num text-xs">SMTP_USER</code>, <code className="num text-xs">SMTP_PASS</code> (a Google app password).</li>
                <li><b className="text-ink">Schedule</b>: Vercel&apos;s free cron runs once a day (the digest). For reminders on time with the app closed, add <code className="num text-xs">CRON_SECRET</code>, then either add the GitHub repository secrets <code className="num text-xs">APP_URL</code> and <code className="num text-xs">CRON_SECRET</code> (the included workflow calls the scheduler every 5 minutes), or create a free job at cron-job.org every 5 minutes calling:<br /><code className="num text-xs break-all text-ink">{origin}/api/cron/tick?secret=YOUR_CRON_SECRET</code></li>
                <li><b className="text-ink">While a tab is open</b>, Lifeboard runs the scheduler itself every minute. Nothing to set up.</li>
              </ol>
            </details>
          </div>
        </Card>

        <Card title="Daily targets" className="lg:col-span-2">
          <p className="text-sm muted mb-4">These drive the progress rings and the life-balance wheel. Defaults follow common guidance: 7–9 h sleep for adults, 150 min of moderate exercise a week, and a protein target near 1.2–1.6 g per kg of body weight for active people.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TARGETS.map((t) => (
              <Field key={t.key} label={`${t.label}${t.unit ? ` (${t.unit})` : ""}`}>
                <input className="input num" type="number" step={t.step} min={0} value={f.targets[t.key]} onChange={(e) => setF({ ...f, targets: { ...f.targets, [t.key]: Number(e.target.value) || 0 } })} />
              </Field>
            ))}
          </div>
        </Card>

        <Card title="Your data" className="lg:col-span-2">
          <p className="text-sm muted mb-4">Export an Excel dashboard of everything you have tracked (a summary sheet, then one sheet per section) with a high-resolution image of each vision board. Reset clears all progress for a fresh start, with or without exporting first.</p>
          <div className="flex flex-wrap gap-2">
            <ExportButton />
            <button className="btn btn-ghost" onClick={exportData}><Download size={15} /> Raw backup (JSON)</button>
            <ResetButton />
            {data.env.auth && <button className="btn btn-ghost" onClick={async () => { clearStoreSnapshot(); await fetch("/api/auth/logout", { method: "POST" }); location.href = "/login"; }}><LogOut size={15} /> Sign out</button>}
          </div>
          {!data.env.auth && <p className="text-xs text-warn mt-3">No passcode set. Add <code className="num">APP_PASSWORD</code> in Vercel before sharing the URL. Anyone with the link could open this board.</p>}
        </Card>
      </div>
    </>
  );
}
