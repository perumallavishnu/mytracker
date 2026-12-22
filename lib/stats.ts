import type { Store } from "@/lib/client/store";
import type { Area, Habit, HealthLog } from "@/lib/db/schema";
import { addDays, dowOf, startOfWeek, daysBetween, isoToLocalDate } from "@/lib/time";

export const AREA_META: Record<Area, { label: string; short: string }> = {
  work: { label: "Work", short: "Work" },
  skills: { label: "Skills", short: "Skills" },
  study: { label: "Study", short: "Study" },
  fitness: { label: "Fitness", short: "Fitness" },
  food: { label: "Food", short: "Food" },
  sleep: { label: "Sleep", short: "Sleep" },
  mind: { label: "Mind", short: "Mind" },
  life: { label: "Life & people", short: "Life" },
};
export const AREA_LIST = Object.keys(AREA_META) as Area[];
export const areaVar = (a: Area | string) => `var(--area-${a})`;

/** A day counts toward the streak when at least this share of scheduled habits is done. */
export const STREAK_THRESHOLD = 0.7;

export type LogMap = Map<string, number>; // `${habitId}|${date}` → count
export const logKey = (habitId: string, date: string) => `${habitId}|${date}`;

export function buildLogMap(logs: Store["logs"]): LogMap {
  const m: LogMap = new Map();
  for (const [h, d, c] of logs) m.set(logKey(h, d), c);
  return m;
}

const createdDate = (h: Habit) => h.createdAt.slice(0, 10);

export function isScheduled(h: Habit, date: string) {
  return !h.archived && h.days.includes(dowOf(date)) && date >= createdDate(h);
}

export function habitDone(h: Habit, date: string, logs: LogMap) {
  return (logs.get(logKey(h.id, date)) ?? 0) >= h.target;
}

export function dayCompletion(habits: Habit[], date: string, logs: LogMap) {
  const sched = habits.filter((h) => isScheduled(h, date));
  if (!sched.length) return { done: 0, total: 0, rate: 0 };
  let partial = 0;
  let done = 0;
  for (const h of sched) {
    const c = Math.min(logs.get(logKey(h.id, date)) ?? 0, h.target);
    partial += c / h.target;
    if (c >= h.target) done++;
  }
  return { done, total: sched.length, rate: partial / sched.length };
}

/** Consecutive scheduled days a habit was done. Today doesn't break it until it's over. */
export function habitStreak(h: Habit, logs: LogMap, today: string) {
  let streak = 0;
  let d = today;
  if (!habitDone(h, d, logs)) d = addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    if (d < createdDate(h)) break;
    if (isScheduled(h, d)) {
      if (habitDone(h, d, logs)) streak++;
      else break;
    }
    d = addDays(d, -1);
  }
  return streak;
}

export function overallStreak(habits: Habit[], logs: LogMap, today: string) {
  const good = (d: string) => {
    const c = dayCompletion(habits, d, logs);
    return c.total === 0 ? null : c.rate >= STREAK_THRESHOLD;
  };
  let current = 0;
  let d = today;
  if (good(d) !== true) d = addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    const g = good(d);
    if (g === false) break;
    if (g === true) current++;
    d = addDays(d, -1);
  }
  // Best streak over the window we hold
  let best = 0;
  let run = 0;
  for (let i = 400; i >= 0; i--) {
    const g = good(addDays(today, -i));
    if (g === true) best = Math.max(best, ++run);
    else if (g === false) run = 0;
  }
  return { current, best: Math.max(best, current) };
}

export const XP = { habit: 10, task: 20, urgentTask: 30, focusMin: 1, topic: 25, milestone: 60, healthDay: 15 };

export function xpTotals(s: Store, logs: LogMap, today: string) {
  const habitById = new Map(s.habits.map((h) => [h.id, h]));
  const weekStart = startOfWeek(today);
  let total = 0;
  let week = 0;
  const add = (n: number, date?: string | null) => {
    total += n;
    if (date && date >= weekStart) week += n;
  };
  for (const [hid, date, c] of s.logs) {
    const h = habitById.get(hid);
    if (h && c >= h.target) add(XP.habit, date);
  }
  for (const t of s.tasks) if (t.status === "done") add(t.priority === 1 ? XP.urgentTask : XP.task, isoToLocalDate(t.completedAt));
  for (const f of s.focus) add(f.minutes * XP.focusMin, f.date);
  for (const t of s.topics) if (t.status === "done") add(XP.topic);
  for (const m of s.milestones) if (m.done) add(XP.milestone);
  for (const h of s.health) if (healthComplete(h)) add(XP.healthDay, h.date);
  const level = Math.floor(Math.sqrt(total / 120)) + 1;
  const floor = 120 * (level - 1) ** 2;
  const ceil = 120 * level ** 2;
  return { total, week, level, levelProgress: (total - floor) / (ceil - floor), toNext: ceil - total };
}

