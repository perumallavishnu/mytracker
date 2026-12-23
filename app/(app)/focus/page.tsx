"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { Play, Pause, Square, SkipForward, Trash2, Coffee } from "lucide-react";
import { useStore, db } from "@/lib/client/store";
import { AREA_LIST, AREA_META, areaVar, focusMinutes } from "@/lib/stats";
import { today as todayStr, addDays, startOfWeek } from "@/lib/time";
import { Card, PageHeader, Seg, Field, Figure } from "@/components/ui";
import { TimeChart } from "@/components/health-charts";
import { useTimer, fmtClock, type TimerMode } from "@/components/timer";
import type { Area } from "@/lib/db/schema";

const PRESETS: Record<TimerMode, number[]> = { pomodoro: [25, 50], countdown: [10, 15, 30, 45, 60, 90], stopwatch: [] };

export default function FocusPage() {
  const { data } = useStore();
  const timer = useTimer();
  const { t } = timer;
  const [mode, setMode] = useState<TimerMode>(t.status === "idle" ? t.mode : t.mode);
  const [minutes, setMinutes] = useState(t.durationSec / 60 || 25);
  const [breakMin, setBreakMin] = useState(5);
  const [label, setLabel] = useState(t.label || "Deep work");
  const [area, setArea] = useState<Area>(t.area);
  const [link, setLink] = useState("");
  const today = todayStr();

  const week = useMemo(() => {
    if (!data) return [];
    const ws = startOfWeek(today);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(ws, i);
      return { key: d, label: new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: "short" }), full: new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }), value: d > today ? null : focusMinutes(data, d, d) };
    });
  }, [data, today]);

  const idle = t.status === "idle";
  const total = (t.phase === "break" ? t.breakSec : t.durationSec) * 1000;
  const progress = idle ? 0 : t.mode === "stopwatch" ? (timer.elapsed % 3600000) / 3600000 : 1 - timer.remaining / total;
  const display = idle ? (mode === "stopwatch" ? "0:00" : fmtClock(minutes * 60000)) : t.mode === "stopwatch" ? fmtClock(timer.elapsed) : fmtClock(timer.remaining);
  const R = 140, C = 2 * Math.PI * R;

  const start = () => {
    const [kind, id] = link.split(":");
    const task = kind === "task" ? data?.tasks.find((x) => x.id === id) : undefined;
    const track = kind === "track" ? data?.tracks.find((x) => x.id === id) : undefined;
    timer.start({
      mode,
      minutes,
      breakMinutes: breakMin,
      label: task?.title ?? track?.name ?? label,
      area: task?.area ?? (track ? "study" : area),
      taskId: task?.id ?? null,
      trackId: track?.id ?? null,
    });
  };

  const todayMin = data ? focusMinutes(data, today, today) : 0;
  const weekMin = week.reduce((a, d) => a + (d.value ?? 0), 0);
  const sessions = (data?.focus ?? []).slice(-12).reverse();
  const byArea = data ? AREA_LIST.map((a) => ({ a, m: data.focus.filter((f) => f.date >= startOfWeek(today) && f.area === a).reduce((x, f) => x + f.minutes, 0) })).filter((x) => x.m) : [];

  return (
    <>
      <PageHeader title="Focus timer" figure="keyboard" sub="Pomodoro for deep work, countdowns for tasks, a stopwatch for open-ended sessions. Every finished session is logged." />
      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7" bodyClass="flex flex-col items-center gap-6 py-4">
          <Seg value={idle ? mode : t.mode} onChange={(m) => { if (!idle) return; setMode(m); if (m !== "stopwatch") setMinutes(PRESETS[m][0]); }} label="Timer mode" options={[{ value: "pomodoro", label: "Pomodoro" }, { value: "countdown", label: "Countdown" }, { value: "stopwatch", label: "Stopwatch" }]} />
          <div className="relative w-[min(340px,80vw)] aspect-square">
            <svg viewBox="0 0 320 320" className="w-full h-full -rotate-90">
              <circle cx="160" cy="160" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="10" />
              {Array.from({ length: 60 }, (_, i) => {
                const a = (i / 60) * 2 * Math.PI;
                const r1 = i % 5 === 0 ? 116 : 121;
                const f = (n: number) => Math.round(n * 100) / 100;
                return <line key={i} x1={f(160 + Math.cos(a) * r1)} y1={f(160 + Math.sin(a) * r1)} x2={f(160 + Math.cos(a) * 126)} y2={f(160 + Math.sin(a) * 126)} stroke="var(--line-strong)" strokeWidth={i % 5 === 0 ? 2 : 1} />;
              })}
              <circle cx="160" cy="160" r={R} fill="none" stroke={t.phase === "break" && !idle ? "var(--success)" : areaVar(idle ? area : t.area)} strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, progress)))} style={{ transition: "stroke-dashoffset 300ms linear" }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xs muted font-medium flex items-center gap-1.5">
                {t.phase === "break" && !idle ? <><Coffee size={13} /> Break</> : idle ? "Ready" : t.status === "paused" ? "Paused" : "Focusing"}
                {t.rounds > 0 && !idle && <span className="faint num">· round {t.rounds + (t.phase === "focus" ? 1 : 0)}</span>}
              </span>
              <span className="num text-6xl font-semibold mt-1" aria-live="off">{display}</span>
              <span className="text-sm muted mt-2 max-w-52 truncate">{idle ? label : t.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {idle ? (
              <button className="btn btn-primary h-12 px-8 text-base" onClick={start}><Play size={18} /> Start</button>
            ) : (
              <>
                {t.status === "running" ? <button className="btn h-12 px-6" onClick={timer.pause}><Pause size={18} /> Pause</button> : <button className="btn btn-primary h-12 px-6" onClick={timer.resume}><Play size={18} /> Resume</button>}
                {t.mode !== "stopwatch" && <button className="btn h-12" onClick={timer.finishNow} title="Finish now and log the time so far"><SkipForward size={18} /> Finish</button>}
                <button className="btn btn-ghost h-12" onClick={() => timer.stop(true)}><Square size={16} /> Stop & log</button>
                <button className="btn btn-ghost h-12 text-ink-3" onClick={() => timer.stop(false)}>Discard</button>
              </>
            )}
          </div>
          {idle && (
            <div className="w-full max-w-lg grid sm:grid-cols-2 gap-4 pt-2 border-t border-line">
              {mode !== "stopwatch" && (
                <div className="field sm:col-span-2">
                  <span className="label">{mode === "pomodoro" ? "Focus length" : "Minutes"}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESETS[mode].map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={clsx("h-9 px-3 rounded-lg text-sm num font-medium border cursor-pointer", minutes === m ? "bg-accent text-on-accent border-accent" : "border-line bg-surface-2 hover:border-line-strong")}>{m}m</button>)}
                    <input className="input num !w-24 !h-9" type="number" min={1} max={480} value={minutes} onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 25))} aria-label="Custom minutes" />
                    {mode === "pomodoro" && <select className="input !w-auto !h-9 ml-auto" value={breakMin} onChange={(e) => setBreakMin(Number(e.target.value))} aria-label="Break length">{[5, 10, 15].map((b) => <option key={b} value={b}>{b}-min break</option>)}</select>}
                  </div>
                </div>
              )}
              <Field label="Working on" className="sm:col-span-2">
                <select className="input" value={link} onChange={(e) => setLink(e.target.value)}>
                  <option value="">Free session (label below)</option>
                  <optgroup label="Tasks">{data?.tasks.filter((x) => x.status !== "done").map((x) => <option key={x.id} value={`task:${x.id}`}>{x.title}</option>)}</optgroup>
                  <optgroup label="Study tracks">{data?.tracks.filter((x) => !x.archived).map((x) => <option key={x.id} value={`track:${x.id}`}>{x.name}</option>)}</optgroup>
                </select>
              </Field>
              {!link && (
                <>
                  <Field label="Label"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
                  <Field label="Counts toward">
                    <select className="input" value={area} onChange={(e) => setArea(e.target.value as Area)}>{AREA_LIST.map((a) => <option key={a} value={a}>{AREA_META[a].label}</option>)}</select>
                  </Field>
                </>
              )}
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 space-y-4">
          <Card title="This week" action={<span className="chip num">{Math.floor(weekMin / 60)} h {weekMin % 60} m</span>}>
            <TimeChart data={week} kind="bar" highlight={today} target={data?.settings.targets.focusMinDay} color="var(--area-skills)" format={(n) => `${n} min`} tickFormat={(n) => `${n}m`} height={180} empty="Start a focus session to fill this week" />
            <div className="flex flex-wrap gap-2 mt-3">
              {byArea.map(({ a, m }) => <span key={a} className="chip"><span className="size-2 rounded-full" style={{ background: areaVar(a) }} />{AREA_META[a].short} <span className="num">{m}m</span></span>)}
            </div>
          </Card>
          <Card title="Recent sessions" action={<span className="text-xs muted num">today {todayMin} min</span>} bodyClass="px-2">
            {sessions.length === 0 ? (
              <div className="flex items-center gap-4 px-3"><div className="w-24 shrink-0"><Figure name="phosphor" label="Dot matrix" play /></div><p className="text-sm muted">Your first session will show up here.</p></div>
            ) : (
              <ul>
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-3 py-2 rounded-xl row-hover group">
                    <span className="size-2 rounded-full shrink-0" style={{ background: areaVar(s.area) }} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm truncate">{s.label}</span>
                      <span className="block text-[11px] faint num">{new Date(s.startedAt).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {s.kind}</span>
                    </span>
                    <span className="num text-sm font-medium">{s.minutes}m</span>
                    <button className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Delete session" onClick={() => db.remove("focus", s.id)}><Trash2 size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
