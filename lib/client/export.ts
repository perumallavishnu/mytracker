"use client";
/**
 * Export everything to a formatted Excel workbook, plus a high-resolution PNG of each vision board.
 * Heavy libraries (exceljs, html-to-image) load only when an export starts.
 */
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type * as T from "@/lib/db/schema";
import type { Store, LogTuple } from "@/lib/client/store";
import { AREA_LIST, AREA_META, buildLogMap, habitStreak, isScheduled, habitDone, xpTotals, areaScores, goalProgress, trackProgress, healthComplete } from "@/lib/stats";
import { addDays, localDate, startOfWeek, zonedParts } from "@/lib/time";
import { BoardSnapshot, boardBounds, SNAPSHOT_PAD, type Item } from "@/components/board/canvas";

export type ExportData = {
  exportedAt: string;
  settings: T.Settings;
  habits: T.Habit[];
  habitLogs: { habitId: string; date: string; count: number }[];
  tasks: T.Task[];
  focus: T.FocusSession[];
  tracks: T.StudyTrack[];
  topics: T.StudyTopic[];
  goals: T.Goal[];
  milestones: T.Milestone[];
  health: T.HealthLog[];
  reminders: T.Reminder[];
  reviews: T.Review[];
  notifications: T.Notification[];
  boards: T.Board[];
};

export type Progress = (step: string) => void;
export type BoardImage = { name: string; blob: Blob; width: number; height: number };

export async function fetchExport(): Promise<ExportData> {
  const res = await fetch("/api/export", { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Export failed (${res.status})`);
  return res.json();
}

/* ─────────────────────────── Board → PNG ─────────────────────────── */

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Render a board to a crisp PNG: 3x resolution where the browser allows (capped by canvas limits). */
export async function renderBoard(items: Item[]): Promise<{ blob: Blob; width: number; height: number }> {
  const { toCanvas } = await import("html-to-image");
  const b = boardBounds(items) ?? { x: 0, y: 0, w: 600, h: 400 };
  const w = Math.ceil(b.w + SNAPSHOT_PAD * 2);
  const h = Math.ceil(b.h + SNAPSHOT_PAD * 2);
  const maxPixels = isIOS() ? 16e6 : 60e6;
  const maxSide = 16000;
  const ratio = Math.max(1, Math.min(3, Math.sqrt(maxPixels / (w * h)), maxSide / w, maxSide / h));

  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:-10;pointer-events:none;opacity:0`;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(createElement(BoardSnapshot, { items })));
    // Wait for images and fonts so the picture is complete.
    await Promise.all(Array.from(host.querySelectorAll("img")).map((img) => (img.complete ? img.decode().catch(() => {}) : new Promise((r) => { img.onload = img.onerror = r; }))));
    await document.fonts.ready;
    const node = host.firstElementChild as HTMLElement;
    const canvas = await toCanvas(node, {
      pixelRatio: ratio,
      width: w,
      height: h,
      backgroundColor: getComputedStyle(document.body).backgroundColor,
      style: { opacity: "1" },
      skipAutoScale: true,
    });
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((x) => (x ? res(x) : rej(new Error("Could not encode the board image"))), "image/png"));
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    root.unmount();
    host.remove();
  }
}

/** A smaller copy for embedding in the workbook. */
async function downscale(blob: Blob, maxW: number): Promise<{ dataUrl: string; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, maxW / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL("image/png"), width: c.width, height: c.height };
}

/* ─────────────────────────── Workbook ─────────────────────────── */

type ExcelJSNS = typeof import("exceljs");
type Worksheet = import("exceljs").Worksheet;

const hex = (c: string) => "FF" + c.replace("#", "").toUpperCase();
const PAL = { ink: "#14213D", ink2: "#4B5675", faint: "#8A93AD", line: "#E3E8F2", soft: "#F4F7FC", accent: "#2F6BFF", accentSoft: "#E8EFFF", good: "#16A34A", warn: "#D97706" };
const AREA_HEX: Record<string, string> = { work: "#2F6BFF", skills: "#9A4DFF", study: "#0AA6C9", fitness: "#5FA30F", food: "#D98A00", sleep: "#5B5FF0", mind: "#E0418F", life: "#EF6A1A" };

