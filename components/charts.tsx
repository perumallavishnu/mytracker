"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import clsx from "clsx";
import { addDays, dowOf } from "@/lib/time";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type RadarSeries = { key: string; label: string; color: string; values: number[]; dashed?: boolean };

/** Life-balance wheel: an octagonal radar with layered series that grow from the centre. */
export function Radar({ axes, series, size = 420 }: { axes: { label: string; color: string }[]; series: RadarSeries[]; size?: number }) {
  const n = axes.length;
  const pad = 74;
  const R = size / 2 - pad;
  const cx = size / 2;
  const cy = size / 2;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, r: number) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r] as const;
  const ring = (f: number) => axes.map((_, i) => pt(i, R * f).join(",")).join(" ");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const root = useRef<SVGSVGElement>(null);
  const state = useRef<Record<string, number[]>>({});

  const visible = series.filter((s) => !hidden.has(s.key));
  const sig = JSON.stringify(visible.map((s) => [s.key, s.values]));

  useGSAP(
    () => {
      const svg = root.current;
      if (!svg) return;
      visible.forEach((s, si) => {
        const from = state.current[s.key] ?? new Array(n).fill(0);
        const proxy = { t: 0 };
        const poly = svg.querySelector<SVGPolygonElement>(`[data-poly="${s.key}"]`);
        const dots = svg.querySelectorAll<SVGCircleElement>(`[data-dot="${s.key}"]`);
        const draw = (vals: number[]) => {
          const pts = vals.map((v, i) => pt(i, (R * Math.max(0, Math.min(100, v))) / 100));
          poly?.setAttribute("points", pts.map((p) => p.join(",")).join(" "));
          dots.forEach((d, i) => {
            d.setAttribute("cx", String(pts[i][0]));
            d.setAttribute("cy", String(pts[i][1]));
          });
        };
        if (reduced()) {
          draw(s.values);
          state.current[s.key] = s.values;
          return;
        }
        gsap.to(proxy, {
          t: 1,
          duration: 1.1,
          delay: si * 0.12,
          ease: "expo.out",
          onUpdate: () => {
            const vals = s.values.map((v, i) => from[i] + (v - from[i]) * proxy.t);
            state.current[s.key] = vals;
            draw(vals);
          },
        });
      });
    },
    { dependencies: [sig, size], scope: root },
  );

  return (
    <div className="relative w-full">
      <svg ref={root} viewBox={`-54 0 ${size + 108} ${size}`} className="w-full h-auto select-none" role="img" aria-label={`Life balance: ${axes.map((a, i) => `${a.label} ${series[0]?.values[i] ?? 0}`).join(", ")}`}>
        <defs>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {[0.2, 0.4, 0.6, 0.8, 1].map((f) => (
          <polygon key={f} points={ring(f)} fill={f === 1 ? "var(--surface-2)" : "none"} fillOpacity={f === 1 ? 0.5 : 0} stroke="var(--line-strong)" strokeWidth={f === 1 ? 1.4 : 0.8} opacity={f === 1 ? 1 : 0.75} />
        ))}
        {axes.map((_, i) => {
          const [x, y] = pt(i, R + 18);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--line-strong)" strokeWidth={0.8} />;
        })}
        {visible.map((s) => (
          <g key={s.key}>
            <polygon data-poly={s.key} points={axes.map(() => `${cx},${cy}`).join(" ")} fill={s.color} fillOpacity={s.dashed ? 0.06 : 0.22} stroke={s.color} strokeWidth={1.6} strokeLinejoin="round" strokeDasharray={s.dashed ? "5 5" : undefined} />
            {axes.map((_, i) => (
              <circle key={i} data-dot={s.key} cx={cx} cy={cy} r={hover === i ? 5 : 3.6} fill={s.color} filter="url(#glow)" />
            ))}
          </g>
        ))}
        {axes.map((a, i) => {
          const [x, y] = pt(i, R + 34);
          const right = Math.cos(angle(i)) > 0.3;
          const left = Math.cos(angle(i)) < -0.3;
          const below = Math.sin(angle(i)) > 0.3;
          return (
            <g key={a.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="cursor-default">
              <circle cx={x} cy={y} r={15} fill="var(--surface)" stroke={hover === i ? a.color : "var(--line-strong)"} strokeWidth={1.4} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight={600} fill="var(--text)" className="num">
                {String(i + 1).padStart(2, "0")}
              </text>
              <text
                x={right ? x + 20 : left ? x - 20 : x}
                y={left || right ? y + 4 : below ? y + 30 : y - 22}
                textAnchor={right ? "start" : left ? "end" : "middle"}
                fontSize="11.5"
                fontWeight={600}
                fill="var(--text-2)"
                style={{ letterSpacing: "0.04em", textTransform: "uppercase" }}
              >
                {a.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 card px-3 py-2 text-xs shadow-lg min-w-36">
          <div className="font-semibold mb-1" style={{ color: axes[hover].color }}>{axes[hover].label}</div>
          {visible.map((s) => (
            <div key={s.key} className="flex justify-between gap-4">
              <span className="muted">{s.label}</span>
              <span className="num font-medium">{Math.round(s.values[hover])}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2 mt-1">
        {series.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={!hidden.has(s.key)}
            onClick={() => setHidden((h) => { const x = new Set(h); if (x.has(s.key)) x.delete(s.key); else x.add(s.key); return x; })}
            className={clsx("chip cursor-pointer transition-opacity", hidden.has(s.key) && "opacity-45")}
          >
            <span className="w-3 h-0.5 rounded" style={{ background: s.color, outline: s.dashed ? `1px dashed ${s.color}` : undefined }} />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Rows × days grid. Intensity 0..1 per cell; null = not scheduled (before the habit existed, a rest day, or the future).
 *  Scrolls so today is in view, with the labels pinned on the left. */
export function Heatmap({ rows, days, value, color = "var(--accent)", onCell, todayKey }: { rows: { id: string; label: string; color?: string }[]; days: string[]; value: (rowId: string, day: string) => number | null; color?: string; onCell?: (rowId: string, day: string) => void; todayKey?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    const cell = el?.querySelector<HTMLElement>("[data-today]");
    if (!el || !cell) return;
    // Put today near the right edge, leaving room for two later days.
    el.scrollLeft = Math.max(0, cell.offsetLeft + cell.offsetWidth * 3 - el.clientWidth);
  }, [todayKey, days.length]);
  return (
    <div ref={scroller} className="overflow-x-auto pb-1">
      <table className="border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-surface" />
            {days.map((d) => (
              <th key={d} {...(d === todayKey ? { "data-today": "" } : {})} className={clsx("text-[10px] num w-[18px]", d === todayKey ? "text-accent font-bold" : "faint font-medium")}>{Number(d.slice(8))}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row" className="sticky left-0 z-10 bg-surface text-left text-xs font-medium muted pr-3 whitespace-nowrap max-w-40 truncate">{r.label}</th>
              {days.map((d) => {
                const v = value(r.id, d);
                const c = r.color ?? color;
                return (
                  <td key={d} className="p-0">
                    <button
                      type="button"
                      disabled={v == null || !onCell}
                      onClick={() => onCell?.(r.id, d)}
                      title={`${r.label} · ${d}${v == null ? " · not scheduled" : ` · ${Math.round(v * 100)}%`}`}
                      aria-label={`${r.label}, ${d}${v == null ? ", not scheduled" : `, ${Math.round(v * 100)}% done`}`}
                      className={clsx("block size-[18px] rounded-[5px] transition-[transform,background-color] duration-200 enabled:hover:scale-110 enabled:cursor-pointer", d === todayKey && "ring-1 ring-accent ring-offset-1 ring-offset-surface")}
                      style={{
                        background: v == null ? "color-mix(in srgb, var(--surface-3) 35%, transparent)" : v === 0 ? "var(--surface-3)" : `color-mix(in srgb, ${c} ${Math.round(30 + v * 70)}%, var(--surface-3))`,
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Month calendar; filled days are streak days. */
export function StreakCalendar({ month, rate, today, threshold }: { month: string; rate: (d: string) => number | null; today: string; threshold: number }) {
  const days = useMemo(() => {
    const first = `${month}-01`;
    const offset = (dowOf(first) + 6) % 7; // Monday first
    const start = addDays(first, -offset);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);
  const trimmed = days[35].slice(0, 7) !== month ? days.slice(0, 35) : days;
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] faint font-medium mb-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {trimmed.map((d) => {
          const inMonth = d.slice(0, 7) === month;
          const r = d <= today ? rate(d) : null;
          const hit = r != null && r >= threshold;
          return (
            <div
              key={d}
              title={r == null ? d : `${d} · ${Math.round(r * 100)}% of habits`}
              className={clsx(
                "aspect-square rounded-full grid place-items-center text-[12px] num font-medium transition-colors",
                !inMonth && "opacity-30",
                hit ? "bg-accent text-on-accent" : r != null && r > 0 ? "text-ink" : "text-ink-3",
              )}
              style={{
                // Partial days fill in proportion to how much was done.
                background: !hit && r != null && r > 0 ? `color-mix(in srgb, var(--accent) ${Math.round(14 + (r / threshold) * 36)}%, transparent)` : undefined,
                boxShadow: d === today ? "inset 0 0 0 1.5px var(--accent)" : undefined,
              }}
            >
              {Number(d.slice(8))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

