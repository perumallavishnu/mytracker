"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Moon, Droplet, Footprints, Dumbbell, Smile, Scale as ScaleIcon, Utensils, Trash2, Plus, Check } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { today as todayStr, addDays, startOfWeek } from "@/lib/time";
import { Card, PageHeader, Field, Stepper, Scale, Ring, Bar } from "@/components/ui";
import { TimeChart, Summary, WaterTank, waterTone, type Point } from "@/components/health-charts";
import type { HealthLog, Meal } from "@/lib/db/schema";

const round1 = (n: number) => Math.round(n * 10) / 10;
const MOODS: Record<number, string> = { 1: "Low", 2: "Meh", 3: "Okay", 4: "Good", 5: "Great" };

/** Latest, average and best (or days on target) of the days that have an entry. */
function stats(points: Point[], fmt: (n: number) => string, o: { last: string; hit?: (v: number) => boolean; hitLabel?: string; best?: boolean; avgFormat?: (n: number) => string }) {
  const vals = points.map((p) => p.value).filter((v): v is number => v != null);
  const last = [...points].reverse().find((p) => p.value != null);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const items: { label: string; value: string; note?: string }[] = [
    { label: o.last, value: last ? fmt(last.value!) : "–", note: last?.full },
    { label: "Average", value: avg == null ? "–" : (o.avgFormat ?? fmt)(avg), note: vals.length ? `${vals.length} logged days` : undefined },
  ];
  if (o.hit) items.push({ label: o.hitLabel ?? "On target", value: vals.length ? `${vals.filter(o.hit).length} of ${vals.length}` : "–" });
  else items.push({ label: "Best", value: vals.length ? fmt(Math.max(...vals)) : "–" });
  return items;
}
function weightStats(points: Point[]) {
  const logged = points.filter((p) => p.value != null);
  const first = logged[0]?.value, last = logged[logged.length - 1]?.value;
  const change = first != null && last != null && logged.length > 1 ? round1(last - first) : null;
  const vals = logged.map((p) => p.value!);
  return [
    { label: "Latest", value: last != null ? `${round1(last)} kg` : "–", note: logged[logged.length - 1]?.full },
    { label: "30-day change", value: change == null ? "–" : `${change > 0 ? "+" : ""}${change} kg` },
    { label: "Range", value: vals.length ? `${round1(Math.min(...vals))}–${round1(Math.max(...vals))}` : "–" },
  ];
}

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
    // The day being edited shows its unsaved values straight away.
    const by = new Map(data.health.map((h) => [h.date, h]));
    if (draft) by.set(draft.date, draft);
    const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
    const days30 = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
    const full = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    const short = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    const make = (days: string[], f: (h: HealthLog) => number | null, label = (d: string) => String(Number(d.slice(8)))): Point[] =>
      days.map((d) => { const h = by.get(d); const v = h ? f(h) : null; return { key: d, label: label(d), full: full(d), value: v }; });
    const ws = startOfWeek(today);
    const weekWorkout = data.health.filter((h) => h.date >= ws && h.date !== draft?.date).reduce((a, h) => a + h.workoutMin, 0) + (draft && draft.date >= ws ? draft.workoutMin : 0);
    return {
      sleep: make(days14, (h) => h.sleepHours),
      water: make(days14, (h) => (h.waterMl ? h.waterMl : null)),
      steps: make(days14, (h) => h.steps),
      workout: make(days14, (h) => (h.workoutMin ? h.workoutMin : null)),
      mood: make(days14, (h) => h.mood),
      weights: make(days30, (h) => h.weightKg, short),
      weekWorkout,
    };
  }, [data, today, draft]);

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
          <Summary items={stats(series.sleep, (n) => `${round1(n)} h`, { last: "Last night", hit: (v) => v >= t.sleepHours, hitLabel: "On target" })} />
          <TimeChart data={series.sleep} kind="bar" color="var(--area-sleep)" target={t.sleepHours} max={Math.max(10, t.sleepHours + 1)} format={(n) => `${round1(n)} h`} height={190} empty="Log sleep on the left to see your nights here" />
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="lg:col-span-2" title={<h2 className="card-title flex items-center gap-2"><Droplet size={16} className="text-study" />Water · last 14 days</h2>} action={<span className="text-xs muted num">target {(t.waterMl / 1000).toFixed(1)} L a day</span>}>
          <div className="grid md:grid-cols-[auto_1fr] gap-6 items-center">
            <div className="flex flex-col items-center gap-3 px-2">
              <WaterTank ml={draft.waterMl} target={t.waterMl} size={200} />
              <div className="text-center">
                <p className="num text-lg font-semibold">{(draft.waterMl / 1000).toFixed(2)} <span className="text-sm muted font-normal">/ {(t.waterMl / 1000).toFixed(1)} L</span></p>
                <p className="text-xs muted">{date === today ? "today" : new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · {draft.waterMl >= t.waterMl ? "target reached" : `${((t.waterMl - draft.waterMl) / 1000).toFixed(2)} L to go`}</p>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-sm" onClick={() => set("waterMl", Math.max(0, draft.waterMl - 250))} disabled={draft.waterMl <= 0} aria-label="Remove a glass (250 ml)">− 250 ml</button>
                <button className="btn btn-sm btn-primary" onClick={() => set("waterMl", draft.waterMl + 250)} aria-label="Add a glass (250 ml)">+ 250 ml</button>
              </div>
            </div>
            <div className="min-w-0">
              <Summary items={stats(series.water, (n) => `${(n / 1000).toFixed(2)} L`, { last: "Latest", hit: (v) => v >= t.waterMl, hitLabel: "On target" })} />
              <TimeChart data={series.water} kind="bar" color="var(--area-study)" colorOf={(v) => waterTone(v, t.waterMl)} target={t.waterMl} format={(n) => `${(n / 1000).toFixed(2)} L`} tickFormat={(n) => `${+(n / 1000).toFixed(1)}L`} height={200} empty="Tap + 250 ml or the glasses above to start" />
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] muted">
                {[["var(--danger)", "under 30%"], ["var(--warn)", "30–60%"], ["var(--success)", "60–99%"], ["var(--area-study)", "target reached"]].map(([c, l]) => (
                  <span key={l} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: c }} />{l}</span>
                ))}
              </div>
            </div>
          </div>
        </Card>
        <Card title={<h2 className="card-title flex items-center gap-2"><Footprints size={16} className="text-fitness" />Steps · last 14 days</h2>} action={<span className="text-xs muted num">target {t.steps.toLocaleString()}</span>}>
          <Summary items={stats(series.steps, (n) => Math.round(n).toLocaleString(), { last: "Latest", hit: (v) => v >= t.steps, hitLabel: "On target" })} />
          <TimeChart data={series.steps} kind="line" zero color="var(--area-fitness)" target={t.steps} format={(n) => `${Math.round(n).toLocaleString()} steps`} empty="Log steps above to see the trend" />
        </Card>
        <Card title={<h2 className="card-title flex items-center gap-2"><Dumbbell size={16} className="text-fitness" />Workout · last 14 days</h2>} action={<span className="text-xs muted num">{series.weekWorkout}/{t.workoutMinWeek} min this week</span>}>
          <Summary items={stats(series.workout, (n) => `${Math.round(n)} min`, { last: "Latest", best: true })} />
          <TimeChart data={series.workout} kind="bar" color="var(--area-fitness)" format={(n) => `${Math.round(n)} min`} empty="Log a workout above to see it here" />
        </Card>
        <Card title={<h2 className="card-title flex items-center gap-2"><Smile size={16} className="text-mind" />Mood · last 14 days</h2>}>
          <Summary items={stats(series.mood, (n) => MOODS[Math.round(n)] ?? round1(n).toString(), { last: "Latest", avgFormat: (n) => `${round1(n)} / 5` })} />
          <TimeChart data={series.mood} kind="line" color="var(--area-mind)" min={1} max={5} yLabels={MOODS} format={(n) => `${MOODS[n] ?? n} (${n}/5)`} empty="Rate your mood above to see the trend" />
        </Card>
        <Card title={<h2 className="card-title flex items-center gap-2"><ScaleIcon size={16} className="text-life" />Weight · last 30 days</h2>}>
          <Summary items={weightStats(series.weights)} />
          <TimeChart data={series.weights} kind="line" color="var(--area-life)" format={(n) => `${round1(n)} kg`} tickFormat={(n) => `${round1(n)}`} empty="Log your weight above to see the trend" />
        </Card>
      </div>
    </>
  );
}
