import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  date,
  real,
  jsonb,
  primaryKey,
  index,
  customType,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const created = () => ts("created_at").defaultNow().notNull();

/** Life areas: the eight spokes of the balance wheel. */
export const AREAS = ["work", "skills", "study", "fitness", "food", "sleep", "mind", "life"] as const;
export type Area = (typeof AREAS)[number];

export type Targets = {
  sleepHours: number;
  waterMl: number;
  steps: number;
  workoutMinWeek: number;
  studyHoursWeek: number;
  focusMinDay: number;
  proteinG: number;
};

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  name: text("name").default("").notNull(),
  email: text("email").default("").notNull(),
  timezone: text("timezone").default("UTC").notNull(),
  emailEnabled: boolean("email_enabled").default(true).notNull(),
  digestTime: text("digest_time").default("07:30").notNull(),
  digestEnabled: boolean("digest_enabled").default(true).notNull(),
  theme: text("theme").default("").notNull(),
  targets: jsonb("targets").$type<Targets>().notNull(),
  lastDigestDate: text("last_digest_date"),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

export const habits = pgTable("habits", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  area: text("area").$type<Area>().default("life").notNull(),
  icon: text("icon").default("check").notNull(),
  target: integer("target").default(1).notNull(),
  unit: text("unit").default("").notNull(),
  /** 0 = Sunday … 6 = Saturday */
  days: jsonb("days").$type<number[]>().default([0, 1, 2, 3, 4, 5, 6]).notNull(),
  reminderTime: text("reminder_time"),
  reminderEmail: boolean("reminder_email").default(false).notNull(),
  lastRemindedDate: text("last_reminded_date"),
  archived: boolean("archived").default(false).notNull(),
  sort: integer("sort").default(0).notNull(),
  createdAt: created(),
});

export const habitLogs = pgTable(
  "habit_logs",
  {
    habitId: text("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    count: integer("count").default(1).notNull(),
  },
  (t) => [primaryKey({ columns: [t.habitId, t.date] }), index("habit_logs_date_idx").on(t.date)],
);

export type ChecklistItem = { id: string; text: string; done: boolean };

export const tasks = pgTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    notes: text("notes").default("").notNull(),
    list: text("list").default("work").notNull(),
    area: text("area").$type<Area>().default("work").notNull(),
    priority: integer("priority").default(2).notNull(),
    status: text("status").$type<"todo" | "doing" | "done">().default("todo").notNull(),
    dueAt: ts("due_at"),
    durationMin: integer("duration_min").default(25).notNull(),
    remindBeforeMin: integer("remind_before_min"),
    remindEmail: boolean("remind_email").default(false).notNull(),
    remindedAt: ts("reminded_at"),
    checklist: jsonb("checklist").$type<ChecklistItem[]>().default([]).notNull(),
    completedAt: ts("completed_at"),
    sort: integer("sort").default(0).notNull(),
    createdAt: created(),
  },
  (t) => [index("tasks_status_idx").on(t.status), index("tasks_due_idx").on(t.dueAt)],
);

export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: text("id").primaryKey(),
    label: text("label").default("").notNull(),
    area: text("area").$type<Area>().default("work").notNull(),
    kind: text("kind").$type<"pomodoro" | "countdown" | "stopwatch">().default("pomodoro").notNull(),
    taskId: text("task_id"),
    trackId: text("track_id"),
    startedAt: ts("started_at").notNull(),
    endedAt: ts("ended_at").notNull(),
    minutes: integer("minutes").notNull(),
    date: date("date", { mode: "string" }).notNull(),
  },
  (t) => [index("focus_date_idx").on(t.date)],
);

export const studyTracks = pgTable("study_tracks", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").default("").notNull(),
  color: text("color").default("study").notNull(),
  weeklyHours: real("weekly_hours").default(3).notNull(),
  archived: boolean("archived").default(false).notNull(),
  sort: integer("sort").default(0).notNull(),
  createdAt: created(),
});

export const studyTopics = pgTable("study_topics", {
  id: text("id").primaryKey(),
  trackId: text("track_id")
    .notNull()
    .references(() => studyTracks.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status").$type<"todo" | "learning" | "review" | "done">().default("todo").notNull(),
  resource: text("resource").default("").notNull(),
  dueDate: date("due_date", { mode: "string" }),
  sort: integer("sort").default(0).notNull(),
  createdAt: created(),
});

export const goals = pgTable("goals", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  why: text("why").default("").notNull(),
  area: text("area").$type<Area>().default("skills").notNull(),
  year: integer("year").notNull(),
  targetDate: date("target_date", { mode: "string" }),
  /** Manual progress, used when a goal has no milestones. */
  progress: integer("progress").default(0).notNull(),
  status: text("status").$type<"active" | "done" | "paused">().default("active").notNull(),
  sort: integer("sort").default(0).notNull(),
  createdAt: created(),
});

