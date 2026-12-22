"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Area } from "@/lib/db/schema";
import { db, uid } from "@/lib/client/store";
import { today } from "@/lib/time";

export type TimerMode = "pomodoro" | "countdown" | "stopwatch";
type Phase = "focus" | "break";

export type TimerState = {
  status: "idle" | "running" | "paused";
  mode: TimerMode;
  phase: Phase;
  label: string;
  area: Area;
  taskId?: string | null;
  trackId?: string | null;
  durationSec: number;
  breakSec: number;
  startedAt: number;
  runStartedAt: number | null;
  elapsedMs: number;
  rounds: number;
};

export type StartOpts = { mode?: TimerMode; minutes?: number; breakMinutes?: number; label?: string; area?: Area; taskId?: string | null; trackId?: string | null };

const IDLE: TimerState = { status: "idle", mode: "pomodoro", phase: "focus", label: "", area: "work", durationSec: 25 * 60, breakSec: 5 * 60, startedAt: 0, runStartedAt: null, elapsedMs: 0, rounds: 0 };
const KEY = "lb.timer.v1";

type Ctx = {
  t: TimerState;
  elapsed: number; // ms
  remaining: number; // ms (countdown modes)
  start(o: StartOpts): void;
  pause(): void;
  resume(): void;
  stop(save?: boolean): void;
  finishNow(): void;
};
const TimerCtx = createContext<Ctx | null>(null);
export const useTimer = () => {
  const c = useContext(TimerCtx);
  if (!c) throw new Error("useTimer outside provider");
  return c;
};

export function chime() {
  try {
    const ac = new AudioContext();
    const notes = [659.25, 880, 1318.5];
    notes.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t0 = ac.currentTime + i * 0.16;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + 1);
    });
    setTimeout(() => ac.close(), 2000);
  } catch {}
}

export function notify(title: string, body?: string, href?: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, icon: "/icon.svg", tag: title });
    n.onclick = () => {
      window.focus();
      if (href) window.location.href = href;
    };
  } catch {}
}

export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
};

export function TimerProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<TimerState>(IDLE);
  const [now, setNow] = useState(() => Date.now());
  // Only persist after the saved state has been restored, so the first (idle) render never overwrites it.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setT({ ...IDLE, ...JSON.parse(raw) });
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(t));
  }, [t, ready]);
  useEffect(() => {
    if (t.status !== "running") return;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [t.status]);

  const elapsed = t.elapsedMs + (t.status === "running" && t.runStartedAt ? now - t.runStartedAt : 0);
  const total = (t.phase === "break" ? t.breakSec : t.durationSec) * 1000;
  const remaining = total - elapsed;

  const save = useCallback((s: TimerState, ms: number) => {
    const minutes = Math.round(ms / 60000);
    if (s.phase !== "focus" || minutes < 1) return 0;
    const end = Date.now();
    db.create("focus", {
      id: uid(),
      label: s.label || "Focus",
      area: s.area,
      kind: s.mode,
      taskId: s.taskId ?? null,
      trackId: s.trackId ?? null,
      startedAt: new Date(s.startedAt || end - ms).toISOString(),
      endedAt: new Date(end).toISOString(),
      minutes,
      date: today(),
    });
    return minutes;
  }, []);

  const complete = useCallback(
    (s: TimerState, ms: number) => {
      chime();
      if (s.phase === "focus") {
        const m = save(s, ms);
        const title = `${s.label || "Focus"} · ${m} min done`;
        if (s.mode === "pomodoro") {
          toast.success(title, { description: `Break for ${Math.round(s.breakSec / 60)} min. Stand up, water, eyes off the screen.` });
          notify(title, "Break time. Stand up and look away from the screen.", "/focus");
          setT({ ...s, phase: "break", status: "running", runStartedAt: Date.now(), elapsedMs: 0, rounds: s.rounds + 1 });
        } else {
          toast.success(title);
          notify(title, "Timer finished.", "/focus");
          setT({ ...IDLE, mode: s.mode, durationSec: s.durationSec, label: s.label, area: s.area });
        }
      } else {
        toast("Break over", { description: "Ready for the next round?", action: { label: "Start", onClick: () => setT({ ...s, phase: "focus", status: "running", startedAt: Date.now(), runStartedAt: Date.now(), elapsedMs: 0 }) } });
        notify("Break over", "Ready for the next round?", "/focus");
        setT({ ...s, phase: "focus", status: "paused", elapsedMs: 0, runStartedAt: null });
      }
    },
    [save],
  );

  // Finish when time runs out (also covers a timer that ended while the tab was closed).
  useEffect(() => {
    if (t.status === "running" && t.mode !== "stopwatch" && remaining <= 0) complete(t, t.durationSec * 1000);
  }, [remaining, t, complete]);

  // Tab title
  useEffect(() => {
    const base = "Lifeboard";
    if (t.status === "idle") document.title = base;
    else document.title = `${t.mode === "stopwatch" ? fmtClock(elapsed) : fmtClock(remaining)} · ${t.phase === "break" ? "Break" : t.label || "Focus"}`;
  }, [t.status, t.mode, t.phase, t.label, Math.floor(elapsed / 1000)]); // eslint-disable-line react-hooks/exhaustive-deps

  const api = useMemo<Ctx>(
    () => ({
      t,
      elapsed,
      remaining,
      start(o) {
        if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission();
        const mode = o.mode ?? "pomodoro";
        const n = Date.now();
        setT({
          ...IDLE,
          status: "running",
          mode,
          label: o.label ?? "",
          area: o.area ?? "work",
          taskId: o.taskId ?? null,
          trackId: o.trackId ?? null,
          durationSec: Math.round((o.minutes ?? 25) * 60),
          breakSec: Math.round((o.breakMinutes ?? 5) * 60),
          startedAt: n,
          runStartedAt: n,
        });
        setNow(n);
      },
      pause() {
        setT((s) => (s.status === "running" ? { ...s, status: "paused", elapsedMs: s.elapsedMs + (Date.now() - (s.runStartedAt ?? Date.now())), runStartedAt: null } : s));
      },
      resume() {
        setT((s) => (s.status === "paused" ? { ...s, status: "running", runStartedAt: Date.now(), startedAt: s.startedAt || Date.now() } : s));
        setNow(Date.now());
      },
      stop(saveIt = true) {
        const m = saveIt ? save(t, elapsed) : 0;
        if (m) toast.success(`Logged ${m} min of ${t.label || "focus"}`);
        setT({ ...IDLE, mode: t.mode, durationSec: t.durationSec, breakSec: t.breakSec, label: t.label, area: t.area, taskId: t.taskId, trackId: t.trackId });
      },
      finishNow() {
        complete(t, elapsed);
      },
    }),
    [t, elapsed, remaining, save, complete],
  );

  return <TimerCtx.Provider value={api}>{children}</TimerCtx.Provider>;
}
