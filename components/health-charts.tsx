"use client";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type Point = { key: string; label: string; value: number | null; full?: string };

/** Width of an element, kept up to date (so SVG text is never stretched). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Round axis ticks (1, 2, 5 × 10^n steps) covering lo..hi. */
export function niceTicks(lo: number, hi: number, count = 4) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (hi - lo < 1e-9) {
    const pad = Math.abs(hi) * 0.1 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  const step = (r >= 7.5 ? 10 : r >= 3.5 ? 5 : r >= 1.5 ? 2 : 1) * mag;
  const start = Math.floor(lo / step + 1e-9) * step;
  const end = Math.ceil(hi / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

const fmtTick = (v: number) => (Math.abs(v) >= 10000 ? `${+(v / 1000).toFixed(1)}k` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(+v.toFixed(2)));

/**
 * A time series as bars or a line, with a y-axis, gridlines, date labels at the bottom,
 * an optional target line, and a readout on hover / tap / keyboard.
 */
export function TimeChart({
  data, kind, color, height = 170, min, max, zero = kind === "bar", target, format = (n) => String(n), tickFormat = fmtTick, yLabels, valueLabels = kind === "bar", empty = "No entries yet", colorOf, highlight,
}: {
  data: Point[]; kind: "bar" | "line"; color: string; height?: number; min?: number; max?: number; zero?: boolean; target?: number;
  format?: (n: number) => string; tickFormat?: (n: number) => string; yLabels?: Record<number, string>; valueLabels?: boolean; empty?: string;
  /** Per-bar colour (bars only). */
  colorOf?: (v: number, i: number) => string;
  /** Key of the day to emphasise (default: the last one). */
  highlight?: string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const clip = useId().replace(/:/g, "");
  const vals = data.map((d) => d.value).filter((v): v is number => v != null);
  const has = vals.some((v) => v !== 0);

  const ticks = useMemo(() => {
    if (yLabels) return Object.keys(yLabels).map(Number).sort((a, b) => a - b);
    let lo = min ?? (has ? Math.min(...vals) : 0);
    let hi = max ?? (has ? Math.max(...vals) : 1);
    if (target != null) { lo = Math.min(lo, target); hi = Math.max(hi, target); }
    if (zero) lo = Math.min(0, lo);
    if (min == null && max == null && !zero && has) { const pad = (hi - lo) * 0.15 || 1; lo -= pad; hi += pad; }
    return niceTicks(lo, hi, 4);
  }, [vals.join(","), min, max, target, zero, yLabels, has]); // eslint-disable-line react-hooks/exhaustive-deps

  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const axisW = Math.max(26, ...ticks.map((t) => (yLabels?.[t] ?? tickFormat(t)).length * 6.2 + 8));
  const padT = valueLabels ? 18 : 10, padB = 24, padR = 6;
  const W = Math.max(width, 120), H = height;
  const plotW = W - axisW - padR, plotH = H - padT - padB;
  const n = data.length;
  const slot = plotW / Math.max(1, n);
  const x = (i: number) => axisW + (kind === "bar" ? slot * (i + 0.5) : n <= 1 ? plotW / 2 : (i / (n - 1)) * (plotW - 12) + 6);
  const y = (v: number) => padT + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const barW = Math.max(3, Math.min(28, slot * 0.62));
  // Thin the date labels so they never collide.
  const labelW = Math.max(...data.map((d) => d.label.length), 1) * 6.4 + 12;
  const every = Math.max(1, Math.ceil((n * labelW) / Math.max(1, plotW)));
  const hi_ = highlight ? Math.max(0, data.findIndex((d) => d.key === highlight)) : n - 1;
  const showLabel = (i: number) => i === hi_ || i === n - 1 || (i % every === 0 && n - 1 - i >= every);

  // Line path with gaps for missing days.
  const segs: string[] = [];
  let cur = "";
  data.forEach((d, i) => {
    if (d.value == null) { if (cur) segs.push(cur); cur = ""; return; }
    cur += `${cur ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  // Dashed bridges across days with no entry, so the trend stays readable without inventing values.
  const bridges: string[] = [];
  let prev = -1;
  data.forEach((d, i) => {
    if (d.value == null) return;
    if (prev >= 0 && i - prev > 1) bridges.push(`M${x(prev).toFixed(1)},${y(data[prev].value!).toFixed(1)}L${x(i).toFixed(1)},${y(d.value).toFixed(1)}`);
    prev = i;
  });
  const area = kind === "line" && segs.length ? segs.map((s) => { const pts = s.slice(1).split("L"); const first = pts[0].split(",")[0], last = pts[pts.length - 1].split(",")[0]; return `${s}L${last},${padT + plotH}L${first},${padT + plotH}Z`; }) : [];

  useGSAP(() => {
    if (reduced() || !svgRef.current || !width) return;
    const s = svgRef.current;
    gsap.from(s.querySelectorAll(".tc-bar"), { scaleY: 0, transformOrigin: "50% 100%", duration: 0.7, ease: "expo.out", stagger: 0.025 });
    s.querySelectorAll<SVGPathElement>(".tc-line").forEach((p) => {
      const len = p.getTotalLength();
      gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1, ease: "expo.out" });
    });
    gsap.from(s.querySelectorAll(".tc-area, .tc-dot, .tc-val"), { opacity: 0, duration: 0.6, delay: 0.25 });
  }, { dependencies: [width > 0, data.map((d) => d.value).join(",")], scope: svgRef });

  const pick = (clientX: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = clientX - r.left;
    let best = -1, dist = Infinity;
    data.forEach((_, i) => { const dd = Math.abs(x(i) - px); if (dd < dist) { dist = dd; best = i; } });
    setHover(best);
  };
  const hv = hover != null ? data[hover] : null;

  return (
    <div ref={box} className="relative select-none" style={{ height: H }}>
      {width > 0 && (
        <svg
          ref={svgRef} width={W} height={H} className="block overflow-visible outline-none" tabIndex={0}
          role="img" aria-label={data.map((d) => `${d.full ?? d.label}: ${d.value == null ? "no entry" : format(d.value)}`).join(", ")}
          onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
            else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
            else if (e.key === "Escape") setHover(null);
          }}
          onBlur={() => setHover(null)}
        >
          <defs>
            <linearGradient id={`g${clip}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          {/* grid + y axis */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={axisW} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} strokeDasharray={t === lo ? undefined : "2 4"} />
              <text x={axisW - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num" fontSize={10} fill="var(--text-3)">{yLabels?.[t] ?? tickFormat(t)}</text>
            </g>
          ))}
          {/* x labels */}
          {data.map((d, i) => showLabel(i) && (
            <text key={d.key} x={x(i)} y={H - 6} textAnchor={kind === "line" && i === 0 ? "start" : kind === "line" && i === n - 1 ? "end" : "middle"} className="num" fontSize={10} fill={i === hi_ ? "var(--text-2)" : "var(--text-3)"} fontWeight={i === hi_ ? 600 : 400}>{d.label}</text>
          ))}
          {/* bars */}
          {kind === "bar" && data.map((d, i) => d.value != null && d.value > 0 && (
            <g key={d.key}>
              <rect className="tc-bar" x={x(i) - barW / 2} y={y(d.value)} width={barW} height={Math.max(2, y(lo) - y(d.value))} rx={Math.min(5, barW / 3)} style={{ fill: colorOf?.(d.value, i) ?? color }} opacity={hover == null || hover === i ? 0.92 : 0.45} />
              {valueLabels && slot >= 22 && <text className="tc-val num" x={x(i)} y={y(d.value) - 5} textAnchor="middle" fontSize={9.5} fill="var(--text-2)">{tickFormat(d.value)}</text>}
            </g>
          ))}
          {/* line */}
          {kind === "line" && (
            <>
              {area.map((p, i) => <path key={i} className="tc-area" d={p} fill={`url(#g${clip})`} />)}
              {bridges.map((p, i) => <path key={`b${i}`} className="tc-dot" d={p} fill="none" stroke={color} strokeWidth={1.5} strokeDasharray="3 4" opacity={0.6} />)}
              {segs.map((p, i) => <path key={i} className="tc-line" d={p} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />)}
              {data.map((d, i) => d.value != null && <circle key={d.key} className="tc-dot" cx={x(i)} cy={y(d.value)} r={hover === i ? 5 : 3.2} fill="var(--surface)" stroke={color} strokeWidth={2} />)}
            </>
          )}
          {/* target */}
          {target != null && (
            <g>
              <line x1={axisW} x2={W - padR} y1={y(target)} y2={y(target)} stroke="var(--text-2)" strokeWidth={1.2} strokeDasharray="5 4" opacity={0.75} />
              <text x={axisW + 6} y={y(target) - 6} fontSize={10} className="num" fill="var(--text-2)" style={{ paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 4, strokeLinejoin: "round" }}>target {format(target)}</text>
            </g>
          )}
          {/* hover */}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} stroke="var(--line-strong)" strokeWidth={1} pointerEvents="none" />}
        </svg>
      )}
      {width > 0 && !has && (
        <div className="absolute grid place-items-center pointer-events-none" style={{ left: axisW, right: padR, top: padT, height: plotH }}>
          <span className="text-xs muted bg-surface/80 px-2.5 py-1 rounded-full border border-line">{empty}</span>
        </div>
      )}
      {hv && (
        <div
          className="absolute z-20 pointer-events-none -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-2.5 py-1.5 shadow-lg text-xs whitespace-nowrap"
          style={{ left: Math.min(Math.max(x(hover!), 60), W - 60), top: hv.value != null ? Math.max(8, y(hv.value) - 8) : padT + plotH / 2 }}
        >
          <span className="muted">{hv.full ?? hv.label}</span> <b className="num text-ink ml-1">{hv.value == null ? "no entry" : format(hv.value)}</b>
        </div>
      )}
    </div>
  );
}

