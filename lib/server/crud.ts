import "server-only";
import { eq, getTableColumns, type InferInsertModel } from "drizzle-orm";
import type { PgTable, PgColumn } from "drizzle-orm/pg-core";
import type { DB } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { nextFire } from "@/lib/time";

type Entry = {
  table: PgTable;
  pk: PgColumn;
  readonly?: string[];
  before?: (patch: Record<string, unknown>) => void;
  after?: (db: DB, row: Record<string, unknown>, tz: string) => Promise<void>;
};

export const registry: Record<string, Entry> = {
  habits: { table: s.habits, pk: s.habits.id },
  tasks: {
    table: s.tasks,
    pk: s.tasks.id,
    before: (p) => {
      // Moving the due time re-arms the reminder.
      if ("dueAt" in p || "remindBeforeMin" in p) p.remindedAt = null;
    },
  },
  focus: { table: s.focusSessions, pk: s.focusSessions.id },
  tracks: { table: s.studyTracks, pk: s.studyTracks.id },
  topics: { table: s.studyTopics, pk: s.studyTopics.id },
  goals: { table: s.goals, pk: s.goals.id },
  milestones: { table: s.milestones, pk: s.milestones.id },
  health: { table: s.healthLogs, pk: s.healthLogs.date },
  reviews: { table: s.reviews, pk: s.reviews.date },
  boards: { table: s.boards, pk: s.boards.id },
  settings: {
    table: s.settings,
    pk: s.settings.id,
    readonly: ["lastDigestDate"],
    after: async (db, row) => {
      // Reminder times are wall-clock times in the user's zone: re-plan them when the zone changes.
      const tz = (row as s.Settings).timezone;
      const now = new Date();
      for (const r of await db.select().from(s.reminders).where(eq(s.reminders.active, true))) {
        const next = nextFire(r, tz, now);
        const iso = next?.toISOString() ?? null;
        if (iso !== (r.nextAt ? new Date(r.nextAt).toISOString() : null)) await db.update(s.reminders).set({ nextAt: iso }).where(eq(s.reminders.id, r.id));
      }
    },
  },
  reminders: {
    table: s.reminders,
    pk: s.reminders.id,
    readonly: ["lastSentAt"],
    after: async (db, row, tz) => {
      const r = row as s.Reminder;
      const next = r.active ? nextFire(r, tz, new Date()) : null;
      await db.update(s.reminders).set({ nextAt: next?.toISOString() ?? null }).where(eq(s.reminders.id, r.id));
      row.nextAt = next?.toISOString() ?? null;
    },
  },
};

/** Keep only columns the table has (by their TS key), minus read-only ones. */
export function pick(entry: Entry, body: Record<string, unknown>, mode: "insert" | "update") {
  const cols = getTableColumns(entry.table);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body ?? {})) {
    if (!(k in cols) || k === "createdAt" || entry.readonly?.includes(k)) continue;
    if (mode === "update" && cols[k] === entry.pk) continue;
    out[k] = v === "" && cols[k].columnType !== "PgText" ? null : v;
  }
  if ("updatedAt" in cols) out.updatedAt = new Date().toISOString();
  return out as InferInsertModel<PgTable>;
}
