"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Lock, ArrowRight } from "lucide-react";
import { Figure } from "@/components/ui";
import { Logo } from "@/components/shell";

function LoginForm() {
  const params = useSearchParams();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (res.ok) {
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } else {
      setErr((await res.json().catch(() => ({}))).error ?? "Sign-in failed");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="w-full max-w-sm">
      <label className="field">
        <span className="label">Passcode</span>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 faint" aria-hidden />
          <input className="input pl-9" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!err} aria-describedby={err ? "err" : undefined} />
        </div>
      </label>
      {err && <p id="err" className="text-sm text-danger mt-2" role="alert">{err}</p>}
      <button className="btn btn-primary w-full mt-4 h-11" disabled={busy || !pw}>
        {busy ? "Unlocking…" : "Unlock"} <ArrowRight size={16} />
      </button>
    </form>
  );
}

export default function Login() {
  return (
    <main className="min-h-dvh grid lg:grid-cols-2">
      <section className="flex flex-col justify-center px-8 sm:px-16 py-12 gap-8">
        <div className="flex items-center gap-2.5"><Logo /><span className="font-semibold text-lg">Lifeboard</span></div>
        <div>
          <h1 className="text-3xl font-semibold leading-tight">Welcome back.</h1>
          <p className="muted mt-2 max-w-sm">Your habits, tasks, study plan and goals are where you left them.</p>
        </div>
        <Suspense><LoginForm /></Suspense>
      </section>
      <section className="hidden lg:grid place-items-center bg-bg-2 border-l border-line" style={{ ["--hairline-plate" as string]: "var(--bg-2)" }}>
        <div className="w-[min(520px,80%)]"><Figure name="vault" label="A vault door that opens on the right combination" intensity={0.7} play /></div>
      </section>
    </main>
  );
}