export const healthComplete = (h: HealthLog) => h.sleepHours != null && h.waterMl > 0 && (h.meals.length > 0 || h.mood != null);

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** 0–100 score for each life area over [from, to] (inclusive). */
export function areaScores(s: Store, logs: LogMap, from: string, to: string): Record<Area, number> {
  const t = s.settings.targets;
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const n = days.length;
  const inRange = (d?: string | null) => !!d && d >= from && d <= to;
  const health = s.health.filter((h) => inRange(h.date));
  const focusBy = (a: Area) => s.focus.filter((f) => f.area === a && inRange(f.date)).reduce((x, f) => x + f.minutes, 0);
  const weekFrac = n / 7;

  const comps: Record<Area, (number | null)[]> = { work: [], skills: [], study: [], fitness: [], food: [], sleep: [], mind: [], life: [] };

  for (const a of AREA_LIST) {
    const hs = s.habits.filter((h) => h.area === a && !h.archived);
    let due = 0;
    let got = 0;
    for (const h of hs)
      for (const d of days)
        if (isScheduled(h, d)) {
          due++;
          got += Math.min(logs.get(logKey(h.id, d)) ?? 0, h.target) / h.target;
        }
    if (due) comps[a].push(got / due);
  }

  // Work: tasks closed vs. due, plus focus time
  const workDone = s.tasks.filter((x) => x.area === "work" && x.status === "done" && inRange(isoToLocalDate(x.completedAt))).length;
  const workMissed = s.tasks.filter((x) => x.area === "work" && x.status !== "done" && x.dueAt && inRange(isoToLocalDate(x.dueAt)) && isoToLocalDate(x.dueAt)! < to).length;
  if (workDone + workMissed) comps.work.push(workDone / (workDone + workMissed));
  const workMin = focusBy("work");
  if (workMin) comps.work.push(clamp01(workMin / (t.focusMinDay * 5 * weekFrac)));

  const skillMin = focusBy("skills");
  if (skillMin) comps.skills.push(clamp01(skillMin / (180 * weekFrac)));

  const studyMin = focusBy("study");
  if (studyMin) comps.study.push(clamp01(studyMin / (t.studyHoursWeek * 60 * weekFrac)));

  const workout = health.reduce((x, h) => x + h.workoutMin, 0) + focusBy("fitness");
  if (health.length || workout) comps.fitness.push(clamp01(workout / (t.workoutMinWeek * weekFrac)));
  const steps = avg(health.filter((h) => h.steps != null).map((h) => h.steps!));
  if (steps != null) comps.fitness.push(clamp01(steps / t.steps));

  const water = avg(health.filter((h) => h.waterMl > 0).map((h) => h.waterMl));
  if (water != null) comps.food.push(clamp01(water / t.waterMl));
  const meals = health.flatMap((h) => h.meals);
  if (meals.length) comps.food.push(avg(meals.map((m) => (m.kind === "whole" ? 1 : m.kind === "balanced" ? 0.75 : 0.2)))!);
  const protein = avg(health.filter((h) => h.meals.length).map((h) => h.meals.reduce((x, m) => x + (m.protein || 0), 0)));
  if (protein) comps.food.push(clamp01(protein / t.proteinG));

  const sleep = avg(health.filter((h) => h.sleepHours != null).map((h) => h.sleepHours!));
  if (sleep != null) comps.sleep.push(clamp01(1 - Math.abs(sleep - t.sleepHours) / t.sleepHours) ** 1.5);
  const sq = avg(health.filter((h) => h.sleepQuality != null).map((h) => h.sleepQuality!));
  if (sq != null) comps.sleep.push(sq / 5);

  const mood = avg(health.filter((h) => h.mood != null).map((h) => h.mood!));
  if (mood != null) comps.mind.push(mood / 5);
  const energy = avg(health.filter((h) => h.energy != null).map((h) => h.energy!));
  if (energy != null) comps.mind.push(energy / 5);

  const out = {} as Record<Area, number>;
  for (const a of AREA_LIST) {
    const c = comps[a].filter((x): x is number => x != null);
    out[a] = c.length ? Math.round(clamp01(avg(c)!) * 100) : 0;
  }
  return out;
}

export function wheelSeries(s: Store, logs: LogMap, today: string) {
  const ws = startOfWeek(today);
  const thisWeek = areaScores(s, logs, ws, today);
  const lastWeek = areaScores(s, logs, addDays(ws, -7), addDays(ws, -1));
  const month = areaScores(s, logs, addDays(today, -29), today);
  return { thisWeek, lastWeek, month };
}

export function focusMinutes(s: Store, from: string, to: string) {
  return s.focus.filter((f) => f.date >= from && f.date <= to).reduce((a, f) => a + f.minutes, 0);
}

export function monthDays(month: string /* YYYY-MM */) {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function goalProgress(goalId: string, s: Store) {
  const ms = s.milestones.filter((m) => m.goalId === goalId);
  const g = s.goals.find((x) => x.id === goalId);
  if (g?.status === "done") return 100;
  if (!ms.length) return g?.progress ?? 0;
  return Math.round((ms.filter((m) => m.done).length / ms.length) * 100);
}

export function trackProgress(trackId: string, s: Store) {
  const ts = s.topics.filter((t) => t.trackId === trackId);
  if (!ts.length) return 0;
  const w = { todo: 0, learning: 0.35, review: 0.7, done: 1 } as const;
  return Math.round((ts.reduce((a, t) => a + w[t.status], 0) / ts.length) * 100);
}

export function yearElapsed(year: number, today: string) {
  const total = daysBetween(`${year}-01-01`, `${year + 1}-01-01`);
  return clamp01(daysBetween(`${year}-01-01`, today) / total);
}
