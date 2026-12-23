"use client";
import { ThemeCharm, charmBurst } from "./charms";
import { useEffect, useRef, useState, type ReactNode, type ComponentType } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import clsx from "clsx";
import {
  Check, Droplet, Brain, Code2, BookOpen, Dumbbell, Footprints, Salad, Leaf, Library, Moon, Phone, ListChecks, Coffee, Sun,
  Heart, PenLine, Music, Bike, Apple, BedDouble, Timer, Target, Flame, Sparkles, Laptop, Wallet, Smile, Minus, Plus, X, Pill,
  GraduationCap, Languages, Users, type LucideProps,
} from "lucide-react";
import type { Area } from "@/lib/db/schema";
import { AREA_META, areaVar } from "@/lib/stats";

gsap.registerPlugin(useGSAP);

export const ICONS: Record<string, ComponentType<LucideProps>> = {
  check: Check, droplet: Droplet, brain: Brain, code: Code2, book: BookOpen, dumbbell: Dumbbell, footprints: Footprints,
  salad: Salad, leaf: Leaf, library: Library, moon: Moon, phone: Phone, list: ListChecks, coffee: Coffee, sun: Sun,
  heart: Heart, pen: PenLine, music: Music, bike: Bike, apple: Apple, bed: BedDouble, timer: Timer, target: Target,
  flame: Flame, sparkles: Sparkles, laptop: Laptop, wallet: Wallet, smile: Smile, pill: Pill, grad: GraduationCap,
  lang: Languages, people: Users,
};

export function Icon({ name, ...p }: { name: string } & LucideProps) {
  const C = ICONS[name] ?? Check;
  return <C aria-hidden {...p} />;
}

export function AreaTag({ area, className }: { area: Area; className?: string }) {
  return (
    <span className={clsx("chip", className)}>
      <span className="size-2 rounded-full" style={{ background: areaVar(area) }} />
      {AREA_META[area]?.short ?? area}
    </span>
  );
}

export function Card({ title, action, children, className, bodyClass, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={clsx("card flex flex-col", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2 min-h-12">
          {typeof title === "string" ? <h2 className="card-title">{title}</h2> : title}
          {action}
        </header>
      )}
      <div className={clsx("px-5 pb-5 flex-1 min-h-0", !title && !action && "pt-5", bodyClass)}>{children}</div>
    </section>
  );
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animated number: counts from its previous value to the new one. */
export function CountUp({ value, decimals = 0, className, suffix }: { value: number; decimals?: number; className?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + (suffix ?? "");
      if (reduced()) {
        el.textContent = fmt(value);
        prev.current = value;
        return;
      }
      const o = { v: prev.current };
      gsap.to(o, {
        v: value,
        duration: Math.min(1.1, 0.35 + Math.abs(value - prev.current) / 2000),
        ease: "expo.out",
        onUpdate: () => {
          el.textContent = fmt(o.v);
        },
      });
      prev.current = value;
    },
    { dependencies: [value] },
  );
  return <span ref={ref} className={clsx("num", className)}>{(0).toFixed(decimals)}</span>;
}