/** Wall-clock time in the user's zone, as an Excel date (Excel has no time zones). */
function localDateTime(iso: string | null | undefined, tz: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(+d)) return null;
  const p = zonedParts(tz, d);
  const [y, m, dd] = p.date.split("-").map(Number);
  const [hh, mm] = p.time.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, dd, hh, mm));
}
const dayDate = (ymd: string | null | undefined) => {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

function toStore(d: ExportData): Store {
  return {
    settings: d.settings,
    env: { email: null, auth: true, cron: true, tzValid: true },
    habits: d.habits,
    logs: d.habitLogs.map((l) => [l.habitId, l.date, l.count] as LogTuple),
    tasks: d.tasks,
    focus: d.focus,
    tracks: d.tracks,
    topics: d.topics,
    goals: d.goals,
    milestones: d.milestones,
    health: d.health,
    reminders: d.reminders,
    reviews: d.reviews,
    boards: d.boards.map((b) => ({ id: b.id, name: b.name, sort: b.sort, updatedAt: String(b.updatedAt) })),
  };
}

type Col = { header: string; key: string; width: number; fmt?: string };
/** A data sheet as a real Excel table: banded rows, filters, frozen header. */
function tableSheet(wb: InstanceType<ExcelJSNS["Workbook"]>, name: string, cols: Col[], rows: (string | number | boolean | Date | null)[][], color = PAL.accent) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }], properties: { tabColor: { argb: hex(color) } }, pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width, style: c.fmt ? { numFmt: c.fmt } : {} }));
  if (!rows.length) rows = [cols.map((_, i) => (i === 0 ? "No entries" : null))];
  ws.addTable({
    name: name.replace(/[^A-Za-z0-9]/g, "") + "Table",
    ref: "A1",
    headerRow: true,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: cols.map((c) => ({ name: c.header, filterButton: true })),
    rows: rows.map((r) => r.map((v) => (v === null || v === undefined ? "" : v))),
  });
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).height = 22;
  ws.eachRow((row, i) => { if (i > 1) row.alignment = { vertical: "top", wrapText: true }; });
  return ws;
}

