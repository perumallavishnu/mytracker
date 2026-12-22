"use client";
import useSWR, { mutate as globalMutate } from "swr";
import { toast } from "sonner";
import type * as T from "@/lib/db/schema";

export type LogTuple = readonly [habitId: string, date: string, count: number];

export type Store = {
  settings: T.Settings;
  env: { email: "resend" | "smtp" | null; auth: boolean; cron: boolean; tzValid: boolean };
  habits: T.Habit[];
  logs: LogTuple[];
  tasks: T.Task[];
  focus: T.FocusSession[];
  tracks: T.StudyTrack[];
  topics: T.StudyTopic[];
  goals: T.Goal[];
  milestones: T.Milestone[];
  health: T.HealthLog[];
  reminders: T.Reminder[];
  reviews: T.Review[];
  boards: { id: string; name: string; sort: number; updatedAt: string }[];
};

const tz = () => (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC");
export const STORE_KEY = "/api/bootstrap";

export async function fetcher<R>(url: string): Promise<R> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    throw new Error("Signed out");
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Request failed (${res.status})`);
  return res.json();
}

export function useStore() {
  return useSWR<Store>(STORE_KEY, (k: string) => fetcher<Store>(`${k}?tz=${encodeURIComponent(tz())}`), {
    revalidateOnFocus: true,
    dedupingInterval: 4000,
    keepPreviousData: true,
  });
}

async function send(method: string, url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

/**
 * Apply `change` to the cached store instantly, then run `request`.
 * On failure the cache rolls back and a toast explains what happened.
 */
export async function act<R = unknown>(change: (s: Store) => Store, request: () => Promise<R>, failMsg = "Couldn't save that change"): Promise<R | undefined> {
  let result: R | undefined;
  try {
    await globalMutate<Store>(
      STORE_KEY,
      async (current) => {
        result = await request();
        return current;
      },
      {
        optimisticData: (cur) => (cur ? change(cur) : (cur as unknown as Store)),
        rollbackOnError: true,
        populateCache: false,
        revalidate: false,
      },
    );
    return result;
  } catch (e) {
    toast.error(failMsg, { description: e instanceof Error ? e.message : undefined });
    return undefined;
  }
}

export const patchStore = (fn: (s: Store) => Store) => globalMutate<Store>(STORE_KEY, (s) => (s ? fn(s) : s), { revalidate: false });
export const refreshStore = () => globalMutate(STORE_KEY);

type ListKey = "habits" | "tasks" | "focus" | "tracks" | "topics" | "goals" | "milestones" | "health" | "reminders" | "reviews" | "boards";
const resourceOf: Record<ListKey, string> = {
  habits: "habits",
  tasks: "tasks",
  focus: "focus",
  tracks: "tracks",
  topics: "topics",
  goals: "goals",
  milestones: "milestones",
  health: "health",
  reminders: "reminders",
  reviews: "reviews",
  boards: "boards",
};
const pkOf = (key: ListKey) => (key === "health" || key === "reviews" ? "date" : "id");

type Row = Record<string, unknown>;
const rowKey = (key: ListKey, r: Row) => r[pkOf(key)] as string;

/** Rows that the server enriches (e.g. reminders' next fire time) are merged back after saving. */
function mergeServer(key: ListKey, row: Row) {
  patchStore((s) => ({ ...s, [key]: (s[key] as Row[]).map((r) => (rowKey(key, r) === rowKey(key, row) ? { ...r, ...row } : r)) }));
}

export const db = {
  create<K extends ListKey>(key: K, row: Store[K][number]) {
    return act(
      (s) => ({ ...s, [key]: [...(s[key] as Row[]), row] }),
      async () => {
        const saved = await send("POST", `/api/data/${resourceOf[key]}`, row);
        mergeServer(key, saved);
        return saved;
      },
    );
  },
  upsert<K extends ListKey>(key: K, row: Partial<Store[K][number]> & Row) {
    const k = rowKey(key, row);
    return act(
      (s) => {
        const list = s[key] as Row[];
        const exists = list.some((r) => rowKey(key, r) === k);
        return { ...s, [key]: exists ? list.map((r) => (rowKey(key, r) === k ? { ...r, ...row } : r)) : [...list, row] };
      },
      async () => {
        const saved = await send("POST", `/api/data/${resourceOf[key]}?upsert=1`, row);
        mergeServer(key, saved);
        return saved;
      },
    );
  },
  update<K extends ListKey>(key: K, id: string, patch: Partial<Store[K][number]>) {
    return act(
      (s) => ({ ...s, [key]: (s[key] as Row[]).map((r) => (rowKey(key, r) === id ? { ...r, ...patch } : r)) }),
      async () => {
        const saved = await send("PATCH", `/api/data/${resourceOf[key]}/${encodeURIComponent(id)}`, patch);
        if (key === "reminders" || key === "tasks") mergeServer(key, saved);
        return saved;
      },
    );
  },
  remove<K extends ListKey>(key: K, id: string) {
    return act(
      (s) => ({ ...s, [key]: (s[key] as Row[]).filter((r) => rowKey(key, r) !== id) }),
      () => send("DELETE", `/api/data/${resourceOf[key]}/${encodeURIComponent(id)}`),
      "Couldn't delete that",
    );
  },
  settings(patch: Partial<T.Settings>) {
    return act(
      (s) => ({ ...s, settings: { ...s.settings, ...patch } }),
      () => send("PATCH", `/api/data/settings/1`, patch),
    );
  },
  logHabit(habitId: string, date: string, count: number) {
    return act(
      (s) => {
        const logs = s.logs.filter((l) => !(l[0] === habitId && l[1] === date));
        if (count > 0) logs.push([habitId, date, count]);
        return { ...s, logs };
      },
      () => send("POST", "/api/habits/log", { habitId, date, count }),
    );
  },
};

export const uid = () => crypto.randomUUID();
export { send };
