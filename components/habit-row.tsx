"use client";
import { Flame, Minus, Plus } from "lucide-react";
import clsx from "clsx";
import type { Habit } from "@/lib/db/schema";
import { db } from "@/lib/client/store";
import { areaVar, logKey, type LogMap } from "@/lib/stats";
import { Checkbox, Icon } from "./ui";
import { charmBurst } from "./charms";

export function HabitRow({ habit: h, date, logs, streak, compact }: { habit: Habit; date: string; logs: LogMap; streak?: number; compact?: boolean }) {
  const count = logs.get(logKey(h.id, date)) ?? 0;
  const done = count >= h.target;
  const set = (n: number) => db.logHabit(h.id, date, Math.max(0, Math.min(h.target * 3, n)));
  return (
    <div className={clsx("flex items-center gap-3 rounded-xl row-hover", compact ? "px-2 py-1.5" : "px-3 py-2.5")}>
      {h.target === 1 ? (
        <Checkbox checked={done} onChange={(v) => set(v ? 1 : 0)} label={`Mark ${h.name} ${done ? "not done" : "done"}`} color={areaVar(h.area)} />
      ) : (
        <button
          type="button"
          onClick={(e) => {
            set(count + 1);
            if (count + 1 === h.target) { const r = e.currentTarget.getBoundingClientRect(); charmBurst(r.left + r.width / 2, r.top + r.height / 2); }
          }}
          onContextMenu={(e) => { e.preventDefault(); set(count - 1); }}
          className="relative size-[22px] shrink-0 cursor-pointer"
          aria-label={`${h.name}: ${count} of ${h.target}. Add one`}
        >
          <svg viewBox="0 0 22 22" className="size-full -rotate-90">
            <circle cx="11" cy="11" r="9" fill="none" stroke="var(--line-strong)" strokeWidth="2" />
            <circle cx="11" cy="11" r="9" fill="none" stroke={areaVar(h.area)} strokeWidth="2.6" strokeLinecap="round" strokeDasharray={56.5} strokeDashoffset={56.5 * (1 - Math.min(1, count / h.target))} style={{ transition: "stroke-dashoffset 500ms var(--ease-out-expo)" }} />
          </svg>
        </button>
      )}
      <span className="grid place-items-center size-7 rounded-lg shrink-0" style={{ background: `color-mix(in srgb, ${areaVar(h.area)} 16%, transparent)`, color: areaVar(h.area) }}>
        <Icon name={h.icon} size={15} />
      </span>
      {compact ? (
        // Narrow column: the name gets the full width and may wrap; count + streak sit on a quiet second line.
        <span className="flex-1 min-w-0">
          <span className={clsx("block text-sm leading-snug line-clamp-2 transition-colors", done ? "faint line-through decoration-1" : "text-ink")}>{h.name}</span>
          {(h.target > 1 || (streak != null && streak > 0)) && (
            <span className="flex items-center gap-2 text-[11px] num muted mt-0.5">
              {h.target > 1 && <span>{count}/{h.target}{h.unit ? ` ${h.unit}` : ""}</span>}
              {streak != null && streak > 0 && (
                <span className="flex items-center gap-0.5" title={`${streak}-day streak`}><Flame size={11} className="text-life" aria-hidden />{streak}</span>
              )}
            </span>
          )}
        </span>
      ) : (
        <>
          <span className={clsx("flex-1 min-w-0 text-sm truncate transition-colors", done ? "faint line-through decoration-1" : "text-ink")}>{h.name}</span>
          {h.target > 1 && (
            <span className="flex items-center gap-0.5">
              <button type="button" className="btn btn-ghost btn-sm btn-icon !size-7" onClick={() => set(count - 1)} aria-label={`Remove one ${h.unit || ""}`}><Minus size={13} /></button>
              <span className="num text-xs min-w-9 text-center">{count}/{h.target}</span>
              <button type="button" className="btn btn-ghost btn-sm btn-icon !size-7" onClick={() => set(count + 1)} aria-label={`Add one ${h.unit || ""}`}><Plus size={13} /></button>
            </span>
          )}
          {streak != null && streak > 0 && (
            <span className="flex items-center gap-0.5 text-xs num text-ink-2 min-w-9 justify-end" title={`${streak}-day streak`}>
              <Flame size={13} className="text-life" aria-hidden />
              {streak}
            </span>
          )}
        </>
      )}
    </div>
  );
}
