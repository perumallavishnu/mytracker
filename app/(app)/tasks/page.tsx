"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import clsx from "clsx";
import { Plus, Play, Bell, Mail, CalendarClock, ListChecks, Trash2, LayoutList, Columns3, GripVertical, Timer } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { AREA_LIST, AREA_META, areaVar } from "@/lib/stats";
import { today as todayStr, isoToLocalDate, addDays } from "@/lib/time";
import { Card, PageHeader, Sheet, Field, Seg, Empty, Checkbox, AreaTag } from "@/components/ui";
import { useTimer } from "@/components/timer";
import type { Area, Task, ChecklistItem } from "@/lib/db/schema";

const PRI = { 1: { label: "P1 · urgent", color: "var(--danger)" }, 2: { label: "P2 · important", color: "var(--warn)" }, 3: { label: "P3 · normal", color: "var(--accent)" }, 4: { label: "P4 · someday", color: "var(--text-3)" } } as const;
const DURATIONS = [15, 25, 45, 60, 90];
const REMIND = [
  { v: null, label: "No reminder" },
  { v: 0, label: "At due time" },
  { v: 5, label: "5 min before" },
  { v: 10, label: "10 min before" },
  { v: 15, label: "15 min before" },
  { v: 30, label: "30 min before" },
  { v: 60, label: "1 hour before" },
  { v: 1440, label: "1 day before" },
];