/** Latest · average · best, for the line under a chart title. */
export function Summary({ items }: { items: { label: string; value: string; note?: string; tone?: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2 mb-3">
      {items.map((it) => (
        <div key={it.label} className="rounded-xl bg-surface-2 px-3 py-2 min-w-0">
          <dt className="text-[10px] uppercase tracking-wide faint font-semibold truncate">{it.label}</dt>
          <dd className="num text-sm font-semibold truncate" style={it.tone ? { color: it.tone } : undefined}>{it.value}</dd>
          {it.note && <dd className="text-[10px] faint truncate">{it.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/* ───────────────────────── Isometric water tank ───────────────────────── */

const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
type P = [number, number];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const pts = (...p: P[]) => p.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");

/** Colour for a day's water, by share of the target. */
export const waterTone = (ml: number, target: number) => (ml >= target ? "var(--area-study)" : ml >= target * 0.6 ? "var(--success)" : ml >= target * 0.3 ? "var(--warn)" : "var(--danger)");

/**
 * An isometric glass tank that fills to `ml` of `target`, with a moving wave on the surface,
 * graduation marks every 0.5 L, and rising bubbles. Respects reduced motion.
 */
export function WaterTank({ ml, target, size = 190 }: { ml: number; target: number; size?: number }) {
  const a = 52, b = 52, h = 118; // left depth, right depth, height (px, before scaling)
  const W = (a + b) * C30 + 24, H = h + (a + b) * S30 + 26;
  const o: P = [12 + a * C30, H - 12]; // front-bottom corner
  const L: P = [-a * C30, -a * S30], R: P = [b * C30, -b * S30];
  const up = (k: number): P => [0, -k];
  const fill = Math.min(1, ml / Math.max(1, target));
  const g = {
    o, l: add(o, L), r: add(o, R), back: add(add(o, L), R),
  };
  const ref = useRef<SVGSVGElement>(null);
  const level = useRef({ f: 0 });
  const phase = useRef(0);
  const latest = useRef({ ml, target });
  latest.current = { ml, target };
  const gid = useId().replace(/:/g, "");

  // Draw the water for the current level and wave phase straight into the SVG (no re-render per frame).
  const draw = () => {
    const svg = ref.current;
    if (!svg) return;
    const hw = h * level.current.f;
    const amp = level.current.f > 0.02 && level.current.f < 0.995 ? 2.2 : 0;
    const wave = (from: P, vec: P, steps = 14) => {
      const out: P[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        out.push([from[0] + vec[0] * t, from[1] + vec[1] * t - hw + Math.sin(t * Math.PI * 2 + phase.current) * amp * Math.sin(t * Math.PI)]);
      }
      return out;
    };
    const lw = wave(g.o, L), rw = wave(g.o, R);
    const set = (sel: string, d: string) => svg.querySelector(sel)?.setAttribute("d", d);
    set(".w-left", hw <= 0 ? "" : `M${g.o.join(",")}L${g.l.join(",")}${lw.slice().reverse().map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("")}Z`);
    set(".w-right", hw <= 0 ? "" : `M${g.o.join(",")}L${g.r.join(",")}${rw.slice().reverse().map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("")}Z`);
    // Top surface: the front edges follow the wave, the back edges are straight.
    const top = hw <= 0 ? "" : `M${lw[lw.length - 1].join(",")}${lw.slice().reverse().slice(1).map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("")}${rw.slice(1).map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("")}L${add(g.back, up(hw)).join(",")}Z`;
    set(".w-top", top);
    const lbl = svg.querySelector(".w-pct");
    if (lbl) lbl.textContent = `${Math.round((latest.current.ml / Math.max(1, latest.current.target)) * 100)}%`;
    svg.querySelector(".w-bubbles")?.setAttribute("opacity", level.current.f > 0.12 ? "1" : "0");
  };

  useEffect(() => {
    if (reduced()) {
      level.current.f = fill;
      draw();
      return;
    }
    const tween = gsap.to(level.current, { f: fill, duration: 1.1, ease: "power3.out", onUpdate: draw });
    return () => { tween.kill(); };
  }, [fill, ml, target]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reduced()) return;
    const tick = () => { phase.current += 0.06; draw(); };
    gsap.ticker.add(tick);
    // Bubbles rise from the floor to just under the surface (re-measured on every loop).
    const bubbles = Array.from(ref.current?.querySelectorAll(".w-bubble") ?? []);
    const tweens = bubbles.map((el, i) =>
      gsap.fromTo(el, { y: 0, opacity: 0 }, {
        y: () => -h * level.current.f * 0.82,
        keyframes: { opacity: [0, 0.85, 0.85, 0] },
        duration: 2.4 + i * 0.5, ease: "sine.in", repeat: -1, repeatRefresh: true, delay: i * 0.8,
      }),
    );
    return () => { gsap.ticker.remove(tick); tweens.forEach((t) => t.kill()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Graduations every 0.5 L up the right face.
  const marks = Math.max(1, Math.floor(target / 500));
  const markEvery = h / (target / 500);
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={size} height={(size * H) / W} role="img" aria-label={`Water ${(ml / 1000).toFixed(2)} of ${(target / 1000).toFixed(1)} litres`} className="block overflow-visible">
      <defs>
        <linearGradient id={`wl${gid}`} x1="0" x2="1"><stop offset="0" stopColor="var(--area-study)" stopOpacity="0.95" /><stop offset="1" stopColor="var(--area-study)" stopOpacity="0.75" /></linearGradient>
        <clipPath id={`clip${gid}`}><polygon points={pts(g.o, g.l, add(g.l, up(h)), add(g.back, up(h)), add(g.r, up(h)), g.r)} /></clipPath>
      </defs>
      {/* shadow */}
      <ellipse cx={o[0] + (R[0] + L[0]) / 2} cy={o[1] + (R[1] + L[1]) / 2 + 2} rx={(a + b) * C30 * 0.55} ry={(a + b) * S30 * 0.55} fill="var(--text)" opacity={0.05} />
      {/* back glass faces */}
      <polygon points={pts(g.l, g.back, add(g.back, up(h)), add(g.l, up(h)))} fill="var(--surface-3)" opacity={0.45} />
      <polygon points={pts(g.r, g.back, add(g.back, up(h)), add(g.r, up(h)))} fill="var(--surface-3)" opacity={0.3} />
      <polyline points={pts(g.l, g.back, g.r)} fill="none" stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="3 3" />
      <line x1={g.back[0]} y1={g.back[1]} x2={g.back[0]} y2={g.back[1] - h} stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="3 3" />
      {/* water */}
      <g clipPath={`url(#clip${gid})`}>
        <path className="w-left" style={{ fill: "color-mix(in srgb, var(--area-study) 78%, #000 22%)" }} />
        <path className="w-right" fill={`url(#wl${gid})`} />
        <path className="w-top" style={{ fill: "color-mix(in srgb, var(--area-study) 55%, #fff 45%)" }} opacity={0.95} />
        <g className="w-bubbles" opacity={0}>{[0, 1, 2].map((i) => <circle key={i} className="w-bubble" cx={o[0] + (i - 1) * 14 + 6} cy={o[1] - 10 - i * 4} r={2.2 - i * 0.4} fill="#fff" opacity={0} />)}</g>
      </g>
      {/* graduations */}
      {Array.from({ length: marks }, (_, i) => {
        const k = (i + 1) * markEvery;
        const p1 = add(add(g.o, [R[0] * 0.72, R[1] * 0.72]), up(k)), p2 = add(g.r, up(k));
        return (
          <g key={i}>
            <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="var(--text-2)" strokeWidth={1} opacity={0.6} />
            {(i + 1) % 2 === 0 && <text x={p2[0] + 5} y={p2[1]} dy="0.32em" fontSize={9} className="num" fill="var(--text-3)">{(i + 1) / 2}L</text>}
          </g>
        );
      })}
      {/* front glass edges and rim */}
      <polygon points={pts(add(g.o, up(h)), add(g.l, up(h)), add(g.back, up(h)), add(g.r, up(h)))} fill="var(--surface)" opacity={0.08} stroke="var(--text-2)" strokeWidth={1.3} strokeLinejoin="round" />
      <polyline points={pts(add(g.l, up(h)), g.l, g.o, g.r, add(g.r, up(h)))} fill="none" stroke="var(--text-2)" strokeWidth={1.3} strokeLinejoin="round" />
      <line x1={o[0]} y1={o[1]} x2={o[0]} y2={o[1] - h} stroke="var(--text-2)" strokeWidth={1.3} />
      {/* glass shine */}
      <polygon points={pts(add(g.o, [L[0] * 0.22, L[1] * 0.22 - 14]), add(g.o, [L[0] * 0.27, L[1] * 0.27 - 14]), add(g.o, [L[0] * 0.27, L[1] * 0.27 - h * 0.78]), add(g.o, [L[0] * 0.22, L[1] * 0.22 - h * 0.78]))} fill="#fff" opacity={0.22} />
      <text className="w-pct num" x={o[0] + R[0] / 2} y={o[1] + R[1] / 2 - h * 0.45} textAnchor="middle" fontSize={15} fontWeight={700} fill="var(--text)" style={{ paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 4 }} />
    </svg>
  );
}