/** Progress ring with an animated sweep. */
export function Ring({ value, size = 88, stroke = 8, color = "var(--accent)", track = "var(--surface-3)", children, label }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const arc = useRef<SVGCircleElement>(null);
  const v = Math.max(0, Math.min(1, value || 0));
  useGSAP(
    () => {
      if (!arc.current) return;
      gsap.to(arc.current, { strokeDashoffset: c * (1 - v), duration: reduced() ? 0 : 0.9, ease: "expo.out" });
    },
    { dependencies: [v, c] },
  );
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v * 100)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle ref={arc} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Bar({ value, color = "var(--accent)", className, height = 8 }: { value: number; color?: string; className?: string; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const v = Math.max(0, Math.min(1, value || 0));
  useGSAP(() => {
    if (ref.current) gsap.to(ref.current, { scaleX: v, duration: reduced() ? 0 : 0.8, ease: "expo.out" });
  }, { dependencies: [v] });
  return (
    <div className={clsx("w-full rounded-full bg-surface-3 overflow-hidden", className)} style={{ height }} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div ref={ref} className="h-full rounded-full origin-left" style={{ background: color, transform: "scaleX(0)" }} />
    </div>
  );
}

/** Native <dialog> sheet: focus trapping, Esc to close, and top-layer stacking for free. */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      style={wide ? { width: "min(760px, calc(100vw - 24px))" } : undefined}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="flex flex-col max-h-[calc(100dvh-48px)]">
          <header className="flex items-center justify-between px-6 pt-5 pb-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>
          <div className="px-6 pb-4 overflow-y-auto">{children}</div>
          {footer && <footer className="flex items-center justify-end gap-2 px-6 py-4 border-t border-line">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={clsx("field", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="text-xs faint">{hint}</span>}
    </label>
  );
}

export function Seg<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 99999, label, format }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; label: string; format?: (n: number) => string }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-2 p-1">
      <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`Less ${label}`} onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))}>
        <Minus size={15} />
      </button>
      <span className="num min-w-14 text-center text-sm font-medium" aria-live="polite">{format ? format(value) : value}</span>
      <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, +(value + step).toFixed(2)))}>
        <Plus size={15} />
      </button>
    </div>
  );
}

export function Scale({ value, onChange, label, max = 5 }: { value: number | null; onChange: (v: number) => void; label: string; max?: number }) {
  return (
    <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${label} ${n} of ${max}`}
          onClick={() => onChange(n)}
          className={clsx(
            "size-9 rounded-lg border text-sm font-medium num cursor-pointer transition-colors",
            value != null && n <= value ? "bg-accent border-accent text-on-accent" : "border-line bg-surface-2 text-ink-2 hover:border-line-strong",
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, color }: { checked: boolean; onChange: (v: boolean) => void; label: string; color?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className="check"
      style={checked && color ? { background: color, borderColor: color } : undefined}
      onClick={() => {
        onChange(!checked);
        if (!checked && ref.current && !reduced()) {
          gsap.fromTo(ref.current, { scale: 0.7 }, { scale: 1, duration: 0.45, ease: "back.out(3)" });
          const r = ref.current.getBoundingClientRect();
          charmBurst(r.left + r.width / 2, r.top + r.height / 2);
        }
      }}
    >
      {checked && <Check size={14} strokeWidth={3} />}
    </button>
  );
}

/** Mounts a Hairline isometric figure. Loaded on the client only (it needs a DOM). */
export function Figure({ name, intensity = 0.55, play = false, className, label }: { name: string; intensity?: number; play?: boolean; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let fig: { destroy(): void } | undefined;
    let alive = true;
    import("@lucasmarkes/hairline").then((mod) => {
      const make = (mod as unknown as Record<string, (el: HTMLElement, o: object) => { destroy(): void }>)[name];
      if (alive && ref.current && make) fig = make(ref.current, { intensity, play, label });
    });
    return () => {
      alive = false;
      fig?.destroy();
    };
  }, [name, intensity, play, label]);
  return <div ref={ref} className={clsx("w-full aspect-[5/4]", className)} />;
}

export function Empty({ figure, title, body, action }: { figure: string; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-6">
      <div className="w-44 max-w-full">
        <Figure name={figure} label={title} play />
      </div>
      <h3 className="font-semibold mt-1">{title}</h3>
      <p className="text-sm muted max-w-sm">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function PageHeader({ title, sub, actions, figure }: { title: string; sub?: ReactNode; actions?: ReactNode; figure?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="flex items-center gap-4 min-w-0">
        {figure && (
          <div className="hidden sm:block w-20 shrink-0 -my-2">
            <Figure name={figure} label={title} intensity={0.7} />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-semibold flex items-center gap-2">{title}<ThemeCharm index={title.length} size={22} className="-mt-3" /></h1>
          {sub && <p className="muted text-sm mt-1">{sub}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
