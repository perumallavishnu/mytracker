"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Flame, Zap, CheckCircle2, Play, Droplet, ArrowRight, Clock, BellRing, ListTodo, Plus, Moon } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import {
  AREA_LIST, AREA_META, areaVar, buildLogMap, dayCompletion, focusMinutes, goalProgress, habitStreak, isScheduled, logKey,
  monthDays, overallStreak, STREAK_THRESHOLD, wheelSeries, xpTotals, yearElapsed,
} from "@/lib/stats";
import { today as todayStr, startOfWeek, isoToLocalDate } from "@/lib/time";
import { Card, CountUp, Ring, Bar, Figure, AreaTag } from "@/components/ui";
import { Radar, Heatmap, StreakCalendar } from "@/components/charts";
import { HabitRow } from "@/components/habit-row";
import { useTimer } from "@/components/timer";
import type { HealthLog } from "@/lib/db/schema";

gsap.registerPlugin(useGSAP);

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Today() {
  const { data, error } = useStore();
  const root = useRef<HTMLDivElement>(null);
  const timer = useTimer();
  const [quick, setQuick] = useState("");

  const today = todayStr();
  const month = today.slice(0, 7);
  const calc = useMemo(() => {
    if (!data) return null;
    const logs = buildLogMap(data.logs);
    const active = data.habits.filter((h) => !h.archived);
    const todays = active.filter((h) => isScheduled(h, today));
    return {
      logs,
      active,
      todays,
      completion: dayCompletion(active, today, logs),
      streak: overallStreak(active, logs, today),
      xp: xpTotals(data, logs, today),
      wheel: wheelSeries(data, logs, today),
      focusToday: focusMinutes(data, today, today),
      focusWeek: focusMinutes(data, startOfWeek(today), today),
    };
  }, [data, today]);

  useGSAP(
    () => {
      if (!calc) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-tile]", { autoAlpha: 0, y: 14, duration: 0.5, ease: "expo.out", stagger: { each: 0.04, grid: "auto" }, clearProps: "all" });
      });
    },
    { scope: root, dependencies: [!!calc] },
  );

  if (error) return <div className="card p-8 text-center"><h2 className="font-semibold">Couldn&apos;t load your board</h2><p className="muted text-sm mt-1">{error.message}</p></div>;
  if (!data || !calc) return <Skeleton />;

  const { logs, todays, completion, streak, xp, wheel, focusToday } = calc;
  const t = data.settings.targets;
  const health: HealthLog | undefined = data.health.find((h) => h.date === today);
  const water = health?.waterMl ?? 0;
  const addWater = (ml: number) => db.upsert("health", { date: today, waterMl: Math.max(0, water + ml), meals: health?.meals ?? [] });

  const axes = AREA_LIST.map((a) => ({ label: AREA_META[a].short, color: areaVar(a) }));
  const series = [
    { key: "week", label: "This week", color: "var(--area-work)", values: AREA_LIST.map((a) => wheel.thisWeek[a]) },
    { key: "last", label: "Last week", color: "var(--area-fitness)", values: AREA_LIST.map((a) => wheel.lastWeek[a]) },
    { key: "month", label: "30 days", color: "var(--area-food)", values: AREA_LIST.map((a) => wheel.month[a]) },
  ];
  const balance = Math.round(AREA_LIST.reduce((s, a) => s + wheel.thisWeek[a], 0) / AREA_LIST.length);
  const weakest = [...AREA_LIST].sort((a, b) => wheel.thisWeek[a] - wheel.thisWeek[b])[0];

  const openTasks = data.tasks.filter((x) => x.status !== "done");
  const todayTasks = openTasks
    .filter((x) => !x.dueAt || (isoToLocalDate(x.dueAt) ?? "") <= today)
    .sort((a, b) => a.priority - b.priority || (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"))
    .slice(0, 6);

  const now = Date.now();
  const upcoming = [
    ...data.reminders.filter((r) => r.active && r.nextAt && new Date(r.nextAt).getTime() - now < 36 * 3600e3).map((r) => ({ id: r.id, at: r.nextAt!, title: r.title, kind: "Reminder", href: "/reminders", icon: BellRing })),
    ...openTasks.filter((x) => x.dueAt && new Date(x.dueAt).getTime() > now - 3600e3 && new Date(x.dueAt).getTime() - now < 48 * 3600e3).map((x) => ({ id: x.id, at: x.dueAt!, title: x.title, kind: "Task due", href: "/tasks", icon: ListTodo })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 6);

  const yearGoals = data.goals.filter((g) => g.status !== "paused").slice(0, 4);
  const heatRows = calc.active.map((h) => ({ id: h.id, label: h.name, color: areaVar(h.area) }));
  const days = monthDays(month);
  const rings: { area: "fitness" | "study" | "sleep" | "mind"; label: string }[] = [
    { area: "fitness", label: "Fitness" },
    { area: "study", label: "Study" },
    { area: "sleep", label: "Sleep" },
    { area: "mind", label: "Mind" },
  ];

  return (
    <div ref={root} className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold">{greeting()}{data.settings.name ? `, ${data.settings.name}` : ""}</h1>
          <p className="muted text-sm mt-1">
            {completion.total ? `${completion.done} of ${completion.total} habits done` : "No habits scheduled today"} · {focusToday} focus min · weakest area this week: <span className="text-ink font-medium">{AREA_META[weakest].label}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => addWater(250)}><Droplet size={16} className="text-study" /> +250 ml</button>
          <button className="btn btn-primary" onClick={() => timer.start({ mode: "pomodoro", minutes: 25, label: "Deep work", area: "work" })} disabled={timer.t.status !== "idle"}>
            <Play size={16} /> {timer.t.status === "idle" ? "Start 25-min focus" : "Timer running"}
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div data-tile className="card p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <span className="grid place-items-center size-10 sm:size-12 rounded-2xl bg-accent-soft text-accent shrink-0"><Zap size={22} /></span>
          <div className="min-w-0">
            <div className="text-xs muted font-medium">Total XP · level {xp.level}</div>
            <CountUp value={xp.total} className="text-[22px] sm:text-[26px] font-semibold leading-tight" />
            <div className="text-xs faint num">+{xp.week.toLocaleString()} this week</div>
          </div>
        </div>
        <div data-tile className="card p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <Ring value={completion.rate} size={48} stroke={5} label={`Today ${Math.round(completion.rate * 100)}% complete`} />
          <div className="min-w-0">
            <div className="text-xs muted font-medium">Today&apos;s completion</div>
            <CountUp value={Math.round(completion.rate * 100)} suffix="%" className="text-[22px] sm:text-[26px] font-semibold leading-tight" />
            <div className="text-xs faint">partial counts included</div>
          </div>
        </div>
        <div data-tile className="card p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <span className="grid place-items-center size-10 sm:size-12 rounded-2xl shrink-0" style={{ background: "color-mix(in srgb, var(--area-life) 16%, transparent)", color: "var(--area-life)" }}><Flame size={24} /></span>
          <div className="min-w-0">
            <div className="text-xs muted font-medium">Current streak</div>
            <div className="text-[22px] sm:text-[26px] font-semibold leading-tight"><CountUp value={streak.current} /> <span className="text-sm muted font-normal">days</span></div>
            <div className="text-xs faint num">best {streak.best}<span className="hidden sm:inline" title="A day counts toward the streak once this share of habits is done"> · bar {Math.round(STREAK_THRESHOLD * 100)}%</span></div>
          </div>
        </div>
        <div data-tile className="card p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <span className="grid place-items-center size-10 sm:size-12 rounded-2xl shrink-0" style={{ background: "color-mix(in srgb, var(--success) 16%, transparent)", color: "var(--success)" }}><CheckCircle2 size={24} /></span>
          <div className="min-w-0">
            <div className="text-xs muted font-medium">Habits completed</div>
            <div className="text-[22px] sm:text-[26px] font-semibold leading-tight num"><CountUp value={completion.done} /> <span className="text-base muted">/ {completion.total}</span></div>
            <div className="text-xs faint">today</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card title="Life balance" action={<span className="chip num">balance {balance}</span>} className="lg:col-span-5" bodyClass="pt-0">
          <Radar axes={axes} series={series} />
        </Card>

        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card title="Progress this week" action={<Link href="/health" className="btn btn-ghost btn-sm">Details</Link>}>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3">
              {rings.map((r) => (
                <div key={r.area} className="flex flex-col items-center gap-2">
                  <Ring value={wheel.thisWeek[r.area] / 100} size={78} stroke={7} color={areaVar(r.area)} label={`${r.label} ${wheel.thisWeek[r.area]}%`}>
                    <span className="num text-[15px] font-semibold">{wheel.thisWeek[r.area]}%</span>
                  </Ring>
                  <span className="text-xs muted font-medium">{r.label}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1.5"><span className="muted font-medium">Overall progress today</span><span className="num font-semibold">{Math.round(completion.rate * 100)}%</span></div>
                <Bar value={completion.rate} />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5"><span className="muted font-medium">Focus today</span><span className="num">{focusToday} / {t.focusMinDay} min</span></div>
                <Bar value={focusToday / t.focusMinDay} color="var(--area-skills)" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5"><span className="muted font-medium">Water</span><span className="num">{(water / 1000).toFixed(2)} / {(t.waterMl / 1000).toFixed(1)} L</span></div>
                <Bar value={water / t.waterMl} color="var(--area-study)" />
              </div>
            </div>
          </Card>
          <Card title="Last night" action={<Link href="/health" className="btn btn-ghost btn-sm">Log</Link>} bodyClass="flex items-center gap-4">
            <span className="grid place-items-center size-11 rounded-2xl shrink-0" style={{ background: "color-mix(in srgb, var(--area-sleep) 16%, transparent)", color: "var(--area-sleep)" }}><Moon size={20} /></span>
            {health?.sleepHours != null ? (
              <div className="flex-1">
                <div className="num text-xl font-semibold">{health.sleepHours} h <span className="text-sm muted font-normal">of {t.sleepHours} h</span></div>
                <Bar value={health.sleepHours / t.sleepHours} color="var(--area-sleep)" height={6} className="mt-1.5" />
              </div>
            ) : (
              <p className="text-sm muted flex-1">Sleep not logged yet. Two taps on the Health page.</p>
            )}
          </Card>
        </div>

        <Card title="Today's checklist" action={<Link href="/habits" className="btn btn-ghost btn-sm">All habits</Link>} className="lg:col-span-3 lg:row-span-2" bodyClass="px-2">
          {todays.length === 0 ? (
            <p className="text-sm muted px-3">Nothing scheduled. Add habits on the Habits page.</p>
          ) : (
            <div className="space-y-0.5">
              {todays.map((h) => <HabitRow key={h.id} habit={h} date={today} logs={logs} streak={habitStreak(h, logs, today)} compact />)}
            </div>
          )}
        </Card>

        <Card title="Streak calendar" action={<span className="text-xs muted">{new Date(`${month}-15`).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>} className="lg:col-span-4">
          <StreakCalendar month={month} today={today} threshold={STREAK_THRESHOLD} rate={(d) => { const c = dayCompletion(calc.active, d, logs); return c.total ? c.rate : null; }} />
          <div className="flex gap-4 mt-3 text-xs muted">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-accent" /> Streak day</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 32%, transparent)" }} /> Partial (deeper = closer)</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ boxShadow: "inset 0 0 0 1.5px var(--accent)" }} /> Today</span>
          </div>
        </Card>

        <Card title="Monthly habit heatmap" className="lg:col-span-5" action={<Link href="/habits" className="btn btn-ghost btn-sm">Open</Link>}>
          {heatRows.length === 0 ? (
            <div>
              <div className="opacity-60" aria-hidden>
                <Heatmap rows={Array.from({ length: 5 }, (_, k) => ({ id: `empty-${k}`, label: ["Habit one", "Habit two", "Habit three", "Habit four", "Habit five"][k] }))} days={days} todayKey={today} value={(_, d) => (d > today ? null : 0)} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 mt-3 rounded-xl border border-dashed border-line px-3.5 py-2.5">
                <p className="text-sm"><span className="font-medium">No habits yet.</span> <span className="muted">Each habit gets a row, and every day you do it fills a box.</span></p>
                <Link href="/habits" className="btn btn-primary btn-sm"><Plus size={14} /> Add a habit</Link>
              </div>
            </div>
          ) : (
            <Heatmap
              rows={heatRows}
              days={days}
              todayKey={today}
              value={(id, d) => {
                const h = calc.active.find((x) => x.id === id)!;
                if (d > today || !isScheduled(h, d)) return null;
                return Math.min(1, (logs.get(logKey(id, d)) ?? 0) / h.target);
              }}
              onCell={(id, d) => {
                const h = calc.active.find((x) => x.id === id)!;
                const c = logs.get(logKey(id, d)) ?? 0;
                db.logHabit(id, d, c >= h.target ? 0 : h.target);
              }}
            />
          )}
          <div className="flex items-center gap-1.5 mt-3 text-[11px] faint">
            Less {[0, 0.25, 0.5, 0.75, 1].map((v) => <span key={v} className="size-3 rounded-[3px]" style={{ background: v ? `color-mix(in srgb, var(--accent) ${25 + v * 75}%, var(--surface-3))` : "var(--surface-3)" }} />)} More
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="Today's tasks" action={<Link href="/tasks" className="btn btn-ghost btn-sm">All tasks</Link>} bodyClass="px-2">
          <form
            className="px-2 mb-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!quick.trim()) return;
              db.create("tasks", { id: uid(), title: quick.trim(), notes: "", list: "work", area: "work", priority: 2, status: "todo", dueAt: null, durationMin: 25, remindBeforeMin: null, remindEmail: false, remindedAt: null, checklist: [], completedAt: null, sort: 0, createdAt: new Date().toISOString() });
              setQuick("");
            }}
          >
            <div className="relative">
              <Plus size={15} className="absolute left-3 top-1/2 -translate-y-1/2 faint" aria-hidden />
              <input className="input pl-9 h-9" placeholder="Add a task for today" value={quick} onChange={(e) => setQuick(e.target.value)} aria-label="New task" />
            </div>
          </form>
          {todayTasks.length === 0 ? (
            <p className="text-sm muted px-3 py-2">Clear. Pull something from your goals.</p>
          ) : (
            todayTasks.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-3 py-2 rounded-xl row-hover group">
                <button type="button" role="checkbox" aria-checked={false} aria-label={`Complete ${x.title}`} className="check" onClick={() => db.update("tasks", x.id, { status: "done", completedAt: new Date().toISOString() })} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm truncate">{x.title}</span>
                  <span className="block text-[11px] faint num">{x.dueAt ? new Date(x.dueAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) + " · " : ""}{x.durationMin} min</span>
                </span>
                {x.priority === 1 && <span className="chip !text-danger">P1</span>}
                <button className="btn btn-ghost btn-sm btn-icon opacity-60 group-hover:opacity-100" aria-label={`Start timer for ${x.title}`} onClick={() => timer.start({ mode: "countdown", minutes: x.durationMin, label: x.title, area: x.area, taskId: x.id })} disabled={timer.t.status !== "idle"}>
                  <Play size={14} />
                </button>
              </div>
            ))
          )}
        </Card>

        <Card title="Coming up" action={<Link href="/reminders" className="btn btn-ghost btn-sm">Reminders</Link>} bodyClass="px-2">
          {upcoming.length === 0 ? (
            <p className="text-sm muted px-3 py-2">No reminders in the next day and a half.</p>
          ) : (
            upcoming.map((u) => (
              <Link key={u.kind + u.id} href={u.href} className="flex items-center gap-3 px-3 py-2.5 rounded-xl row-hover">
                <span className="grid place-items-center size-8 rounded-lg bg-surface-3 text-ink-2 shrink-0"><u.icon size={15} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm truncate">{u.title}</span>
                  <span className="block text-[11px] faint">{u.kind}</span>
                </span>
                <span className="text-xs num muted flex items-center gap-1"><Clock size={12} />{new Date(u.at).toLocaleString(undefined, { weekday: isoToLocalDate(u.at) === today ? undefined : "short", hour: "2-digit", minute: "2-digit" })}</span>
              </Link>
            ))
          )}
        </Card>

        <Card title={`Year goals ${yearGoals[0]?.year ?? ""}`} action={<Link href="/goals" className="btn btn-ghost btn-sm">Goals <ArrowRight size={14} /></Link>}>
          {yearGoals.length === 0 ? (
            <div className="flex items-center gap-4"><div className="w-24"><Figure name="elevator" label="Floors" /></div><p className="text-sm muted">Set 3–6 goals for the year and break each into milestones.</p></div>
          ) : (
            <div className="space-y-4">
              {yearGoals.map((g) => {
                const p = goalProgress(g.id, data);
                const expected = Math.round(yearElapsed(g.year, today) * 100);
                return (
                  <div key={g.id}>
                    <div className="flex items-center justify-between gap-2 text-sm mb-1.5">
                      <span className="truncate font-medium">{g.title}</span>
                      <span className="num text-xs muted shrink-0">{p}%</span>
                    </div>
                    <Bar value={p / 100} color={areaVar(g.area)} height={6} />
                    <div className="flex justify-between mt-1"><AreaTag area={g.area} className="!h-5 !text-[11px]" />{p < expected && g.year === Number(today.slice(0, 4)) && <span className="text-[11px] text-warn">behind pace ({expected}%)</span>}</div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-10 w-72" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24" />)}</div>
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="skeleton h-[460px] lg:col-span-5" />
        <div className="skeleton h-[460px] lg:col-span-4" />
        <div className="skeleton h-[460px] lg:col-span-3" />
      </div>
    </div>
  );
}
