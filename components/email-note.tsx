"use client";
import Link from "next/link";
import clsx from "clsx";
import useSWR from "swr";
import { Mail, AlertTriangle, CheckCircle2, Clock, XCircle } from "lucide-react";
import { useStore } from "@/lib/client/store";
import type { Notification } from "@/lib/db/schema";

/** Is every reminder going to be emailed right now? Returns the address, or why not. */
export function useEmailDelivery() {
  const { data } = useStore();
  if (!data) return { ready: false, to: "", reason: "" };
  const to = data.settings.email;
  if (!data.env.email) return { ready: false, to, reason: "No email provider is set up yet (RESEND_API_KEY or SMTP in Vercel)." };
  if (!to) return { ready: false, to, reason: "Add the address to send reminders to in Settings." };
  if (!data.settings.emailEnabled) return { ready: false, to, reason: "Email reminders are turned off in Settings." };
  return { ready: true, to, reason: "" };
}

/** One-line note in editors: every reminder is emailed, so there is no per-item switch. */
export function EmailNote({ className }: { className?: string }) {
  const e = useEmailDelivery();
  return (
    <p className={clsx("flex items-start gap-2 text-xs", e.ready ? "muted" : "text-warn", className)}>
      {e.ready ? <Mail size={14} className="shrink-0 mt-px" /> : <AlertTriangle size={14} className="shrink-0 mt-px" />}
      <span>
        {e.ready ? <>This reminder is also emailed to <b className="text-ink-2 font-medium">{e.to}</b>.</> : <>Email: {e.reason} <Link href="/settings" className="underline underline-offset-2">Settings</Link></>}
      </span>
    </p>
  );
}

const fetcher = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : []));

const STATUS = {
  sent: { icon: CheckCircle2, label: "Sent", cls: "text-success" },
  pending: { icon: Clock, label: "Retrying", cls: "text-warn" },
  sending: { icon: Clock, label: "Sending", cls: "text-warn" },
  failed: { icon: XCircle, label: "Failed", cls: "text-danger" },
} as const;

/** The latest reminder emails and whether each one was delivered. */
export function EmailLog() {
  const { data: items } = useSWR<Notification[]>("/api/notifications", fetcher, { refreshInterval: 60000 });
  const rows = (items ?? []).filter((n) => n.emailStatus !== "none").slice(0, 8);
  if (!items) return <div className="skeleton h-24" />;
  if (!rows.length) return <p className="text-sm muted px-3">No reminder emails yet. Each reminder that fires shows up here with its delivery status.</p>;
  return (
    <ul>
      {rows.map((n) => {
        const st = STATUS[n.emailStatus as keyof typeof STATUS];
        const Icon = st.icon;
        return (
          <li key={n.id} className="flex items-center gap-3 px-3 py-2" title={n.emailError ?? undefined}>
            <Icon size={15} className={clsx("shrink-0", st.cls)} aria-hidden />
            <span className="flex-1 min-w-0">
              <span className="block text-sm truncate">{n.title}</span>
              {n.emailStatus !== "sent" && n.emailError && <span className="block text-xs text-danger truncate">{n.emailError}</span>}
            </span>
            <span className="text-xs num muted shrink-0">
              {n.emailStatus === "pending" && n.emailAttempts === 0 ? "Queued" : st.label}{n.emailAttempts > 1 ? ` · ${n.emailAttempts} tries` : ""} · {new Date(n.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
