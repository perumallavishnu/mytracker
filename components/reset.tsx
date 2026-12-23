"use client";
import { useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { FileSpreadsheet, RotateCcw, Check, Loader2, AlertTriangle, Download } from "lucide-react";
import { Sheet } from "./ui";
import { clearStoreSnapshot } from "@/lib/client/store";

type Step = { label: string; state: "doing" | "done" | "error" };

/** Shows each step of a long action as it happens. */
function Steps({ steps }: { steps: Step[] }) {
  if (!steps.length) return null;
  return (
    <ol className="space-y-1.5 mt-4" aria-live="polite">
      {steps.map((s, i) => (
        <li key={i} className="flex items-center gap-2 text-sm">
          {s.state === "doing" ? <Loader2 size={14} className="animate-spin text-accent" /> : s.state === "done" ? <Check size={14} className="text-success" /> : <AlertTriangle size={14} className="text-danger" />}
          <span className={s.state === "doing" ? "text-ink" : "muted"}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function useSteps() {
  const [steps, setSteps] = useState<Step[]>([]);
  const push = (label: string) => setSteps((x) => [...x.map((s) => (s.state === "doing" ? { ...s, state: "done" as const } : s)), { label, state: "doing" }]);
  const finish = (ok = true) => setSteps((x) => x.map((s) => (s.state === "doing" ? { ...s, state: ok ? ("done" as const) : ("error" as const) } : s)));
  return { steps, push, finish, clear: () => setSteps([]) };
}

/** Export button: Excel dashboard + a high-resolution PNG of each vision board. */
export function ExportButton() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const id = toast.loading("Preparing your export…");
    try {
      const { exportAll } = await import("@/lib/client/export");
      const files = await exportAll((step) => toast.loading(step + "…", { id }));
      toast.success("Export downloaded", { id, description: files.join(" · ") });
    } catch (e) {
      toast.error("Export failed", { id, description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="btn" onClick={run} disabled={busy}>
      {busy ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />} Export to Excel + board image
    </button>
  );
}

/** Reset everything, optionally exporting first. */
export function ResetButton() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"export" | "skip">("export");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const { steps, push, finish, clear } = useSteps();

  const close = () => {
    if (busy) return;
    setOpen(false);
    setTyped("");
    setExportFailed(false);
    clear();
  };

  const run = async (withExport: boolean) => {
    setBusy(true);
    setExportFailed(false);
    clear();
    try {
      const mod = await import("@/lib/client/export");
      if (withExport) {
        try {
          await mod.exportAll(push);
          push("Export downloaded");
        } catch (e) {
          finish(false);
          setExportFailed(true);
          toast.error("Export failed, so nothing was reset", { description: e instanceof Error ? e.message : undefined });
          return;
        }
      }
      push("Deleting all progress");
      await mod.resetAll();
      push("Clearing this device's saved copy");
      clearStoreSnapshot();
      for (const k of ["lb.board.last", "lb.timer.v1"]) {
        try { localStorage.removeItem(k); } catch {}
      }
      finish(true);
      toast.success("Everything has been reset", { description: "A fresh start. Your settings and theme are kept." });
      setTimeout(() => (location.href = "/"), 900);
    } catch (e) {
      finish(false);
      toast.error("Reset failed. Nothing was deleted.", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const ready = typed.trim().toUpperCase() === "RESET";
  return (
    <>
      <button className="btn btn-danger" onClick={() => setOpen(true)}><RotateCcw size={15} /> Reset all progress</button>
      <Sheet open={open} onClose={close} title="Reset all progress" footer={<>
        <button className="btn btn-ghost" onClick={close} disabled={busy}>Cancel</button>
        {exportFailed && <button className="btn" onClick={() => run(false)} disabled={busy || !ready}>Reset without exporting</button>}
        <button className="btn border-transparent" style={{ background: "var(--danger)", color: "var(--surface)" }} onClick={() => run(mode === "export")} disabled={busy || !ready}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : mode === "export" ? <Download size={15} /> : <RotateCcw size={15} />}
          {mode === "export" ? "Export, then reset" : "Reset now"}
        </button>
      </>}>
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface-2 p-3.5 text-sm">
            <p className="font-semibold text-ink">This deletes</p>
            <p className="muted mt-1">Habits and every check-in, tasks, focus sessions, study tracks and topics, goals and milestones, health logs, reminders and their history, weekly reviews, and your vision boards with their images. It can&apos;t be undone.</p>
            <p className="font-semibold text-ink mt-3">This keeps</p>
            <p className="muted mt-1">Your name, reminder email, timezone, theme, daily targets and passcode.</p>
          </div>

          <div role="radiogroup" aria-label="Before resetting" className="grid gap-2">
            {([
              ["export", "Export first (recommended)", "Downloads an Excel dashboard of everything, plus a high-resolution image of each vision board, then resets."],
              ["skip", "Reset without exporting", "Deletes everything straight away. Nothing is downloaded."],
            ] as const).map(([v, title, body]) => (
              <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)} disabled={busy}
                className={clsx("text-left p-3 rounded-xl border cursor-pointer transition-colors", mode === v ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong")}>
                <span className="flex items-center gap-2 text-sm font-semibold"><span className={clsx("size-4 rounded-full border-2 grid place-items-center", mode === v ? "border-accent" : "border-line-strong")}>{mode === v && <span className="size-2 rounded-full bg-accent" />}</span>{title}</span>
                <span className="block text-xs muted mt-1 pl-6">{body}</span>
              </button>
            ))}
          </div>

          <label className="field">
            <span className="label">Type <b className="text-ink">RESET</b> to confirm</span>
            <input className="input num" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET" autoComplete="off" disabled={busy} />
          </label>
          <Steps steps={steps} />
        </div>
      </Sheet>
    </>
  );
}