export async function buildWorkbook(d: ExportData, boards: BoardImage[], progress?: Progress): Promise<Blob> {
  progress?.("Building the Excel dashboard");
  const ExcelJS = (await import("exceljs")) as unknown as ExcelJSNS & { default?: ExcelJSNS };
  const X = (ExcelJS.default ?? ExcelJS) as ExcelJSNS;
  const wb = new X.Workbook();
  wb.creator = "Lifeboard";
  wb.created = new Date();
  const tz = d.settings.timezone || "UTC";
  const todayLocal = localDate(tz);
  const s = toStore(d);
  const logs = buildLogMap(s.logs);
  const habitById = new Map(d.habits.map((h) => [h.id, h]));
  const trackById = new Map(d.tracks.map((t) => [t.id, t]));
  const goalById = new Map(d.goals.map((g) => [g.id, g]));

  /* ---------- Dashboard ---------- */
  const ws = wb.addWorksheet("Dashboard", { views: [{ showGridLines: false }], properties: { tabColor: { argb: hex(PAL.accent) } } });
  ws.columns = Array.from({ length: 10 }, (_, i) => ({ width: i === 0 ? 34 : i % 2 === 0 ? 22 : 16 }));
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  const title = ws.getCell("A1");
  ws.mergeCells("A1:J1");
  title.value = "Lifeboard progress report";
  title.font = { size: 22, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: hex(PAL.accent) } };
  title.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(1).height = 44;
  ws.mergeCells("A2:J2");
  const sub = ws.getCell("A2");
  sub.value = `${d.settings.name ? d.settings.name + " · " : ""}Exported ${new Date(d.exportedAt).toLocaleString(undefined, { timeZone: tz, dateStyle: "long", timeStyle: "short" })} (${tz})`;
  sub.font = { size: 11, color: { argb: hex(PAL.ink2) } };
  sub.alignment = { indent: 1 };
  ws.getRow(2).height = 22;

  let row = 4;
  const section = (text: string) => {
    ws.mergeCells(row, 1, row, 10);
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { size: 14, bold: true, color: { argb: hex(PAL.ink) } };
    c.border = { bottom: { style: "medium", color: { argb: hex(PAL.accent) } } };
    ws.getRow(row).height = 24;
    row += 2;
  };

  // KPI tiles: label above a big number, 5 per row.
  const xp = xpTotals(s, logs, todayLocal);
  const doneTasks = d.tasks.filter((t) => t.status === "done").length;
  const checkins = d.habits.reduce((n, h) => n + d.habitLogs.filter((l) => l.habitId === h.id && l.count >= h.target).length, 0);
  const focusMin = d.focus.reduce((n, f) => n + f.minutes, 0);
  const sleep = d.health.filter((h) => h.sleepHours != null);
  const kpis: [string, string | number, string?][] = [
    ["Level", xp.level, `${xp.total.toLocaleString()} XP`],
    ["Habits tracked", d.habits.filter((h) => !h.archived).length],
    ["Habit check-ins", checkins],
    ["Best current streak", Math.max(0, ...d.habits.map((h) => habitStreak(h, logs, todayLocal))), "days"],
    ["Focus time", Math.round((focusMin / 60) * 10) / 10, "hours"],
    ["Tasks done", doneTasks, `of ${d.tasks.length}`],
    ["Study topics done", d.topics.filter((t) => t.status === "done").length, `of ${d.topics.length}`],
    ["Milestones done", d.milestones.filter((m) => m.done).length, `of ${d.milestones.length}`],
    ["Health days logged", d.health.filter(healthComplete).length],
    ["Average sleep", sleep.length ? Math.round((sleep.reduce((n, h) => n + (h.sleepHours ?? 0), 0) / sleep.length) * 10) / 10 : "–", sleep.length ? "hours" : undefined],
  ];
  section("At a glance");
  kpis.forEach(([label, value, unit], i) => {
    const r = row + Math.floor(i / 5) * 3;
    const c = (i % 5) * 2 + 1;
    ws.mergeCells(r, c, r, c + 1);
    ws.mergeCells(r + 1, c, r + 1, c + 1);
    const l = ws.getCell(r, c);
    l.value = label.toUpperCase();
    l.font = { size: 9, bold: true, color: { argb: hex(PAL.faint) } };
    const v = ws.getCell(r + 1, c);
    v.value = unit ? { richText: [{ text: String(value), font: { size: 20, bold: true, color: { argb: hex(PAL.ink) } } }, { text: `  ${unit}`, font: { size: 10, color: { argb: hex(PAL.ink2) } } }] } : value;
    if (!unit) v.font = { size: 20, bold: true, color: { argb: hex(PAL.ink) } };
    for (const cell of [l, v]) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: hex(PAL.soft) } };
      cell.alignment = { indent: 1, vertical: "middle", horizontal: "left" };
    }
    ws.getRow(r + 1).height = 32;
  });
  row += 7;

  // Small tables with in-cell data bars.
  const miniTable = (headers: string[], rows: (string | number | null)[][], pctCol?: number, widths?: number[]) => {
    headers.forEach((h, i) => {
      const c = ws.getCell(row, i + 1);
      c.value = h;
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: hex(PAL.ink) } };
      c.alignment = { vertical: "middle", indent: 1 };
    });
    ws.getRow(row).height = 20;
    const first = row + 1;
    rows.forEach((r, k) => {
      r.forEach((v, i) => {
        const c = ws.getCell(first + k, i + 1);
        c.value = v ?? "";
        c.alignment = { indent: 1, horizontal: typeof v === "number" && i !== pctCol ? "right" : "left" };
        c.border = { bottom: { style: "thin", color: { argb: hex(PAL.line) } } };
        if (k % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFBFE" } };
        if (i === pctCol && typeof v === "number") c.numFmt = "0%";
      });
    });
    if (pctCol != null && rows.length) {
      const col = String.fromCharCode(65 + pctCol);
      ws.addConditionalFormatting({
        ref: `${col}${first}:${col}${first + rows.length - 1}`,
        rules: [{ type: "dataBar", priority: 1, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: hex(PAL.accent) }, gradient: false } as never],
      });
    }
    void widths;
    row = first + Math.max(1, rows.length) + 2;
  };

  section("Life wheel (last 30 days)");
  const wheel = areaScores(s, logs, addDays(todayLocal, -29), todayLocal);
  miniTable(["Area", "Score"], AREA_LIST.map((a) => [AREA_META[a].label, Math.round(wheel[a]) / 100]), 1);
  AREA_LIST.forEach((a, i) => { ws.getCell(row - 2 - AREA_LIST.length + i, 1).font = { bold: true, color: { argb: hex(AREA_HEX[a]) } }; });

  section("Habits");
  miniTable(
    ["Habit", "Area", "Done (30 days)", "Rate", "Current streak", "All-time check-ins"],
    d.habits.filter((h) => !h.archived).map((h) => {
      let due = 0, got = 0;
      for (let k = 0; k < 30; k++) {
        const day = addDays(todayLocal, -k);
        if (!isScheduled(h, day)) continue;
        due++;
        if (habitDone(h, day, logs)) got++;
      }
      return [h.name, AREA_META[h.area as T.Area]?.label ?? h.area, due ? `${got} of ${due}` : "Not scheduled", due ? got / due : "–", habitStreak(h, logs, todayLocal), d.habitLogs.filter((l) => l.habitId === h.id && l.count >= h.target).length];
    }),
    3,
  );

  section("Focus time per week (last 12 weeks)");
  const wk = startOfWeek(todayLocal);
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(wk, -7 * (11 - i)));
  const maxWeek = Math.max(1, ...weeks.map((w) => d.focus.filter((f) => f.date >= w && f.date < addDays(w, 7)).reduce((n, f) => n + f.minutes, 0)));
  miniTable(["Week of", "Hours", "Relative"], weeks.map((w) => {
    const m = d.focus.filter((f) => f.date >= w && f.date < addDays(w, 7)).reduce((n, f) => n + f.minutes, 0);
    return [w, Math.round((m / 60) * 10) / 10, m / maxWeek];
  }), 2);

  section("Study plan");
  miniTable(["Track", "Topics", "Done", "Progress", "Hours logged"], d.tracks.map((t) => {
    const p = trackProgress(t.id, s);
    const tops = d.topics.filter((x) => x.trackId === t.id);
    return [t.name, tops.length, tops.filter((x) => x.status === "done").length, p / 100, Math.round((d.focus.filter((f) => f.trackId === t.id).reduce((n, f) => n + f.minutes, 0) / 60) * 10) / 10];
  }), 3);

  section("Year goals");
  miniTable(["Goal", "Area", "Milestones", "Progress", "Target date"], d.goals.map((g) => {
    const ms = d.milestones.filter((m) => m.goalId === g.id);
    return [g.title, AREA_META[g.area as T.Area]?.label ?? g.area, `${ms.filter((m) => m.done).length} of ${ms.length}`, goalProgress(g.id, s) / 100, g.targetDate ?? ""];
  }), 3);

  if (boards.length) {
    section("Vision board");
    const c = ws.getCell(row - 1, 1);
    c.value = "See the “Vision board” sheet, and the PNG files downloaded with this workbook.";
    c.font = { italic: true, color: { argb: hex(PAL.ink2) } };
  }

  /* ---------- Data sheets ---------- */
  progress?.("Writing every section to its own sheet");
  tableSheet(wb, "Habits", [
    { header: "Habit", key: "a", width: 30 }, { header: "Area", key: "b", width: 12 }, { header: "Daily target", key: "c", width: 12 }, { header: "Unit", key: "d", width: 10 },
    { header: "Days", key: "e", width: 18 }, { header: "Reminder", key: "f", width: 10 }, { header: "Current streak", key: "g", width: 14 }, { header: "Archived", key: "h", width: 10 }, { header: "Created", key: "i", width: 18, fmt: "yyyy-mm-dd hh:mm" },
  ], d.habits.map((h) => [h.name, AREA_META[h.area as T.Area]?.label ?? h.area, h.target, h.unit, h.days.map((x) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][x]).join(" "), h.reminderTime ?? "", habitStreak(h, logs, todayLocal), h.archived ? "Yes" : "", localDateTime(String(h.createdAt), tz)]), AREA_HEX.mind);

  tableSheet(wb, "Habit log", [{ header: "Date", key: "a", width: 13, fmt: "yyyy-mm-dd" }, { header: "Habit", key: "b", width: 30 }, { header: "Count", key: "c", width: 9 }, { header: "Target", key: "d", width: 9 }, { header: "Done", key: "e", width: 8 }],
    [...d.habitLogs].sort((a, b) => (a.date < b.date ? 1 : -1)).map((l) => { const h = habitById.get(l.habitId); return [dayDate(l.date), h?.name ?? "(deleted habit)", l.count, h?.target ?? null, h && l.count >= h.target ? "Yes" : ""]; }), AREA_HEX.mind);

  tableSheet(wb, "Tasks", [
    { header: "Task", key: "a", width: 34 }, { header: "List", key: "b", width: 10 }, { header: "Area", key: "c", width: 11 }, { header: "Priority", key: "d", width: 9 }, { header: "Status", key: "e", width: 10 },
    { header: "Due", key: "f", width: 17, fmt: "yyyy-mm-dd hh:mm" }, { header: "Timer (min)", key: "g", width: 11 }, { header: "Checklist", key: "h", width: 30 }, { header: "Notes", key: "i", width: 34 }, { header: "Completed", key: "j", width: 17, fmt: "yyyy-mm-dd hh:mm" },
  ], d.tasks.map((t) => [t.title, t.list, AREA_META[t.area as T.Area]?.label ?? t.area, ["", "Urgent", "High", "Normal", "Low"][t.priority] ?? t.priority, t.status, localDateTime(t.dueAt, tz), t.durationMin, t.checklist.map((c) => `${c.done ? "✔" : "☐"} ${c.text}`).join("\n"), t.notes, localDateTime(t.completedAt, tz)]), AREA_HEX.work);

  tableSheet(wb, "Focus sessions", [
    { header: "Date", key: "a", width: 13, fmt: "yyyy-mm-dd" }, { header: "Label", key: "b", width: 30 }, { header: "Kind", key: "c", width: 11 }, { header: "Area", key: "d", width: 11 }, { header: "Study track", key: "e", width: 22 }, { header: "Minutes", key: "f", width: 10 }, { header: "Started", key: "g", width: 17, fmt: "yyyy-mm-dd hh:mm" },
  ], [...d.focus].sort((a, b) => (a.date < b.date ? 1 : -1)).map((f) => [dayDate(f.date), f.label, f.kind, f.area ? AREA_META[f.area as T.Area]?.label ?? f.area : "", f.trackId ? trackById.get(f.trackId)?.name ?? "" : "", f.minutes, localDateTime(String(f.startedAt), tz)]), AREA_HEX.study);

  tableSheet(wb, "Study topics", [{ header: "Track", key: "a", width: 24 }, { header: "Topic", key: "b", width: 34 }, { header: "Status", key: "c", width: 11 }, { header: "Resource", key: "d", width: 36 }, { header: "Due", key: "e", width: 12, fmt: "yyyy-mm-dd" }],
    d.topics.map((t) => [trackById.get(t.trackId)?.name ?? "", t.title, ({ todo: "To learn", learning: "Learning", review: "Review", done: "Done" } as Record<string, string>)[t.status] ?? t.status, t.resource, dayDate(t.dueDate)]), AREA_HEX.study);

  tableSheet(wb, "Goals", [{ header: "Goal", key: "a", width: 36 }, { header: "Area", key: "b", width: 11 }, { header: "Why", key: "c", width: 40 }, { header: "Year", key: "d", width: 8 }, { header: "Target date", key: "e", width: 12, fmt: "yyyy-mm-dd" }, { header: "Progress %", key: "f", width: 11 }, { header: "Status", key: "g", width: 10 }],
    d.goals.map((g) => [g.title, AREA_META[g.area as T.Area]?.label ?? g.area, g.why, g.year, dayDate(g.targetDate), goalProgress(g.id, s), g.status]), AREA_HEX.life);

  tableSheet(wb, "Milestones", [{ header: "Goal", key: "a", width: 34 }, { header: "Milestone", key: "b", width: 40 }, { header: "Done", key: "c", width: 8 }, { header: "Due", key: "d", width: 12, fmt: "yyyy-mm-dd" }],
    d.milestones.map((m) => [goalById.get(m.goalId)?.title ?? "", m.title, m.done ? "Yes" : "", dayDate(m.dueDate)]), AREA_HEX.life);

  tableSheet(wb, "Health log", [
    { header: "Date", key: "a", width: 12, fmt: "yyyy-mm-dd" }, { header: "Sleep (h)", key: "b", width: 10 }, { header: "Sleep quality", key: "c", width: 12 }, { header: "Bedtime", key: "d", width: 9 }, { header: "Wake", key: "e", width: 8 },
    { header: "Water (ml)", key: "f", width: 11 }, { header: "Steps", key: "g", width: 9 }, { header: "Workout (min)", key: "h", width: 13 }, { header: "Workout", key: "i", width: 14 }, { header: "Meals", key: "j", width: 40 },
    { header: "Protein (g)", key: "k", width: 11 }, { header: "Mood", key: "l", width: 7 }, { header: "Energy", key: "m", width: 8 }, { header: "Weight (kg)", key: "n", width: 11 }, { header: "Notes", key: "o", width: 34 },
  ], [...d.health].sort((a, b) => (a.date < b.date ? 1 : -1)).map((h) => [dayDate(h.date), h.sleepHours, h.sleepQuality, h.bedtime, h.waketime, h.waterMl, h.steps, h.workoutMin, h.workoutType, h.meals.map((m) => `${m.time ? m.time + " " : ""}${m.name}`).join("\n"), h.meals.reduce((n, m) => n + (m.protein || 0), 0), h.mood, h.energy, h.weightKg, h.notes]), AREA_HEX.fitness);

  tableSheet(wb, "Weekly reviews", [{ header: "Week", key: "a", width: 12, fmt: "yyyy-mm-dd" }, { header: "Score", key: "b", width: 8 }, { header: "Wins", key: "c", width: 40 }, { header: "Blockers", key: "d", width: 36 }, { header: "Lessons", key: "e", width: 36 }, { header: "Next focus", key: "f", width: 30 }],
    [...d.reviews].sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => [dayDate(r.date), r.score, r.wins, r.blockers, r.lessons, r.nextFocus]), AREA_HEX.skills);

  tableSheet(wb, "Reminders", [{ header: "Reminder", key: "a", width: 34 }, { header: "Repeat", key: "b", width: 10 }, { header: "Time", key: "c", width: 8 }, { header: "Days", key: "d", width: 18 }, { header: "Date", key: "e", width: 12 }, { header: "Until", key: "f", width: 8 }, { header: "On", key: "g", width: 6 }, { header: "Next", key: "h", width: 17, fmt: "yyyy-mm-dd hh:mm" }],
    d.reminders.map((r) => [r.title, r.repeat, r.time, r.days.map((x) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][x]).join(" "), r.onDate ?? "", r.untilTime ?? "", r.active ? "Yes" : "", localDateTime(r.nextAt, tz)]), AREA_HEX.sleep);

  tableSheet(wb, "Reminder history", [{ header: "Sent", key: "a", width: 17, fmt: "yyyy-mm-dd hh:mm" }, { header: "Title", key: "b", width: 36 }, { header: "Kind", key: "c", width: 10 }, { header: "Email", key: "d", width: 10 }],
    [...d.notifications].sort((a, b) => (String(a.createdAt) < String(b.createdAt) ? 1 : -1)).map((n) => [localDateTime(String(n.createdAt), tz), n.title, n.kind, n.emailStatus === "none" ? "" : n.emailStatus]), AREA_HEX.sleep);

  /* ---------- Vision board images ---------- */
  if (boards.length) {
    progress?.("Adding the vision board to the workbook");
    const vs = wb.addWorksheet("Vision board", { views: [{ showGridLines: false }], properties: { tabColor: { argb: hex(AREA_HEX.skills) } } });
    vs.getColumn(1).width = 2;
    let r = 1;
    for (const b of boards) {
      const cell = vs.getCell(r, 2);
      cell.value = b.name;
      cell.font = { size: 16, bold: true, color: { argb: hex(PAL.ink) } };
      vs.getRow(r).height = 26;
      const small = await downscale(b.blob, 1400);
      const id = wb.addImage({ base64: small.dataUrl, extension: "png" });
      const w = Math.min(1000, small.width);
      const h = Math.round((small.height / small.width) * w);
      vs.addImage(id, { tl: { col: 1, row: r }, ext: { width: w, height: h } });
      r += Math.ceil(h / 20) + 3; // default row is 20 px tall
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/* ─────────────────────────── Downloads ─────────────────────────── */

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").trim() || "board";

/** Export everything: one workbook plus one PNG per non-empty board. Returns the file names. */
export async function exportAll(progress?: Progress): Promise<string[]> {
  progress?.("Collecting your data");
  const data = await fetchExport();
  const stamp = localDate(data.settings.timezone || "UTC");
  const images: BoardImage[] = [];
  for (const b of data.boards) {
    const items = ((b.doc as { items?: Item[] })?.items ?? []).filter((i) => !(i.type === "image" && i.src.startsWith("blob:")));
    if (!items.length) continue;
    progress?.(`Rendering the “${b.name}” board`);
    const img = await renderBoard(items);
    images.push({ name: b.name, ...img });
  }
  const xlsx = await buildWorkbook(data, images, progress);
  const files: string[] = [];
  const book = `Lifeboard export ${stamp}.xlsx`;
  download(xlsx, book);
  files.push(book);
  for (const img of images) {
    await new Promise((r) => setTimeout(r, 400)); // browsers allow a burst of downloads better when spaced out
    const name = `Lifeboard board - ${safe(img.name)} - ${stamp}.png`;
    download(img.blob, name);
    files.push(name);
  }
  return files;
}

export async function resetAll() {
  const res = await fetch("/api/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "RESET" }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Reset failed (${res.status})`);
}

/** Exported so tests can check the dashboard maths. */
export const _internals = { toStore, localDateTime, dayDate, startOfWeek };
