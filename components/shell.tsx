"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import clsx from "clsx";
import { toast } from "sonner";
import {
  LayoutDashboard, CheckCircle2, ListTodo, Timer as TimerIcon, GraduationCap, Target, HeartPulse, Shapes, BellRing, Compass,
  Settings, Bell, Menu, X, Pause, Play, Square, Search, Plus, CornerDownLeft, Palette, Check,
} from "lucide-react";
import { useStore, fetcher, db, uid, useStoreSnapshot, onSyncChange } from "@/lib/client/store";
import { buildLogMap, xpTotals } from "@/lib/stats";
import { today } from "@/lib/time";
import { TimerProvider, useTimer, fmtClock, notify } from "./timer";
import { Bar } from "./ui";
import { CharmLayer, ThemeCharm, useThemeId } from "./charms";
import { THEMES, themeOf, applyTheme, isThemeId, currentThemeId, type ThemeId } from "@/lib/client/themes";
import type { Notification } from "@/lib/db/schema";

const NAV = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/habits", label: "Habits", icon: CheckCircle2 },
  { href: "/tasks", label: "Tasks", icon: ListTodo },
  { href: "/focus", label: "Focus timer", icon: TimerIcon },
  { href: "/study", label: "Study plan", icon: GraduationCap },
  { href: "/goals", label: "Year goals", icon: Target },
  { href: "/health", label: "Health", icon: HeartPulse },
  { href: "/board", label: "Vision board", icon: Shapes },
  { href: "/reminders", label: "Reminders", icon: BellRing },
  { href: "/playbook", label: "Playbook", icon: Compass },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden fill="none">
      <path d="M16 3 28 10v12l-12 7-12-7V10z" fill="var(--accent)" fillOpacity=".14" stroke="var(--accent)" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 17 28 10M16 17 4 10M16 17v12" stroke="var(--accent)" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10 13.5 16 17l6-3.5" stroke="var(--text)" strokeWidth="1.2" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}

/** The current theme, and a setter that applies it now and saves it to your settings (synced across devices). */
export function useTheme() {
  const id = useThemeId();
  const set = (next: ThemeId) => {
    applyTheme(next);
    void db.settings({ theme: next });
  };
  return { id, theme: themeOf(id), set };
}

/** Swatch preview of a theme: background, card, accent and two charm colours. */
export function ThemeSwatch({ id, size = 28 }: { id: ThemeId; size?: number }) {
  const [bg, surface, accent, c1, c2] = themeOf(id).swatch;
  return (
    <span className="relative inline-block shrink-0 rounded-[9px] overflow-hidden border border-line" style={{ width: size, height: size, background: bg }} aria-hidden>
      <span className="absolute rounded-[4px]" style={{ left: "18%", top: "18%", right: "18%", bottom: "38%", background: surface }} />
      <span className="absolute rounded-full" style={{ left: "18%", bottom: "14%", width: "22%", height: "22%", background: accent }} />
      <span className="absolute rounded-full" style={{ left: "44%", bottom: "14%", width: "18%", height: "18%", background: c1 }} />
      <span className="absolute rounded-full" style={{ left: "66%", bottom: "14%", width: "16%", height: "16%", background: c2 }} />
    </span>
  );
}

