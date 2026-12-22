"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { Plus, Pencil, Trash2, CheckCircle2, PauseCircle, CalendarDays } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { AREA_LIST, AREA_META, areaVar, goalProgress, yearElapsed } from "@/lib/stats";
import { today as todayStr } from "@/lib/time";
import { Card, PageHeader, Sheet, Field, Seg, Checkbox, AreaTag, Empty, Ring } from "@/components/ui";
import type { Area, Goal } from "@/lib/db/schema";

export default function GoalsPage() {
  const { data } = useStore();
  const today = todayStr();
  const thisYear = Number(today.slice(0, 4));
  const years = useMemo(() => Array.from(new Set([thisYear, thisYear + 1, ...(data?.goals.map((g) => g.year) ?? [])])).sort(), [data, thisYear]);
  const defaultYear = data?.goals.some((g) => g.year === thisYear + 1) && today.slice(5, 7) === "12" ? thisYear + 1 : thisYear;
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? defaultYear;
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  const [ms, setMs] = useState<Record<string, string>>({});
  const [msDate, setMsDate] = useState<Record<string, string>>({});
  if (!data) return <div className="skeleton h-96" />;

  const goals = data.goals.filter((g) => g.year === y);
  const overall = goals.length ? Math.round(goals.reduce((a, g) => a + goalProgress(g.id, data), 0) / goals.length) : 0;
  const pace = Math.round(yearElapsed(y, today) * 100);
  const quarters = [1, 2, 3, 4].map((q) => ({
    q,
    items: data.milestones.filter((m) => goals.some((g) => g.id === m.goalId) && m.dueDate && Math.ceil(Number(m.dueDate.slice(5, 7)) / 3) === q),
  }));

  return (
    <>
      <PageHeader
        title="Year goals"
        figure="elevator"
        sub="Few goals, each with a reason and milestones. Progress comes from milestones, or a slider if a goal has none."
        actions={<>
          <Seg value={y} onChange={setYear} label="Year" options={years.map((v) => ({ value: v, label: String(v) }))} />
          <button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New goal</button>
        </>}
      />
      <div className="grid lg:grid-cols-12 gap-4 mb-4">
        <Card className="lg:col-span-4" bodyClass="flex items-center gap-5">
          <Ring value={overall / 100} size={104} stroke={9}><div><div className="num text-2xl font-semibold">{overall}%</div><div className="text-[11px] faint">overall</div></div></Ring>
          <div className="space-y-1.5 text-sm">
            <p><span className="font-semibold num">{goals.length}</span> <span className="muted">goals for {y}</span></p>
            <p><span className="font-semibold num">{goals.filter((g) => goalProgress(g.id, data) >= 100).length}</span> <span className="muted">completed</span></p>
            <p className={clsx(overall < pace ? "text-warn" : "text-success")}>{y === thisYear ? (overall >= pace ? `Ahead of pace (${pace}% of the year gone)` : `Behind pace: ${pace}% of the year is gone`) : y > thisYear ? "Plan it now, start on Jan 1" : "Year closed"}</p>
          </div>
        </Card>
        <Card className="lg:col-span-8" title="Milestones by quarter">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {quarters.map(({ q, items }) => (
              <div key={q} className="rounded-xl bg-surface-2 p-3 min-h-28">
                <div className="text-xs font-semibold muted mb-2">Q{q}</div>
                <ul className="space-y-1.5">
                  {items.slice(0, 6).map((m) => {
                    const g = goals.find((x) => x.id === m.goalId)!;
                    return <li key={m.id} className={clsx("text-xs flex gap-1.5", m.done && "line-through faint")}><span className="size-1.5 rounded-full mt-1.5 shrink-0" style={{ background: areaVar(g.area) }} />{m.title}</li>;
                  })}
                  {items.length > 6 && <li className="text-[11px] faint">+{items.length - 6} more</li>}
                  {items.length === 0 && <li className="text-[11px] faint">Nothing due</li>}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {goals.length === 0 ? (
        <Card><Empty figure="elevator" title={`No goals for ${y} yet`} body="Pick 3–6 across work, skills, health and life. For each, write why it matters and 3–4 milestones." action={<button className="btn btn-primary" onClick={() => setEdit("new")}>Add a goal</button>} /></Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const p = goalProgress(g.id, data);
            const mss = data.milestones.filter((m) => m.goalId === g.id);
            return (
              <Card key={g.id}>
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1"><AreaTag area={g.area} />{g.status === "done" && <span className="chip !text-success">Done</span>}{g.status === "paused" && <span className="chip">Paused</span>}</div>
                    <h2 className="text-[17px] font-semibold leading-snug">{g.title}</h2>
                    {g.why && <p className="text-sm muted mt-1">{g.why}</p>}
                  </div>
                  <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Edit ${g.title}`} onClick={() => setEdit(g)}><Pencil size={14} /></button>
                </div>
                <div className="mt-4">
                  <div className="flex justify-between text-xs mb-1.5"><span className="muted">Progress</span><span className="num font-semibold">{p}%</span></div>
                  <div className="relative">
                    <div className="h-2.5 rounded-full bg-surface-3 overflow-hidden"><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${p}%`, background: areaVar(g.area) }} /></div>
                    {y === thisYear && <div className="absolute -top-1 w-0.5 h-4.5 bg-ink-2 rounded" style={{ left: `${pace}%` }} title={`Pace: ${pace}%`} />}
                  </div>
                </div>
                {mss.length > 0 ? (
                  <ul className="mt-4 space-y-1">
                    {mss.map((m) => (
                      <li key={m.id} className="flex items-center gap-2.5 py-1 group">
                        <Checkbox checked={m.done} onChange={(v) => db.update("milestones", m.id, { done: v })} label={m.title} color={areaVar(g.area)} />
                        <span className={clsx("flex-1 text-sm", m.done && "line-through faint")}>{m.title}</span>
                        {m.dueDate && <span className="text-[11px] faint num flex items-center gap-1"><CalendarDays size={11} />{new Date(`${m.dueDate}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>}
                        <button className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${m.title}`} onClick={() => db.remove("milestones", m.id)}><Trash2 size={13} /></button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <label className="block mt-4">
                    <span className="label">Manual progress</span>
                    <input type="range" min={0} max={100} step={5} value={g.progress} onChange={(e) => db.update("goals", g.id, { progress: Number(e.target.value) })} className="w-full accent-[var(--accent)] mt-1" />
                  </label>
                )}
                <form className="mt-3 flex gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  const t = ms[g.id]?.trim();
                  if (!t) return;
                  db.create("milestones", { id: uid(), goalId: g.id, title: t, done: false, dueDate: msDate[g.id] || null, sort: mss.length });
                  setMs((x) => ({ ...x, [g.id]: "" }));
                  setMsDate((x) => ({ ...x, [g.id]: "" }));
                }}>
                  <input className="input h-9" placeholder="Add a milestone" value={ms[g.id] ?? ""} onChange={(e) => setMs((x) => ({ ...x, [g.id]: e.target.value }))} aria-label={`New milestone for ${g.title}`} />
                  <input type="date" className="input h-9 !w-40 num" aria-label="Milestone due date (optional)" value={msDate[g.id] ?? ""} onChange={(e) => setMsDate((x) => ({ ...x, [g.id]: e.target.value }))} />
                  <button className="btn btn-sm h-9" disabled={!ms[g.id]?.trim()}>Add</button>
                </form>
              </Card>
            );
          })}
        </div>
      )}
      <GoalEditor goal={edit} year={y} onClose={() => setEdit(null)} count={data.goals.length} />
    </>
  );
}

function GoalEditor({ goal, year, onClose, count }: { goal: Goal | "new" | null; year: number; onClose: () => void; count: number }) {
  const blank: Goal = { id: "", title: "", why: "", area: "skills", year, targetDate: `${year}-12-31`, progress: 0, status: "active", sort: count, createdAt: new Date().toISOString() };
  const [f, setF] = useState<Goal>(blank);
  const [key, setKey] = useState<string | null>(null);
  const cur = goal === "new" ? `new${year}` : goal?.id ?? null;
  if (goal && key !== cur) { setKey(cur); setF(goal === "new" ? blank : { ...goal }); }
  if (!goal && key !== null) setKey(null);
  const save = () => {
    if (!f.title.trim()) return;
    if (goal === "new") db.create("goals", { ...f, id: uid(), title: f.title.trim() });
    else db.update("goals", f.id, { title: f.title.trim(), why: f.why, area: f.area, year: f.year, targetDate: f.targetDate, status: f.status });
    onClose();
  };
  return (
    <Sheet open={goal != null} onClose={onClose} title={goal === "new" ? "New goal" : "Edit goal"} footer={<>
      {goal !== "new" && goal && <button className="btn btn-ghost btn-danger mr-auto" onClick={() => { if (confirm("Delete this goal and its milestones?")) { db.remove("goals", f.id); onClose(); } }}>Delete</button>}
      <button className="btn btn-primary" onClick={save} disabled={!f.title.trim()}>Save</button>
    </>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Goal"><input className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Specific and checkable, e.g. Run a 10K under 55 min" /></Field>
        <Field label="Why it matters"><textarea className="input" value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} placeholder="The reason you'll read on hard days" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Life area"><select className="input" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value as Area })}>{AREA_LIST.map((a) => <option key={a} value={a}>{AREA_META[a].label}</option>)}</select></Field>
          <Field label="Year"><input className="input num" type="number" value={f.year} onChange={(e) => setF({ ...f, year: Number(e.target.value) })} /></Field>
        </div>
        {goal !== "new" && (
          <div className="field">
            <span className="label">Status</span>
            <Seg value={f.status} onChange={(v) => setF({ ...f, status: v })} label="Status" options={[{ value: "active", label: "Active" }, { value: "done", label: <span className="flex items-center gap-1"><CheckCircle2 size={13} />Done</span> }, { value: "paused", label: <span className="flex items-center gap-1"><PauseCircle size={13} />Paused</span> }]} />
          </div>
        )}
      </form>
    </Sheet>
  );
}
