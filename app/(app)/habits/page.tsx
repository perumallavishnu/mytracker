"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { Plus, ChevronLeft, ChevronRight, Pencil, Flame, Trophy, Bell, Mail } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { AREA_LIST, AREA_META, areaVar, buildLogMap, habitStreak, isScheduled, logKey, type LogMap } from "@/lib/stats";
import { today as todayStr, addDays, dowOf, startOfWeek } from "@/lib/time";
import { Card, PageHeader, Sheet, Field, Icon, ICONS, Empty, Ring } from "@/components/ui";
import { HabitRow } from "@/components/habit-row";
import type { Area, Habit } from "@/lib/db/schema";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function rate(h: Habit, logs: LogMap, from: string, to: string) {
  let due = 0, got = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isScheduled(h, d)) { due++; got += Math.min(1, (logs.get(logKey(h.id, d)) ?? 0) / h.target); }
  return due ? got / due : 0;
}

function bestStreak(h: Habit, logs: LogMap, today: string) {
  let best = 0, run = 0;
  for (let i = 365; i >= 0; i--) {
    const d = addDays(today, -i);
    if (!isScheduled(h, d)) continue;
    if ((logs.get(logKey(h.id, d)) ?? 0) >= h.target) best = Math.max(best, ++run);
    else if (d < today) run = 0;
  }
  return best;
}

