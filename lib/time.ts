import { fromZonedTime } from "date-fns-tz";

/** Parts of an instant as seen on a wall clock in `tz`. */
export function zonedParts(tz: string, at: Date = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  const dows = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    dow: dows.indexOf(p.weekday),
  };
}

export const localDate = (tz: string, at?: Date) => zonedParts(tz, at).date;

/** Wall-clock date + time in `tz` → UTC instant. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  return fromZonedTime(`${date}T${time}:00`, tz);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dowOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function hhmm(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Local browser date as YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400000);
}

export function startOfWeek(date: string, weekStartsOn = 1): string {
  const dow = dowOf(date);
  const diff = (dow - weekStartsOn + 7) % 7;
  return addDays(date, -diff);
}

type Schedule = {
  repeat: "once" | "daily" | "weekdays" | "weekly" | "hourly";
  time: string;
  days: number[];
  onDate: string | null;
  untilTime: string | null;
};

/** Next instant (strictly after `after`) a reminder should fire, or null. */
export function nextFire(s: Schedule, tz: string, after: Date): Date | null {
  if (s.repeat === "once") {
    if (!s.onDate) return null;
    const at = zonedToUtc(s.onDate, s.time, tz);
    return at > after ? at : null;
  }
  const start = zonedParts(tz, after).date;
  for (let i = 0; i < 9; i++) {
    const date = addDays(start, i);
    const dow = dowOf(date);
    if (s.repeat === "weekdays" && (dow === 0 || dow === 6)) continue;
    if (s.repeat === "weekly" && !s.days.includes(dow)) continue;
    const times: string[] = [];
    if (s.repeat === "hourly") {
      const from = minutesOf(s.time);
      const to = s.untilTime ? minutesOf(s.untilTime) : 22 * 60;
      for (let m = from; m <= to; m += 60) times.push(hhmm(m));
    } else times.push(s.time);
    for (const t of times) {
      const at = zonedToUtc(date, t, tz);
      if (at > after) return at;
    }
  }
  return null;
}

/** ISO instant → the browser's local YYYY-MM-DD. */
export function isoToLocalDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