function ThemeMenu() {
  const { id, theme, set } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost w-full justify-start" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Palette size={17} /> <span className="flex-1 text-left truncate">{theme.name}</span> <ThemeSwatch id={id} size={20} />
      </button>
      {open && (
        <div role="menu" aria-label="Themes" className="absolute bottom-full left-0 right-0 mb-2 card p-1.5 shadow-lg z-40">
          {THEMES.map((t) => (
            <button key={t.id} role="menuitemradio" aria-checked={t.id === id} className={clsx("w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left text-sm cursor-pointer row-hover", t.id === id && "bg-surface-2")} onClick={() => { set(t.id); setOpen(false); }}>
              <ThemeSwatch id={t.id} size={24} />
              <span className="flex-1 min-w-0 truncate font-medium">{t.name}</span>
              {t.id === id && <Check size={14} className="text-accent" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Follow the theme saved in settings (so a theme picked on one device appears on the others). */
function useSyncedTheme(saved: string | undefined) {
  useEffect(() => {
    if (isThemeId(saved) && saved !== currentThemeId()) applyTheme(saved);
  }, [saved]);
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { data } = useStore();
  const xp = useMemo(() => (data ? xpTotals(data, buildLogMap(data.logs), today()) : null), [data]);
  return (
    <nav className="flex flex-col h-full" aria-label="Main">
      <div className="flex items-center gap-2.5 px-5 h-16">
        <Logo />
        <span className="font-semibold text-[17px] tracking-tight">Lifeboard</span>
        <ThemeCharm index={0} size={18} className="-ml-0.5 -mt-3" />
      </div>
      <ul className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
        {NAV.map(({ href, label, icon: I }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex items-center gap-3 h-10 px-3 rounded-xl text-[14px] font-medium transition-colors",
                  active ? "bg-accent-soft text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                <I size={18} className={active ? "text-accent" : undefined} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="p-4 space-y-3 border-t border-line">
        {xp && (
          <Link href="/" className="block rounded-xl p-3 bg-surface-2 hover:bg-surface-3 transition-colors">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold">Level {xp.level}</span>
              <span className="faint num">{xp.toNext.toLocaleString()} XP to go</span>
            </div>
            <Bar value={xp.levelProgress} height={6} />
          </Link>
        )}
        <ThemeMenu />
      </div>
    </nav>
  );
}

function TimerDock() {
  const { t, elapsed, remaining, pause, resume, stop } = useTimer();
  const path = usePathname();
  if (t.status === "idle" || path === "/focus") return null;
  const isBreak = t.phase === "break";
  return (
    <div className="fixed z-40 bottom-4 right-4 card flex items-center gap-3 pl-4 pr-2 py-2 shadow-lg" role="status">
      <Link href="/focus" className="flex flex-col leading-tight min-w-0">
        <span className="text-[11px] faint truncate max-w-40">{isBreak ? "Break" : t.label || "Focus"}</span>
        <span className={clsx("num text-lg font-semibold", isBreak && "text-success")}>{t.mode === "stopwatch" ? fmtClock(elapsed) : fmtClock(remaining)}</span>
      </Link>
      {t.status === "running" ? (
        <button className="btn btn-sm btn-icon" onClick={pause} aria-label="Pause timer"><Pause size={16} /></button>
      ) : (
        <button className="btn btn-sm btn-icon btn-primary" onClick={resume} aria-label="Resume timer"><Play size={16} /></button>
      )}
      <button className="btn btn-sm btn-icon btn-ghost" onClick={() => stop(true)} aria-label="Stop and log"><Square size={15} /></button>
    </div>
  );
}

/** Polls the scheduler while the app is open, and surfaces new notifications as toasts + browser notifications. */
function useReminderRunner() {
  const { data: items, mutate } = useSWR<Notification[]>("/api/notifications", fetcher, { refreshInterval: 60000 });
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const run = () => fetch("/api/cron/tick", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).then((r) => r?.fired && mutate()).catch(() => {});
    run();
    const i = setInterval(run, 60000);
    return () => clearInterval(i);
  }, [mutate]);
  useEffect(() => {
    if (!items) return;
    if (!seen.current) {
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    for (const n of items) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (n.read) continue;
      toast(n.title, { description: n.body, action: n.href ? { label: "Open", onClick: () => (location.href = n.href!) } : undefined, duration: 10000 });
      notify(n.title, n.body, n.href ?? undefined);
    }
  }, [items]);
  return { items: items ?? [], mutate };
}

function Inbox() {
  const { items, mutate } = useReminderRunner();
  const [open, setOpen] = useState(false);
  const unread = items.filter((n) => !n.read).length;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const markAll = async () => {
    mutate(items.map((n) => ({ ...n, read: true })), { revalidate: false });
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
  };
  const perm = typeof Notification !== "undefined" ? Notification.permission : "denied";
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost btn-icon relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={19} />
        {unread > 0 && <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-danger text-white text-[10px] font-bold grid place-items-center num">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-16 sm:top-12 sm:w-96 card shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 h-12 border-b border-line">
            <span className="font-semibold text-sm">Notifications</span>
            <div className="flex gap-1">
              {unread > 0 && <button className="btn btn-ghost btn-sm" onClick={markAll}>Mark all read</button>}
              <Link href="/reminders" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Manage</Link>
            </div>
          </div>
          {perm === "default" && (
            <button className="w-full text-left px-4 py-3 text-sm bg-accent-soft hover:brightness-110" onClick={() => Notification.requestPermission().then(() => setOpen(false))}>
              Turn on desktop notifications so reminders pop up even when this tab is in the background.
            </button>
          )}
          <ul className="max-h-[60vh] overflow-y-auto divide-y divide-line">
            {items.length === 0 && <li className="px-4 py-10 text-center text-sm muted">Nothing yet. Reminders you set will land here.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <Link href={n.href ?? "#"} onClick={() => setOpen(false)} className="flex gap-3 px-4 py-3 row-hover">
                  <span className={clsx("mt-1.5 size-2 rounded-full shrink-0", n.read ? "bg-transparent" : "bg-accent")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{n.title}</span>
                    {n.body && <span className="block text-xs muted line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] faint mt-0.5">{new Date(n.createdAt).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}{n.emailed ? " · emailed" : ""}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** ⌘K: jump anywhere, or type a task and press Enter to add it. */
function Command({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const router = useRouter();
  const { data } = useStore();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) {
      setQ("");
      setI(0);
      d.showModal();
    }
    if (!open && d?.open) d.close();
  }, [open]);
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const nav = NAV.filter((n) => !s || n.label.toLowerCase().includes(s)).map((n) => ({ key: n.href, label: `Go to ${n.label}`, run: () => router.push(n.href) }));
    const habits = (data?.habits ?? []).filter((h) => s && h.name.toLowerCase().includes(s)).slice(0, 4).map((h) => ({ key: h.id, label: `Habit: ${h.name}`, run: () => router.push("/habits") }));
    const add = s ? [{ key: "add", label: `Add task “${q.trim()}”`, run: () => { db.create("tasks", { id: uid(), title: q.trim(), notes: "", list: "work", area: "work", priority: 2, status: "todo", dueAt: null, durationMin: 25, remindBeforeMin: null, remindEmail: false, remindedAt: null, checklist: [], completedAt: null, sort: Date.now() % 1e6, createdAt: new Date().toISOString() }); toast.success("Task added"); } }] : [];
    return [...add, ...nav, ...habits];
  }, [q, data, router]);
  const run = (k: number) => {
    items[k]?.run();
    onClose();
  };
  return (
    <dialog ref={ref} className="sheet" style={{ marginTop: "12vh", width: "min(600px, calc(100vw - 24px))" }} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="flex items-center gap-3 px-4 h-14 border-b border-line">
        <Search size={18} className="faint" aria-hidden />
        <input
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            if (e.key === "Enter") { e.preventDefault(); run(i); }
          }}
          placeholder="Jump to… or type a task and press Enter"
          className="flex-1 bg-transparent outline-none text-[15px]"
          aria-label="Command"
        />
        <kbd className="chip">Esc</kbd>
      </div>
      <ul className="max-h-80 overflow-y-auto p-2" role="listbox">
        {items.map((it, k) => (
          <li key={it.key} role="option" aria-selected={k === i}>
            <button className={clsx("w-full flex items-center justify-between gap-3 px-3 h-10 rounded-lg text-sm text-left", k === i ? "bg-accent-soft" : "hover:bg-surface-2")} onMouseEnter={() => setI(k)} onClick={() => run(k)}>
              <span className="flex items-center gap-2 truncate">{it.key === "add" && <Plus size={15} className="text-accent" />}{it.label}</span>
              {k === i && <CornerDownLeft size={14} className="faint" />}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

/** Shows "Saving…" only when a save takes longer than 400 ms, so quick saves never flicker. */
function SyncStatus() {
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = onSyncChange((n) => {
      clearTimeout(t);
      if (n > 0) t = setTimeout(() => setSaving(true), 400);
      else setSaving(false);
    });
    return () => { off(); clearTimeout(t); };
  }, []);
  return (
    <span aria-live="polite" className={clsx("hidden sm:flex items-center gap-1.5 text-xs muted mr-1 transition-opacity duration-200", saving ? "opacity-100" : "opacity-0")}>
      <span className="size-1.5 rounded-full bg-accent animate-pulse" aria-hidden />
      {saving ? "Saving…" : ""}
    </span>
  );
}

function Topbar({ onMenu, onCommand }: { onMenu: () => void; onCommand: () => void }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  return (
    <header className="sticky top-0 z-30 h-16 flex items-center gap-3 px-4 sm:px-6 bg-bg/85 backdrop-blur-md border-b border-line">
      <button className="btn btn-ghost btn-icon lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu size={20} /></button>
      <div className="lg:hidden flex items-center gap-2"><Logo size={26} /><span className="font-semibold">Lifeboard</span></div>
      <button onClick={onCommand} className="hidden sm:flex items-center gap-2 h-9 px-3 rounded-xl border border-line bg-surface-2 text-sm faint hover:border-line-strong transition-colors w-72 cursor-pointer">
        <Search size={15} /> Search or add a task <kbd className="ml-auto chip h-5 text-[11px]">⌘K</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1">
        <SyncStatus />
        {now && <span className="hidden md:block text-sm muted mr-2 num">{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} · {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>}
        <button className="btn btn-ghost btn-icon sm:hidden" onClick={onCommand} aria-label="Search"><Search size={19} /></button>
        <Inbox />
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useStoreSnapshot();
  const { data: store } = useStore();
  useSyncedTheme(store?.settings.theme);
  const [menu, setMenu] = useState(false);
  const [cmd, setCmd] = useState(false);
  const path = usePathname();
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmd((c) => !c);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const fullBleed = path.startsWith("/board");
  return (
    <TimerProvider>
      <CharmLayer />
      <div className="min-h-dvh lg:pl-64">
        <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 bg-bg-2 border-r border-line z-30">
          <Sidebar />
        </aside>
        {menu && (
          <div className="lg:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/50" onClick={() => setMenu(false)} />
            <aside className="absolute inset-y-0 left-0 w-72 bg-bg-2 border-r border-line shadow-lg">
              <button className="btn btn-ghost btn-icon absolute right-3 top-3" onClick={() => setMenu(false)} aria-label="Close menu"><X size={20} /></button>
              <Sidebar onNavigate={() => setMenu(false)} />
            </aside>
          </div>
        )}
        <Topbar onMenu={() => setMenu(true)} onCommand={() => setCmd(true)} />
        <main className={clsx(fullBleed ? "" : "px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1500px] mx-auto")}>{children}</main>
        <TimerDock />
        <Command open={cmd} onClose={() => setCmd(false)} />
      </div>
    </TimerProvider>
  );
}
