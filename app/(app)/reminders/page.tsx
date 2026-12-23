"use client";
import { useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import { Plus, Mail, MonitorSmartphone, Pencil, BellRing, ListTodo, CheckCircle2, AlertTriangle } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { isoToLocalDate, today as todayStr } from "@/lib/time";
import { Card, PageHeader, Sheet, Field, Seg, Empty } from "@/components/ui";
import type { Reminder } from "@/lib/db/schema";
import { EmailNote, EmailLog, useEmailDelivery } from "@/components/email-note";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const REPEAT: Record<Reminder["repeat"], string> = { once: "Once", daily: "Every day", weekdays: "Weekdays", weekly: "Weekly", hourly: "Hourly" };

function describe(r: Reminder) {
  if (r.repeat === "once") return `${r.onDate ?? "—"} at ${r.time}`;
  if (r.repeat === "weekly") return `${r.days.map((d) => DOW[d]).join(", ")} at ${r.time}`;
  if (r.repeat === "hourly") return `Every hour ${r.time}–${r.untilTime ?? "22:00"}`;
  return `${REPEAT[r.repeat]} at ${r.time}`;
}

export default function RemindersPage() {
  const { data } = useStore();
  const [edit, setEdit] = useState<Reminder | "new" | null>(null);
  const mail = useEmailDelivery();
  if (!data) return <div className="skeleton h-96" />;
  const today = todayStr();
  const perm = typeof Notification !== "undefined" ? Notification.permission : "unsupported";
  const taskRems = data.tasks.filter((t) => t.status !== "done" && t.dueAt && t.remindBeforeMin != null).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
  const habitRems = data.habits.filter((h) => !h.archived && h.reminderTime).sort((a, b) => a.reminderTime!.localeCompare(b.reminderTime!));
  const emailReady = mail.ready;

  return (
    <>
      <PageHeader title="Reminders" figure="router" sub="Every reminder is emailed and shown as a desktop notification. Task and habit reminders are set on the task or habit itself." actions={<button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New reminder</button>} />

      <div className="grid md:grid-cols-3 gap-4 mb-4">
        <StatusCard ok={!!emailReady} title="Email" body={emailReady ? `Every reminder is emailed to ${mail.to} via ${data.env.email === "resend" ? "Resend" : "SMTP"}` : mail.reason} href="/settings" />
        <StatusCard ok={perm === "granted"} title="Desktop notifications" body={perm === "granted" ? "On for this browser" : perm === "denied" ? "Blocked. Allow notifications for this site in browser settings." : "Not turned on yet"} action={perm === "default" ? () => Notification.requestPermission().then(() => location.reload()) : undefined} />
        <StatusCard ok={data.env.cron} title="Background schedule" body={data.env.cron ? "CRON_SECRET is set. With the GitHub Actions workflow (or cron-job.org) calling the scheduler every 5 minutes, reminders fire with the app closed." : "Reminders fire while a Lifeboard tab is open. Add CRON_SECRET and the GitHub Actions secrets to cover the rest."} href="/settings#delivery" />
      </div>

      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7" title="Scheduled reminders" bodyClass="px-2">
          {data.reminders.length === 0 ? (
            <Empty figure="router" title="No reminders" body="Try: “Stand up and stretch” hourly 10:30–17:30, or a weekly review on Sunday evening." action={<button className="btn btn-primary" onClick={() => setEdit("new")}>Add a reminder</button>} />
          ) : (
            <ul>
              {data.reminders.map((r) => (
                <li key={r.id} className={clsx("flex items-center gap-3 px-3 py-3 rounded-xl row-hover", !r.active && "opacity-55")}>
                  <span className="grid place-items-center size-9 rounded-xl bg-accent-soft text-accent shrink-0"><BellRing size={16} /></span>
                  <button className="flex-1 min-w-0 text-left cursor-pointer" onClick={() => setEdit(r)}>
                    <span className="block text-sm font-medium truncate">{r.title}</span>
                    <span className="block text-xs faint">{describe(r)}{r.active && r.nextAt ? ` · next ${new Date(r.nextAt).toLocaleString(undefined, { weekday: isoToLocalDate(r.nextAt) === today ? undefined : "short", hour: "2-digit", minute: "2-digit" })}` : ""}</span>
                  </button>
                  <span className="flex gap-1 faint" aria-label={`${emailReady ? "Email" : ""} ${r.browser ? "Desktop" : ""}`}>
                    {emailReady && <Mail size={14} />}{r.browser && <MonitorSmartphone size={14} />}
                  </span>
                  <label className="relative inline-flex cursor-pointer" title={r.active ? "On" : "Off"}>
                    <input type="checkbox" className="peer sr-only" checked={r.active} onChange={(e) => db.update("reminders", r.id, { active: e.target.checked })} aria-label={`${r.title} on`} />
                    <span className="w-10 h-6 rounded-full bg-surface-3 peer-checked:bg-accent transition-colors" />
                    <span className="absolute top-1 left-1 size-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
                  </label>
                  <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Edit ${r.title}`} onClick={() => setEdit(r)}><Pencil size={14} /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="lg:col-span-5 space-y-4">
          <Card title="Task reminders" action={<Link href="/tasks" className="btn btn-ghost btn-sm">Tasks</Link>} bodyClass="px-2">
            {taskRems.length === 0 ? <p className="text-sm muted px-3">Give a task a due time and a reminder to see it here.</p> : taskRems.map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-3 py-2">
                <ListTodo size={15} className="faint shrink-0" />
                <span className="flex-1 text-sm truncate">{t.title}</span>
                <span className="text-xs num muted">{t.remindedAt ? "sent" : new Date(new Date(t.dueAt!).getTime() - (t.remindBeforeMin ?? 0) * 60000).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}</span>
                {emailReady && <Mail size={13} className="faint" aria-label="Emailed" />}
              </div>
            ))}
          </Card>
          <Card title="Habit reminders" action={<Link href="/habits" className="btn btn-ghost btn-sm">Habits</Link>} bodyClass="px-2">
            {habitRems.length === 0 ? <p className="text-sm muted px-3">Set a reminder time on a habit; it only fires if the habit isn&apos;t done yet.</p> : habitRems.map((h) => (
              <div key={h.id} className="flex items-center gap-3 px-3 py-2">
                <CheckCircle2 size={15} className="faint shrink-0" />
                <span className="flex-1 text-sm truncate">{h.name}</span>
                <span className="text-xs num muted">{h.reminderTime}</span>
                {emailReady && <Mail size={13} className="faint" aria-label="Emailed" />}
              </div>
            ))}
          </Card>
          <Card title="Recent reminder emails" action={<Link href="/settings#delivery" className="btn btn-ghost btn-sm">Delivery</Link>} bodyClass="px-2">
            <EmailLog />
          </Card>
        </div>
      </div>
      <ReminderEditor reminder={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function StatusCard({ ok, title, body, href, action }: { ok: boolean; title: string; body: string; href?: string; action?: () => void }) {
  const inner = (
    <div className="flex items-start gap-3">
      <span className={clsx("grid place-items-center size-9 rounded-xl shrink-0", ok ? "text-success" : "text-warn")} style={{ background: `color-mix(in srgb, ${ok ? "var(--success)" : "var(--warn)"} 14%, transparent)` }}>{ok ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs muted mt-0.5">{body}</span></span>
    </div>
  );
  if (action) return <button onClick={action} className="card p-4 text-left hover:border-line-strong transition-colors cursor-pointer">{inner}</button>;
  if (href) return <Link href={href} className="card p-4 hover:border-line-strong transition-colors">{inner}</Link>;
  return <div className="card p-4">{inner}</div>;
}

function ReminderEditor({ reminder, onClose }: { reminder: Reminder | "new" | null; onClose: () => void }) {
  const blank: Reminder = { id: "", title: "", body: "", repeat: "daily", time: "09:00", days: [1], onDate: todayStr(), untilTime: "18:00", email: true, browser: true, active: true, nextAt: null, lastSentAt: null, href: null, createdAt: new Date().toISOString() };
  const [f, setF] = useState<Reminder>(blank);
  const [key, setKey] = useState<string | null>(null);
  const cur = reminder === "new" ? "new" : reminder?.id ?? null;
  if (reminder && key !== cur) { setKey(cur); setF(reminder === "new" ? blank : { ...reminder }); }
  if (!reminder && key !== null) setKey(null);
  const set = <K extends keyof Reminder>(k: K, v: Reminder[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    if (!f.title.trim()) return;
    const body = { title: f.title.trim(), body: f.body, repeat: f.repeat, time: f.time, days: f.days, onDate: f.onDate, untilTime: f.untilTime, email: true, browser: f.browser, active: true, href: f.href };
    if (reminder === "new") db.create("reminders", { ...f, ...body, id: uid() });
    else db.update("reminders", f.id, body);
    onClose();
  };
  return (
    <Sheet open={reminder != null} onClose={onClose} title={reminder === "new" ? "New reminder" : "Edit reminder"} footer={<>
      {reminder !== "new" && reminder && <button className="btn btn-ghost btn-danger mr-auto" onClick={() => { db.remove("reminders", f.id); onClose(); }}>Delete</button>}
      <button className="btn btn-primary" onClick={save} disabled={!f.title.trim()}>Save</button>
    </>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Remind me to"><input className="input" autoFocus value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Take a walk after lunch" /></Field>
        <Field label="Details (optional)"><input className="input" value={f.body} onChange={(e) => set("body", e.target.value)} /></Field>
        <div className="field"><span className="label">Repeat</span><Seg value={f.repeat} onChange={(v) => set("repeat", v)} label="Repeat" options={(Object.keys(REPEAT) as Reminder["repeat"][]).map((k) => ({ value: k, label: REPEAT[k] }))} /></div>
        <div className="grid grid-cols-2 gap-3">
          {f.repeat === "once" && <Field label="Date"><input className="input num" type="date" value={f.onDate ?? ""} onChange={(e) => set("onDate", e.target.value)} /></Field>}
          <Field label={f.repeat === "hourly" ? "From" : "Time"}><input className="input num" type="time" value={f.time} onChange={(e) => set("time", e.target.value)} /></Field>
          {f.repeat === "hourly" && <Field label="Until"><input className="input num" type="time" value={f.untilTime ?? ""} onChange={(e) => set("untilTime", e.target.value)} /></Field>}
        </div>
        {f.repeat === "weekly" && (
          <div className="flex gap-1.5">
            {DOW.map((d, i) => <button key={d} type="button" aria-pressed={f.days.includes(i)} onClick={() => set("days", f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i].sort())} className={clsx("h-9 px-3 rounded-lg text-sm font-medium cursor-pointer", f.days.includes(i) ? "bg-accent text-on-accent" : "bg-surface-3 text-ink-2")}>{d}</button>)}
          </div>
        )}
        <div className="flex gap-6">
          <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={f.browser} onChange={(e) => set("browser", e.target.checked)} /><MonitorSmartphone size={15} /> In-app & desktop</label>
        </div>
        <EmailNote />
        <Field label="Open this page when clicked (optional)">
          <select className="input" value={f.href ?? ""} onChange={(e) => set("href", e.target.value || null)}>
            <option value="">—</option>
            {["/", "/habits", "/tasks", "/focus", "/study", "/goals", "/health", "/board", "/playbook"].map((h) => <option key={h} value={h}>{h === "/" ? "Today" : h.slice(1)}</option>)}
          </select>
        </Field>
      </form>
    </Sheet>
  );
}