export default function HabitsPage() {
  const { data } = useStore();
  const today = todayStr();
  const [date, setDate] = useState(today);
  const [edit, setEdit] = useState<Habit | "new" | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const logs = useMemo(() => (data ? buildLogMap(data.logs) : new Map()), [data]);

  if (!data) return <div className="skeleton h-96" />;
  const active = data.habits.filter((h) => !h.archived);
  const archived = data.habits.filter((h) => h.archived);
  const scheduled = active.filter((h) => isScheduled(h, date));
  const other = active.filter((h) => !isScheduled(h, date));
  const selected = active.find((h) => h.id === sel) ?? active[0];

  return (
    <>
      <PageHeader
        title="Habits"
        figure="riffle"
        sub="Small things, every day. Counters fill with each tap; right-click a ring to take one back."
        actions={<button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New habit</button>}
      />
      {active.length === 0 ? (
        <Card><Empty figure="riffle" title="No habits yet" body="Start with three: one for your body, one for your mind, one for your craft." action={<button className="btn btn-primary" onClick={() => setEdit("new")}>Add a habit</button>} /></Card>
      ) : (
        <div className="grid lg:grid-cols-12 gap-4">
          <Card
            className="lg:col-span-7"
            title={
              <div className="flex items-center gap-1">
                <button className="btn btn-ghost btn-sm btn-icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} disabled={date <= addDays(today, -30)}><ChevronLeft size={16} /></button>
                <h2 className="card-title min-w-36 text-center">{date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</h2>
                <button className="btn btn-ghost btn-sm btn-icon" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} disabled={date >= today}><ChevronRight size={16} /></button>
              </div>
            }
            action={<span className="chip num">{scheduled.filter((h) => (logs.get(logKey(h.id, date)) ?? 0) >= h.target).length}/{scheduled.length} done</span>}
            bodyClass="px-2"
          >
            {AREA_LIST.map((a) => {
              const hs = scheduled.filter((h) => h.area === a);
              if (!hs.length) return null;
              return (
                <div key={a} className="mb-3">
                  <div className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-ink-2">
                    <span className="size-2 rounded-full" style={{ background: areaVar(a) }} />{AREA_META[a].label}
                  </div>
                  {hs.map((h) => (
                    <div key={h.id} className={clsx("flex items-center rounded-xl", selected?.id === h.id && "bg-surface-2")} onClick={() => setSel(h.id)}>
                      <div className="flex-1 min-w-0"><HabitRow habit={h} date={date} logs={logs} streak={habitStreak(h, logs, today)} /></div>
                      <button className="btn btn-ghost btn-sm btn-icon mr-2" aria-label={`Edit ${h.name}`} onClick={(e) => { e.stopPropagation(); setEdit(h); }}><Pencil size={14} /></button>
                    </div>
                  ))}
                </div>
              );
            })}
            {other.length > 0 && (
              <details className="px-3 mt-2">
                <summary className="text-xs faint cursor-pointer py-1">{other.length} not scheduled on {DOW_LONG[dowOf(date)]}</summary>
                <ul className="mt-1 space-y-1">
                  {other.map((h) => (
                    <li key={h.id} className="flex items-center justify-between text-sm muted py-1">
                      <span className="flex items-center gap-2"><Icon name={h.icon} size={14} />{h.name}</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEdit(h)}>Edit</button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>

          <div className="lg:col-span-5 space-y-4">
            {selected && <HabitDetail habit={selected} logs={logs} today={today} />}
            <Card title="This week">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[11px] faint">
                      <th className="text-left font-medium pb-2">Habit</th>
                      {Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today), i)).map((d) => (
                        <th key={d} className={clsx("font-medium pb-2 w-8", d === today && "text-accent")}>{DOW[dowOf(d)]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((h) => (
                      <tr key={h.id}>
                        <td className="py-1 pr-2 truncate max-w-40 text-ink-2 text-xs">{h.name}</td>
                        {Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today), i)).map((d) => {
                          const sch = isScheduled(h, d);
                          const v = Math.min(1, (logs.get(logKey(h.id, d)) ?? 0) / h.target);
                          return (
                            <td key={d} className="text-center">
                              <button
                                type="button"
                                disabled={!sch || d > today}
                                onClick={() => db.logHabit(h.id, d, v >= 1 ? 0 : h.target)}
                                aria-label={`${h.name} ${d}: ${v >= 1 ? "done" : "not done"}`}
                                className="size-6 rounded-md inline-block align-middle enabled:cursor-pointer transition-transform enabled:hover:scale-110"
                                style={{ background: !sch ? "transparent" : v >= 1 ? areaVar(h.area) : v > 0 ? `color-mix(in srgb, ${areaVar(h.area)} 40%, var(--surface-3))` : "var(--surface-3)", border: !sch ? "1px dashed var(--line)" : undefined, opacity: d > today ? 0.4 : 1 }}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            {archived.length > 0 && (
              <Card title="Archived">
                <ul className="space-y-1">
                  {archived.map((h) => (
                    <li key={h.id} className="flex items-center justify-between text-sm">
                      <span className="muted">{h.name}</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => db.update("habits", h.id, { archived: false })}>Restore</button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}
      <HabitEditor habit={edit} onClose={() => setEdit(null)} count={data.habits.length} />
    </>
  );
}

function HabitDetail({ habit: h, logs, today }: { habit: Habit; logs: LogMap; today: string }) {
  const weeks = 26;
  const start = addDays(startOfWeek(today, 0), -7 * (weeks - 1));
  const r30 = rate(h, logs, addDays(today, -29), today);
  const total = [...logs.entries()].filter(([k, c]) => k.startsWith(h.id + "|") && c >= h.target).length;
  return (
    <Card title={<h2 className="card-title flex items-center gap-2"><span className="grid place-items-center size-7 rounded-lg" style={{ background: `color-mix(in srgb, ${areaVar(h.area)} 16%, transparent)`, color: areaVar(h.area) }}><Icon name={h.icon} size={15} /></span>{h.name}</h2>}>
      <div className="flex items-center gap-5 mb-4">
        <Ring value={r30} size={72} stroke={7} color={areaVar(h.area)}><span className="num text-sm font-semibold">{Math.round(r30 * 100)}%</span></Ring>
        <dl className="grid grid-cols-3 gap-4 flex-1 text-center">
          <div><dt className="text-[11px] faint">Streak</dt><dd className="num text-lg font-semibold flex items-center justify-center gap-1"><Flame size={15} className="text-life" />{habitStreak(h, logs, today)}</dd></div>
          <div><dt className="text-[11px] faint">Best</dt><dd className="num text-lg font-semibold flex items-center justify-center gap-1"><Trophy size={15} className="text-food" />{bestStreak(h, logs, today)}</dd></div>
          <div><dt className="text-[11px] faint">Total</dt><dd className="num text-lg font-semibold">{total}</dd></div>
        </dl>
      </div>
      <div className="flex gap-[3px] overflow-x-auto pb-1" aria-label="Last 26 weeks">
        {Array.from({ length: weeks }, (_, w) => (
          <div key={w} className="flex flex-col gap-[3px]">
            {Array.from({ length: 7 }, (_, d) => {
              const day = addDays(start, w * 7 + d);
              const sch = isScheduled(h, day) && day <= today;
              const v = Math.min(1, (logs.get(logKey(h.id, day)) ?? 0) / h.target);
              return <span key={d} title={`${day}${sch ? ` · ${Math.round(v * 100)}%` : ""}`} className="size-[11px] rounded-[3px]" style={{ background: day > today ? "transparent" : !sch ? "var(--surface-2)" : v ? `color-mix(in srgb, ${areaVar(h.area)} ${30 + v * 70}%, var(--surface-3))` : "var(--surface-3)" }} />;
            })}
          </div>
        ))}
      </div>
      <p className="text-xs faint mt-3 flex items-center gap-3">
        {h.reminderTime ? <span className="flex items-center gap-1"><Bell size={12} /> {h.reminderTime}{h.reminderEmail && <Mail size={12} className="ml-1" />}</span> : "No reminder"}
        <span>{h.days.length === 7 ? "Every day" : h.days.map((d) => DOW_LONG[d].slice(0, 3)).join(", ")}</span>
      </p>
    </Card>
  );
}

const blank = (sort: number): Habit => ({ id: "", name: "", area: "fitness", icon: "check", target: 1, unit: "", days: [0, 1, 2, 3, 4, 5, 6], reminderTime: null, reminderEmail: false, lastRemindedDate: null, archived: false, sort, createdAt: new Date().toISOString() });

function HabitEditor({ habit, onClose, count }: { habit: Habit | "new" | null; onClose: () => void; count: number }) {
  const open = habit != null;
  const [f, setF] = useState<Habit>(blank(count));
  const [key, setKey] = useState<string | null>(null);
  const cur = habit === "new" ? "new" : habit?.id ?? null;
  if (open && key !== cur) {
    setKey(cur);
    setF(habit === "new" ? blank(count) : { ...habit! });
  }
  if (!open && key !== null) setKey(null);
  const set = <K extends keyof Habit>(k: K, v: Habit[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    if (!f.name.trim()) return;
    if (habit === "new") db.create("habits", { ...f, id: uid(), name: f.name.trim() });
    else db.update("habits", f.id, { name: f.name.trim(), area: f.area, icon: f.icon, target: f.target, unit: f.unit, days: f.days, reminderTime: f.reminderTime, reminderEmail: f.reminderEmail });
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={habit === "new" ? "New habit" : "Edit habit"}
      footer={
        <>
          {habit !== "new" && habit && (
            <>
              <button className="btn btn-ghost btn-danger mr-auto" onClick={() => { if (confirm(`Delete “${f.name}” and its history?`)) { db.remove("habits", f.id); onClose(); } }}>Delete</button>
              <button className="btn btn-ghost" onClick={() => { db.update("habits", f.id, { archived: true }); onClose(); }}>Archive</button>
            </>
          )}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={!f.name.trim()}>Save</button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Name"><input className="input" autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Solve 1 DSA problem" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Life area">
            <select className="input" value={f.area} onChange={(e) => set("area", e.target.value as Area)}>
              {AREA_LIST.map((a) => <option key={a} value={a}>{AREA_META[a].label}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Times a day"><input className="input num" type="number" min={1} max={50} value={f.target} onChange={(e) => set("target", Math.max(1, Number(e.target.value) || 1))} /></Field>
            <Field label="Unit"><input className="input" value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="glasses" /></Field>
          </div>
        </div>
        <div className="field">
          <span className="label">Icon</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(ICONS).map((k) => (
              <button key={k} type="button" aria-label={k} aria-pressed={f.icon === k} onClick={() => set("icon", k)} className={clsx("size-9 grid place-items-center rounded-lg border cursor-pointer transition-colors", f.icon === k ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-line-strong")}>
                <Icon name={k} size={16} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label">Days</span>
          <div className="flex gap-1.5">
            {DOW.map((d, i) => (
              <button key={i} type="button" aria-label={DOW_LONG[i]} aria-pressed={f.days.includes(i)} onClick={() => set("days", f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i].sort())} className={clsx("size-10 rounded-full text-sm font-semibold cursor-pointer transition-colors", f.days.includes(i) ? "bg-accent text-white" : "bg-surface-3 text-ink-2 hover:text-ink")}>
                {d}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 items-end">
          <Field label="Reminder" hint="Sent if the habit isn't done by then">
            <input className="input num" type="time" value={f.reminderTime ?? ""} onChange={(e) => set("reminderTime", e.target.value || null)} />
          </Field>
          <label className="flex items-center gap-2 h-10 text-sm cursor-pointer mb-6">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={f.reminderEmail} onChange={(e) => set("reminderEmail", e.target.checked)} disabled={!f.reminderTime} />
            Also email me
          </label>
        </div>
      </form>
    </Sheet>
  );
}