export const milestones = pgTable("milestones", {
  id: text("id").primaryKey(),
  goalId: text("goal_id")
    .notNull()
    .references(() => goals.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  done: boolean("done").default(false).notNull(),
  dueDate: date("due_date", { mode: "string" }),
  sort: integer("sort").default(0).notNull(),
});

export type Meal = { id: string; name: string; kind: "whole" | "balanced" | "junk"; protein: number; time: string };

export const healthLogs = pgTable("health_logs", {
  date: date("date", { mode: "string" }).primaryKey(),
  sleepHours: real("sleep_hours"),
  sleepQuality: integer("sleep_quality"),
  bedtime: text("bedtime"),
  waketime: text("waketime"),
  waterMl: integer("water_ml").default(0).notNull(),
  steps: integer("steps"),
  workoutMin: integer("workout_min").default(0).notNull(),
  workoutType: text("workout_type").default("").notNull(),
  meals: jsonb("meals").$type<Meal[]>().default([]).notNull(),
  mood: integer("mood"),
  energy: integer("energy"),
  weightKg: real("weight_kg"),
  notes: text("notes").default("").notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

export const reminders = pgTable(
  "reminders",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    body: text("body").default("").notNull(),
    repeat: text("repeat").$type<"once" | "daily" | "weekdays" | "weekly" | "hourly">().default("daily").notNull(),
    /** HH:MM in the user's timezone */
    time: text("time").default("09:00").notNull(),
    /** For weekly: 0 = Sunday … 6 = Saturday */
    days: jsonb("days").$type<number[]>().default([1]).notNull(),
    /** For once: local date YYYY-MM-DD */
    onDate: text("on_date"),
    /** For hourly: active window */
    untilTime: text("until_time"),
    email: boolean("email").default(true).notNull(),
    browser: boolean("browser").default(true).notNull(),
    active: boolean("active").default(true).notNull(),
    nextAt: ts("next_at"),
    lastSentAt: ts("last_sent_at"),
    href: text("href"),
    createdAt: created(),
  },
  (t) => [index("reminders_next_idx").on(t.nextAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    body: text("body").default("").notNull(),
    kind: text("kind").default("reminder").notNull(),
    href: text("href"),
    read: boolean("read").default(false).notNull(),
    emailed: boolean("emailed").default(false).notNull(),
    /** none: no email wanted · pending: queued or waiting to retry · sending: claimed by a tick · sent · failed (gave up; see emailError) */
    emailStatus: text("email_status").$type<"none" | "pending" | "sending" | "sent" | "failed">().default("none").notNull(),
    emailAttempts: integer("email_attempts").default(0).notNull(),
    emailLastTryAt: ts("email_last_try_at"),
    emailError: text("email_error"),
    createdAt: created(),
  },
  (t) => [index("notifications_created_idx").on(t.createdAt), index("notifications_email_idx").on(t.emailStatus)],
);

/**
 * Reminder emails booked ahead with the email provider (Resend scheduled sending), so they
 * arrive on time even when no browser tab or cron job is running.
 * slot = kind:sourceId:fireAt (one firing); id = slot:contentHash (a changed title or body re-books).
 */
export const emailJobs = pgTable(
  "email_jobs",
  {
    id: text("id").primaryKey(),
    slot: text("slot").notNull(),
    fireAt: ts("fire_at").notNull(),
    /** booking: claimed, call in flight · scheduled: booked with the provider · canceling · canceled · failed */
    status: text("status").$type<"booking" | "scheduled" | "canceling" | "canceled" | "failed">().default("booking").notNull(),
    providerId: text("provider_id"),
    error: text("error"),
    createdAt: created(),
  },
  (t) => [index("email_jobs_slot_idx").on(t.slot), index("email_jobs_status_idx").on(t.status, t.fireAt)],
);
export type EmailJob = typeof emailJobs.$inferSelect;

export const reviews = pgTable("reviews", {
  date: date("date", { mode: "string" }).primaryKey(),
  wins: text("wins").default("").notNull(),
  blockers: text("blockers").default("").notNull(),
  lessons: text("lessons").default("").notNull(),
  nextFocus: text("next_focus").default("").notNull(),
  score: integer("score"),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

export const boards = pgTable("boards", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  doc: jsonb("doc").$type<{ items: unknown[] }>().default({ items: [] }).notNull(),
  version: integer("version").default(0).notNull(),
  sort: integer("sort").default(0).notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

export const assets = pgTable("assets", {
  id: text("id").primaryKey(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  width: integer("width"),
  height: integer("height"),
  data: bytea("data").notNull(),
  createdAt: created(),
});

export type Habit = typeof habits.$inferSelect;
export type HabitLog = typeof habitLogs.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type FocusSession = typeof focusSessions.$inferSelect;
export type StudyTrack = typeof studyTracks.$inferSelect;
export type StudyTopic = typeof studyTopics.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type Milestone = typeof milestones.$inferSelect;
export type HealthLog = typeof healthLogs.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Board = typeof boards.$inferSelect;
export type Settings = typeof settings.$inferSelect;