function TasksInner() {
  const { data } = useStore();
  const timer = useTimer();
  const params = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<"list" | "board">("list");
  const [list, setList] = useState("all");
  const [edit, setEdit] = useState<Task | "new" | null>(null);
  const [quick, setQuick] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const today = todayStr();

  useEffect(() => {
    const id = params.get("focus");
    if (id && data) {
      const t = data.tasks.find((x) => x.id === id);
      if (t) setEdit(t);
      router.replace("/tasks");
    }
  }, [params, data, router]);

  const lists = useMemo(() => Array.from(new Set(["work", "personal", ...(data?.tasks.map((t) => t.list) ?? [])])), [data]);
  if (!data) return <div className="skeleton h-96" />;

  const tasks = data.tasks.filter((t) => list === "all" || t.list === list);
  const open = tasks.filter((t) => t.status !== "done");
  const day = (t: Task) => isoToLocalDate(t.dueAt);
  const groups = [
    { key: "overdue", title: "Overdue", items: open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < Date.now() && day(t)! <= today) },
    { key: "today", title: "Today", items: open.filter((t) => day(t) === today && new Date(t.dueAt!).getTime() >= Date.now()) },
    { key: "soon", title: "Next 7 days", items: open.filter((t) => day(t) && day(t)! > today && day(t)! <= addDays(today, 7)) },
    { key: "later", title: "Later", items: open.filter((t) => day(t) && day(t)! > addDays(today, 7)) },
    { key: "none", title: "No date", items: open.filter((t) => !t.dueAt) },
  ].map((g) => ({ ...g, items: g.items.sort((a, b) => a.priority - b.priority || (a.dueAt ?? "").localeCompare(b.dueAt ?? "") || a.sort - b.sort) }));
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")).slice(0, 20);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quick.trim();
    if (!title) return;
    db.create("tasks", newTask({ title, list: list === "all" ? "work" : list, area: list === "personal" ? "life" : "work", sort: data.tasks.length }));
    setQuick("");
  };
  const toggle = (t: Task) => db.update("tasks", t.id, t.status === "done" ? { status: "todo", completedAt: null } : { status: "done", completedAt: new Date().toISOString() });
  const start = (t: Task) => {
    timer.start({ mode: "countdown", minutes: t.durationMin, label: t.title, area: t.area, taskId: t.id });
    if (t.status === "todo") db.update("tasks", t.id, { status: "doing" });
  };

  const row = (t: Task) => {
    const steps = t.checklist.length;
    const stepsDone = t.checklist.filter((c) => c.done).length;
    const overdue = t.status !== "done" && t.dueAt && new Date(t.dueAt).getTime() < Date.now();
    return (
      <div key={t.id} className="group flex items-start gap-3 px-3 py-2.5 rounded-xl row-hover">
        <div className="pt-0.5"><Checkbox checked={t.status === "done"} onChange={() => toggle(t)} label={`Complete ${t.title}`} /></div>
        <button className="flex-1 min-w-0 text-left cursor-pointer" onClick={() => setEdit(t)}>
          <span className={clsx("block text-sm font-medium", t.status === "done" && "line-through faint")}>{t.title}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[12px] faint">
            <span className="flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ background: PRI[t.priority as 1].color }} />P{t.priority}</span>
            {t.dueAt && <span className={clsx("flex items-center gap-1 num", overdue && "text-danger")}><CalendarClock size={12} />{new Date(t.dueAt).toLocaleString(undefined, { weekday: day(t) === today ? undefined : "short", hour: "2-digit", minute: "2-digit" })}</span>}
            <span className="flex items-center gap-1 num"><Timer size={12} />{t.durationMin} min</span>
            {t.remindBeforeMin != null && <span className="flex items-center gap-1"><Bell size={12} />{t.remindBeforeMin === 0 ? "at time" : t.remindBeforeMin >= 60 ? `${t.remindBeforeMin / 60} h` : `${t.remindBeforeMin} m`}{t.remindEmail && <Mail size={12} />}</span>}
            {steps > 0 && <span className="flex items-center gap-1 num"><ListChecks size={12} />{stepsDone}/{steps}</span>}
            {t.status === "doing" && <span className="text-accent font-medium">In progress</span>}
            <span className="flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ background: areaVar(t.area) }} />{t.list}</span>
          </span>
        </button>
        {t.status !== "done" && (
          <button className="btn btn-sm opacity-70 group-hover:opacity-100" onClick={() => start(t)} disabled={timer.t.status !== "idle"} aria-label={`Start a ${t.durationMin}-minute timer for ${t.title}`}>
            <Play size={13} /> {t.durationMin}m
          </button>
        )}
      </div>
    );
  };

  const columns: { key: Task["status"]; title: string }[] = [
    { key: "todo", title: "To do" },
    { key: "doing", title: "In progress" },
    { key: "done", title: "Done" },
  ];

  return (
    <>
      <PageHeader
        title="Tasks"
        figure="stack"
        sub="Every task carries a timer length and an optional reminder. Press play to start focusing on it."
        actions={
          <>
            <Seg value={view} onChange={setView} label="View" options={[{ value: "list", label: <span className="flex items-center gap-1.5"><LayoutList size={14} />List</span> }, { value: "board", label: <span className="flex items-center gap-1.5"><Columns3 size={14} />Board</span> }]} />
            <button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New task</button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {["all", ...lists].map((l) => (
          <button key={l} onClick={() => setList(l)} aria-pressed={list === l} className={clsx("chip h-8 px-3 cursor-pointer capitalize transition-colors", list === l && "!bg-accent !text-white")}>
            {l} <span className="num opacity-70">{(l === "all" ? data.tasks : data.tasks.filter((t) => t.list === l)).filter((t) => t.status !== "done").length}</span>
          </button>
        ))}
      </div>
      <form onSubmit={add} className="card flex items-center gap-2 p-2 pl-4 mb-4">
        <Plus size={16} className="faint" aria-hidden />
        <input className="flex-1 bg-transparent outline-none text-sm h-9" placeholder={`Add a task to ${list === "all" ? "work" : list}, then press Enter`} value={quick} onChange={(e) => setQuick(e.target.value)} aria-label="New task title" />
        <button className="btn btn-sm btn-primary" disabled={!quick.trim()}>Add</button>
      </form>

      {view === "list" ? (
        <div className="grid lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 space-y-4">
            {open.length === 0 && <Card><Empty figure="stack" title="Inbox zero" body="Nothing open here. Add a task above, or pull one from a goal's milestones." /></Card>}
            {groups.filter((g) => g.items.length).map((g) => (
              <Card key={g.key} title={<h2 className={clsx("card-title", g.key === "overdue" && "text-danger")}>{g.title} <span className="faint num font-normal ml-1">{g.items.length}</span></h2>} bodyClass="px-2">
                {g.items.map((t) => row(t))}
              </Card>
            ))}
          </div>
          <div className="lg:col-span-4 space-y-4">
            <Card title="Done recently" bodyClass="px-2">
              {done.length === 0 ? <p className="text-sm muted px-3">Finished tasks show up here.</p> : done.map((t) => row(t))}
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-3 gap-4">
          {columns.map((c) => {
            const items = tasks.filter((t) => t.status === c.key).sort((a, b) => a.priority - b.priority);
            return (
              <div
                key={c.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!dragId) return;
                  db.update("tasks", dragId, { status: c.key, completedAt: c.key === "done" ? new Date().toISOString() : null });
                  setDragId(null);
                }}
                className="rounded-2xl bg-bg-2 border border-line p-3 min-h-80"
              >
                <h2 className="text-sm font-semibold px-1 pb-3 flex justify-between">{c.title}<span className="faint num">{items.length}</span></h2>
                <div className="space-y-2">
                  {items.map((t) => (
                    <div key={t.id} draggable onDragStart={() => setDragId(t.id)} className={clsx("card p-3 cursor-grab active:cursor-grabbing", dragId === t.id && "opacity-50")}>
                      <div className="flex items-start gap-2">
                        <GripVertical size={14} className="faint mt-0.5 shrink-0" aria-hidden />
                        <button className="text-left text-sm font-medium flex-1" onClick={() => setEdit(t)}>{t.title}</button>
                      </div>
                      <div className="flex items-center justify-between mt-2 pl-5">
                        <AreaTag area={t.area} className="!h-5 !text-[11px]" />
                        {t.status !== "done" && <button className="btn btn-ghost btn-sm" onClick={() => start(t)} disabled={timer.t.status !== "idle"}><Play size={12} />{t.durationMin}m</button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <TaskEditor task={edit} onClose={() => setEdit(null)} lists={lists} count={data.tasks.length} onStart={start} />
    </>
  );
}

function newTask(p: Partial<Task>): Task {
  return { id: uid(), title: "", notes: "", list: "work", area: "work", priority: 3, status: "todo", dueAt: null, durationMin: 25, remindBeforeMin: null, remindEmail: false, remindedAt: null, checklist: [], completedAt: null, sort: 0, createdAt: new Date().toISOString(), ...p };
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function TaskEditor({ task, onClose, lists, count, onStart }: { task: Task | "new" | null; onClose: () => void; lists: string[]; count: number; onStart: (t: Task) => void }) {
  const [f, setF] = useState<Task>(newTask({}));
  const [key, setKey] = useState<string | null>(null);
  const [step, setStep] = useState("");
  const [customList, setCustomList] = useState(false);
  const cur = task === "new" ? "new" : task?.id ?? null;
  if (task && key !== cur) {
    setKey(cur);
    setF(task === "new" ? newTask({ sort: count }) : { ...task });
    setCustomList(false);
  }
  if (!task && key !== null) setKey(null);
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    if (!f.title.trim()) return;
    const row = { ...f, title: f.title.trim() };
    if (task === "new") db.create("tasks", row);
    else {
      const { id, createdAt, remindedAt, ...patch } = row; // eslint-disable-line @typescript-eslint/no-unused-vars
      db.update("tasks", id, patch);
    }
    onClose();
  };
  const addStep = () => {
    if (!step.trim()) return;
    set("checklist", [...f.checklist, { id: uid(), text: step.trim(), done: false }]);
    setStep("");
  };
  const quickDue = (days: number, hm: string) => {
    const d = new Date(`${addDays(todayStr(), days)}T${hm}:00`);
    set("dueAt", d.toISOString());
  };
  return (
    <Sheet
      open={task != null}
      onClose={onClose}
      title={task === "new" ? "New task" : "Edit task"}
      wide
      footer={
        <>
          {task !== "new" && task && <button className="btn btn-ghost btn-danger mr-auto" onClick={() => { db.remove("tasks", f.id); onClose(); }}><Trash2 size={15} /> Delete</button>}
          {task !== "new" && task && f.status !== "done" && <button className="btn" onClick={() => { save(); onStart(f); }}><Play size={14} /> Save & start {f.durationMin}m</button>}
          <button className="btn btn-primary" onClick={save} disabled={!f.title.trim()}>Save</button>
        </>
      }
    >
      <form className="grid md:grid-cols-2 gap-x-5 gap-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Title" className="md:col-span-2"><input className="input" autoFocus value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs doing?" /></Field>
        <Field label="Notes" className="md:col-span-2"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Links, context, acceptance criteria" /></Field>
        <Field label="List">
          {customList ? (
            <input className="input" autoFocus placeholder="New list name" onBlur={(e) => { if (e.target.value.trim()) set("list", e.target.value.trim().toLowerCase()); setCustomList(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
          ) : (
            <select className="input capitalize" value={f.list} onChange={(e) => (e.target.value === "__new" ? setCustomList(true) : set("list", e.target.value))}>
              {Array.from(new Set([...lists, f.list])).map((l) => <option key={l} value={l}>{l}</option>)}
              <option value="__new">+ New list…</option>
            </select>
          )}
        </Field>
        <Field label="Life area">
          <select className="input" value={f.area} onChange={(e) => set("area", e.target.value as Area)}>
            {AREA_LIST.map((a) => <option key={a} value={a}>{AREA_META[a].label}</option>)}
          </select>
        </Field>
        <div className="field md:col-span-2">
          <span className="label">Priority</span>
          <Seg value={f.priority} onChange={(v) => set("priority", v)} label="Priority" options={[1, 2, 3, 4].map((p) => ({ value: p, label: <span className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: PRI[p as 1].color }} />{PRI[p as 1].label}</span> }))} />
        </div>
        <div className="field">
          <span className="label">Due</span>
          <input className="input num" type="datetime-local" value={toLocalInput(f.dueAt)} onChange={(e) => set("dueAt", e.target.value ? new Date(e.target.value).toISOString() : null)} />
          <div className="flex flex-wrap gap-1.5 mt-1">
            <button type="button" className="chip cursor-pointer hover:text-ink" onClick={() => quickDue(0, "17:00")}>Today 17:00</button>
            <button type="button" className="chip cursor-pointer hover:text-ink" onClick={() => quickDue(1, "10:00")}>Tomorrow 10:00</button>
            <button type="button" className="chip cursor-pointer hover:text-ink" onClick={() => quickDue(7, "10:00")}>Next week</button>
            {f.dueAt && <button type="button" className="chip cursor-pointer hover:text-ink" onClick={() => set("dueAt", null)}>Clear</button>}
          </div>
        </div>
        <div className="field">
          <span className="label">Timer length</span>
          <div className="flex flex-wrap gap-1.5">
            {DURATIONS.map((d) => (
              <button key={d} type="button" aria-pressed={f.durationMin === d} onClick={() => set("durationMin", d)} className={clsx("h-9 px-3 rounded-lg text-sm num font-medium border cursor-pointer transition-colors", f.durationMin === d ? "bg-accent text-white border-accent" : "border-line bg-surface-2 hover:border-line-strong")}>{d}m</button>
            ))}
            <input className="input num !w-20 !h-9" type="number" min={1} max={480} value={f.durationMin} onChange={(e) => set("durationMin", Math.max(1, Number(e.target.value) || 25))} aria-label="Custom minutes" />
          </div>
        </div>
        <Field label="Reminder" hint={!f.dueAt ? "Set a due time to enable reminders" : undefined}>
          <select className="input" disabled={!f.dueAt} value={f.remindBeforeMin ?? ""} onChange={(e) => set("remindBeforeMin", e.target.value === "" ? null : Number(e.target.value))}>
            {REMIND.map((r) => <option key={String(r.v)} value={r.v ?? ""}>{r.label}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm cursor-pointer md:mt-7">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={f.remindEmail} disabled={f.remindBeforeMin == null} onChange={(e) => set("remindEmail", e.target.checked)} />
          Email the reminder too
        </label>
        <div className="field md:col-span-2">
          <span className="label">Checklist</span>
          <ul className="space-y-1">
            {f.checklist.map((c: ChecklistItem) => (
              <li key={c.id} className="flex items-center gap-2 group">
                <Checkbox checked={c.done} onChange={(v) => set("checklist", f.checklist.map((x) => (x.id === c.id ? { ...x, done: v } : x)))} label={c.text} />
                <input className={clsx("flex-1 bg-transparent outline-none text-sm py-1", c.done && "line-through faint")} value={c.text} onChange={(e) => set("checklist", f.checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} aria-label="Step" />
                <button type="button" className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Remove ${c.text}`} onClick={() => set("checklist", f.checklist.filter((x) => x.id !== c.id))}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input className="input h-9" value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addStep(); } }} placeholder="Add a step" />
            <button type="button" className="btn btn-sm h-9" onClick={addStep}>Add</button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

export default function TasksPage() {
  return <Suspense><TasksInner /></Suspense>;
}
