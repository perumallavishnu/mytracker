"use client";
import { useEffect, useRef } from "react";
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

/* ── Sync engine ────────────────────────────────────────────────────────────
 * 1. Local-first: every change is written straight into the cached store, so the
 *    UI updates in the same frame. The server is told in the background.
 * 2. Ordered: writes to the same row run one after another (a per-row queue), so
 *    "add topic, then change its status" reaches the server in that order.
 * 3. Resilient: network errors, 429s and 5xx are retried with backoff. If a write
 *    still fails, the store is reloaded from the server and a toast explains it.
 * 4. No flicker: background revalidation pauses while writes are in flight, so a
 *    stale server snapshot can never overwrite a change that is still being saved.
 */
let inFlight = 0;
const queues = new Map<string, Promise<unknown>>();
const listeners = new Set<(n: number) => void>();
let refreshWhenIdle = false;
const setInFlight = (d: number) => {
  inFlight += d;
  listeners.forEach((l) => l(inFlight));
  if (inFlight === 0 && refreshWhenIdle) {
    refreshWhenIdle = false;
    void globalMutate(STORE_KEY);
  }
};
/** Reload the store from the server as soon as no writes are in flight. */
const refreshSoon = () => {
  refreshWhenIdle = true;
  if (inFlight === 0) setInFlight(0);
};
/** Number of writes still being saved (for a "Saving…" indicator). */
export const onSyncChange = (l: (n: number) => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const pendingWrites = () => inFlight;

export function useStore() {
  return useSWR<Store>(STORE_KEY, (k: string) => fetcher<Store>(`${k}?tz=${encodeURIComponent(tz())}`), {
    revalidateOnFocus: true,
    dedupingInterval: 4000,
    keepPreviousData: true,
    isPaused: () => inFlight > 0,
  });
}

class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function send(method: string, url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    keepalive: true, // let the save finish even if the tab is closed right after
  });
  if (res.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    throw new HttpError("Signed out", 401);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(data.error ?? `Request failed (${res.status})`, res.status);
  return data;
}

const retryable = (e: unknown) => !(e instanceof HttpError) || e.status === 429 || e.status >= 500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withRetry<R>(fn: () => Promise<R>, delays = [400, 1500, 4000]): Promise<R> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= delays.length || !retryable(e)) throw e;
      await sleep(delays[i]);
    }
  }
}

/**
 * Apply `change` to the cached store instantly, then run `request` in the background.
 * `queueKey` (e.g. "topics:<id>") keeps writes to the same row in order.
 */
export async function act<R = unknown>(change: (s: Store) => Store, request: () => Promise<R>, failMsg = "Couldn't save that change", queueKey?: string): Promise<R | undefined> {
  void globalMutate<Store>(STORE_KEY, (cur) => (cur ? change(cur) : cur), { revalidate: false });
  setInFlight(1);
  const prev = (queueKey && queues.get(queueKey)) || Promise.resolve();
  const run = prev.catch(() => undefined).then(() => withRetry(request));
  if (queueKey) queues.set(queueKey, run);
  let failed = false;
  try {
    return await run;
  } catch (e) {
    failed = true;
    toast.error(failMsg, { description: e instanceof Error ? e.message : undefined });
    return undefined;
  } finally {
    if (queueKey && queues.get(queueKey) === run) queues.delete(queueKey);
    // A write was rejected: drop the optimistic state and reload the truth from the server.
    if (failed) refreshWhenIdle = true;
    setInFlight(-1);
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
    const id = rowKey(key, row as Row);
    return act(
      (s) => ({ ...s, [key]: [...(s[key] as Row[]).filter((r) => rowKey(key, r) !== id), row] }),
      async () => {
        const saved = await send("POST", `/api/data/${resourceOf[key]}?upsert=1`, row);
        mergeServer(key, saved);
        return saved;
      },
      "Couldn't add that",
      `${key}:${id}`,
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
      "Couldn't save that change",
      `${key}:${k}`,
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
      "Couldn't save that change",
      `${key}:${id}`,
    );
  },
  remove<K extends ListKey>(key: K, id: string) {
    return act(
      (s) => ({ ...s, [key]: (s[key] as Row[]).filter((r) => rowKey(key, r) !== id) }),
      async () => {
        try {
          return await send("DELETE", `/api/data/${resourceOf[key]}/${encodeURIComponent(id)}`);
        } catch (e) {
          if (e instanceof HttpError && e.status === 404) return { ok: true }; // already gone
          throw e;
        }
      },
      "Couldn't delete that",
      `${key}:${id}`,
    );
  },
  settings(patch: Partial<T.Settings>) {
    return act(
      (s) => ({ ...s, settings: { ...s.settings, ...patch } }),
      async () => {
        const saved = await send("PATCH", `/api/data/settings/1`, patch);
        // Changing the timezone re-plans reminders on the server: pick up their new times.
        if ("timezone" in patch) refreshSoon();
        return saved;
      },
      "Couldn't save settings",
      "settings",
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
      "Couldn't save that check-in",
      `log:${habitId}:${date}`,
    );
  },
};

export const uid = () => crypto.randomUUID();
export { send };

/* ── Instant start ──────────────────────────────────────────────────────────
 * The last store snapshot is kept in localStorage. On the next visit it is painted
 * right after hydration (no hydration mismatch), and fresh data replaces it as soon
 * as /api/bootstrap answers — stale-while-revalidate across page loads.
 */
const SNAPSHOT_KEY = "lb.store.v1";
const SNAPSHOT_MAX_AGE = 3 * 24 * 60 * 60 * 1000;

export function clearStoreSnapshot() {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {}
}

export function useStoreSnapshot() {
  const { data } = useSWR<Store>(STORE_KEY, null); // read-only subscription to the cache
  const latest = useRef<Store | undefined>(undefined);
  latest.current = data;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SNAPSHOT_KEY);
      if (raw) {
        const snap = JSON.parse(raw) as { at: number; data: Store };
        if (Date.now() - snap.at < SNAPSHOT_MAX_AGE && !latest.current) {
          // Paint the snapshot now, then revalidate against the server.
          void globalMutate(STORE_KEY, snap.data, { revalidate: true });
        }
      }
    } catch {}
    const save = () => {
      if (!latest.current) return;
      try {
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ at: Date.now(), data: latest.current }));
      } catch {}
    };
    const onHide = () => document.visibilityState === "hidden" && save();
    const timer = setInterval(save, 30000);
    addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
}
