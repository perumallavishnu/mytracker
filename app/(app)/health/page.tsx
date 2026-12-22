"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Moon, Droplet, Footprints, Dumbbell, Smile, Scale as ScaleIcon, Utensils, Trash2, Plus, Check } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { today as todayStr, addDays, startOfWeek } from "@/lib/time";
import { Card, PageHeader, Field, Stepper, Scale, Ring, Bar } from "@/components/ui";
import { Bars, Line } from "@/components/charts";
import type { HealthLog, Meal } from "@/lib/db/schema";

const empty = (date: string): HealthLog => ({ date, sleepHours: null, sleepQuality: null, bedtime: null, waketime: null, waterMl: 0, steps: null, workoutMin: 0, workoutType: "", meals: [], mood: null, energy: null, weightKg: null, notes: "", updatedAt: "" });
const KIND: Record<Meal["kind"], { label: string; color: string }> = { whole: { label: "Whole food", color: "var(--success)" }, balanced: { label: "Balanced", color: "var(--area-food)" }, junk: { label: "Junk", color: "var(--danger)" } };

export default function HealthPage() {
  const { data } = useStore();
  const today = todayStr();
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<HealthLog | null>(null);
  const [saved, setSaved] = useState(true);
  const dirty = useRef(false);
  const [meal, setMeal] = useState<{ name: string; kind: Meal["kind"]; protein: string }>({ name: "", kind: "balanced", protein: "" });

  const row = data?.health.find((h) => h.date === date);
  useEffect(() => {
    if (!data) return;
    if (!dirty.current || draft?.date !== date) setDraft(row ? { ...empty(date), ...row } : empty(date));
  }, [data, date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!draft || !dirty.current) return;
    setSaved(false);
    const t = setTimeout(async () => {
      const { updatedAt, ...body } = draft; // eslint-disable-line @typescript-eslint/no-unused-vars
      await db.upsert("health", body);
      dirty.current = false;
      setSaved(true);
    }, 450);
    return () => clearTimeout(t);
  }, [draft]);

  const series = useMemo(() => {
    if (!data) return null;
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
    const by = new Map(data.health.map((h) => [h.date, h]));
    const lab = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    const pick = (f: (h: HealthLog) => number | null) => days.map((d) => ({ key: d, label: String(Number(d.slice(8))), value: by.get(d) ? f(by.get(d)!) : null }));
    const ws = startOfWeek(today);
    const weekWorkout = data.health.filter((h) => h.date >= ws).reduce((a, h) => a + h.workoutMin, 0);
    const weights = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)).map((d) => ({ key: d, label: lab(d), value: by.get(d)?.weightKg ?? null }));
    return {
      sleep: pick((h) => h.sleepHours),
      water: pick((h) => (h.waterMl ? +(h.waterMl / 1000).toFixed(2) : null)),
      steps: pick((h) => h.steps),
      mood: days.map((d) => ({ key: d, label: lab(d), value: by.get(d)?.mood ?? null })),
      weights,
      weekWorkout,
    };
  }, [data, today]);

  if (!data || !draft || !series) return <div className="skeleton h-96" />;
  const t = data.settings.targets;
  const set = <K extends keyof HealthLog>(k: K, v: HealthLog[K]) => {
    dirty.current = true;
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  };
  const addMeal = () => {
    if (!meal.name.trim()) return;
    const now = new Date();
    set("meals", [...draft.meals, { id: uid(), name: meal.name.trim(), kind: meal.kind, protein: Number(meal.protein) || 0, time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` }]);
    setMeal({ name: "", kind: "balanced", protein: "" });
  };
  const protein = draft.meals.reduce((a, m) => a + (m.protein || 0), 0);
  const glasses = Math.round(draft.waterMl / 250);

  return (
    <>
      <PageHeader
        title="Health"
        figure="plot"
        sub="Sleep, water, movement, food and mood: the inputs behind every good workday. Changes save as you go."
        actions={
          <div className="flex items-center gap-1 card !rounded-xl px-1 h-10">
            <button className="btn btn-ghost btn-sm btn-icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={16} /></button>
            <span className="text-sm font-medium min-w-28 text-center">{date === today ? "Today" : new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
            <button className="btn btn-ghost btn-sm btn-icon" aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><ChevronRight size={16} /></button>
            <span className={clsx("text-xs px-2 flex items-center gap-1", saved ? "text-success" : "faint")} aria-live="polite">{saved ? <><Check size={12} /> Saved</> : "Saving…"}</span>
          </div>
        }
      />
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
        <Card title={<h2 className="card-title flex items-center gap-2"><Moon size={16} className="text-sleep" />Sleep</h2>}>
          <div className="flex items-center justify-between gap-3">
            <Stepper value={draft.sleepHours ?? 0} step={0.5} max={14} onChange={(v) => set("sleepHours", v)} label="sleep hours" format={(n) => `${n} h`} />
            <Ring value={(draft.sleepHours ?? 0) / t.sleepHours} size={52} stroke={5} color="var(--area-sleep)"><span className="num text-[11px] font-semibold">{Math.round(((draft.sleepHours ?? 0) / t.sleepHours) * 100)}%</span></Ring>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Field label="Bed"><input className="input num h-9" type="time" value={draft.bedtime ?? ""} onChange={(e) => set("bedtime", e.target.value || null)} /></Field>
            <Field label="Wake"><input className="input num h-9" type="time" value={draft.waketime ?? ""} onChange={(e) => set("waketime", e.target.value || null)} /></Field>
          </div>
          <div className="mt-3"><span className="label block mb-1.5">Quality</span><Scale value={draft.sleepQuality} onChange={(v) => set("sleepQuality", v)} label="Sleep quality" /></div>
        </Card>

        <Card title={<h2 className="card-title flex items-center gap-2"><Droplet size={16} className="text-study" />Water</h2>} action={<span className="text-xs muted num">{(draft.waterMl / 1000).toFixed(2)} / {(t.waterMl / 1000).toFixed(1)} L</span>}>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Glasses of water, 250 ml each">
            {Array.from({ length: Math.max(10, glasses + 1) }, (_, i) => (
              <button key={i} type="button" aria-label={`${i + 1} glasses`} aria-pressed={i < glasses} onClick={() => set("waterMl", (i + 1 === glasses ? i : i + 1) * 250)} className={clsx("h-11 rounded-lg border cursor-pointer transition-all grid place-items-center", i < glasses ? "bg-study/20 border-study text-study" : "border-line bg-surface-2 text-ink-3 hover:border-line-strong")}>
                <Droplet size={16} fill={i < glasses ? "currentColor" : "none"} />
              </button>
            ))}
          </div>
          <Bar value={draft.waterMl / t.waterMl} color="var(--area-study)" className="mt-3" height={6} />
        </Card>

        <Card title={<h2 className="card-title flex items-center gap-2"><Dumbbell size={16} className="text-fitness" />Movement</h2>} action={<span className="text-xs muted num">{series.weekWorkout}/{t.workoutMinWeek} min this week</span>}>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2"><span className="text-sm muted flex items-center gap-1.5"><Footprints size={14} />Steps</span><input className="input num h-9 !w-28 text-right" type="number" min={0} step={500} value={draft.steps ?? ""} onChange={(e) => set("steps", e.target.value === "" ? null : Number(e.target.value))} placeholder="0" /></div>
            <div className="flex items-center justify-between gap-2"><span className="text-sm muted">Workout</span><Stepper value={draft.workoutMin} step={5} max={600} onChange={(v) => set("workoutMin", v)} label="workout minutes" format={(n) => `${n} min`} /></div>
            <input className="input h-9" value={draft.workoutType} onChange={(e) => set("workoutType", e.target.value)} placeholder="Run, gym, yoga, badminton…" aria-label="Workout type" />
            <Bar value={series.weekWorkout / t.workoutMinWeek} color="var(--area-fitness)" height={6} />
          </div>
        </Card>

        <Card title={<h2 className="card-title flex items-center gap-2"><Smile size={16} className="text-mind" />Mind</h2>}>
          <div className="space-y-3">
            <div><span className="label block mb-1.5">Mood</span><Scale value={draft.mood} onChange={(v) => set("mood", v)} label="Mood" /></div>
            <div><span className="label block mb-1.5">Energy</span><Scale value={draft.energy} onChange={(v) => set("energy", v)} label="Energy" /></div>
            <div className="flex items-center justify-between gap-2"><span className="text-sm muted flex items-center gap-1.5"><ScaleIcon size={14} />Weight</span><input className="input num h-9 !w-28 text-right" type="number" step={0.1} value={draft.weightKg ?? ""} onChange={(e) => set("weightKg", e.target.value === "" ? null : Number(e.target.value))} placeholder="kg" /></div>
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 mb-4">
        <Card className="lg:col-span-5" title={<h2 className="card-title flex items-center gap-2"><Utensils size={16} className="text-food" />Food</h2>} action={<span className="text-xs muted num">protein {protein} / {t.proteinG} g</span>}>
          <ul className="space-y-1 mb-3">
            {draft.meals.length === 0 && <li className="text-sm muted">No meals logged. Quick entries are enough: name, type, rough protein.</li>}
            {draft.meals.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-1.5 group">
                <span className="num text-xs faint w-10">{m.time}</span>
                <span className="flex-1 text-sm truncate">{m.name}</span>
                <span className="chip !h-5 !text-[11px]" style={{ color: KIND[m.kind].color }}>{KIND[m.kind].label}</span>
                <span className="num text-xs muted w-10 text-right">{m.protein}g</span>
                <button className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Remove ${m.name}`} onClick={() => set("meals", draft.meals.filter((x) => x.id !== m.id))}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
          <form className="grid grid-cols-[1fr_auto_auto_auto] gap-2" onSubmit={(e) => { e.preventDefault(); addMeal(); }}>
            <input className="input h-9" placeholder="What did you eat?" value={meal.name} onChange={(e) => setMeal({ ...meal, name: e.target.value })} aria-label="Meal" />
            <select className="input h-9 !w-auto" value={meal.kind} onChange={(e) => setMeal({ ...meal, kind: e.target.value as Meal["kind"] })} aria-label="Meal type">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <input className="input h-9 !w-20 num" type="number" min={0} placeholder="g" value={meal.protein} onChange={(e) => setMeal({ ...meal, protein: e.target.value })} aria-label="Protein grams" />
            <button className="btn btn-sm h-9 btn-icon btn-primary" aria-label="Add meal" disabled={!meal.name.trim()}><Plus size={16} /></button>
          </form>
          <Field label="Notes" className="mt-4"><textarea className="input" rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Headache after lunch? Great run? Note it." /></Field>
        </Card>
        <Card className="lg:col-span-7" title="Sleep · last 14 days" action={<span className="text-xs muted">target {t.sleepHours} h</span>}>
          <Bars data={series.sleep} target={t.sleepHours} max={10} color="var(--area-sleep)" format={(n) => `${n}h`} height={170} />
        </Card>
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card title="Water (L)"><Bars data={series.water} target={t.waterMl / 1000} color="var(--area-study)" format={(n) => `${n}L`} height={110} /></Card>
        <Card title="Steps"><Line data={series.steps} min={0} color="var(--area-fitness)" format={(n) => n.toLocaleString()} /></Card>
        <Card title="Mood"><Line data={series.mood} min={1} max={5} color="var(--area-mind)" /></Card>
        <Card title="Weight · 30 days"><Line data={series.weights} color="var(--area-life)" format={(n) => `${n} kg`} /></Card>
      </div>
    </>
  );
}
