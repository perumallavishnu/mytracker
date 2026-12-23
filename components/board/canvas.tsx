"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import {
  MousePointer2, Hand, StickyNote, Type, Square, MoveUpRight, PenLine, ImagePlus, Smile, Minus, Plus, Maximize, Undo2, Redo2,
  Trash2, Copy, BringToFront, SendToBack, Check, Loader2, Circle, Diamond, ChevronUp, Frame,
} from "lucide-react";
import { STICKERS, Sticker, isWord } from "./stickers";

/* ---------------- Types ---------------- */
type Pt = { x: number; y: number };
type End = { id: string } | Pt;
type Base = { id: string; x: number; y: number; w: number; h: number; rot: number };
export type Item =
  | (Base & { type: "note"; text: string; color: string })
  | (Base & { type: "text"; text: string; size: number; color?: string })
  | (Base & { type: "image"; src: string; uploading?: boolean })
  | (Base & { type: "sticker"; sticker: string })
  | (Base & { type: "shape"; shape: ShapeKind; color: string; label?: string })
  | (Base & { type: "arrow"; from: End; to: End; color: string })
  | (Base & { type: "draw"; points: number[]; color: string; width: number });

type Tool = "select" | "hand" | "note" | "text" | "shape" | "arrow" | "pen";
/** "rect" is a section: it carries the items inside it when moved. */
export type ShapeKind = "rect" | "ellipse" | "diamond";
const SHAPES: { kind: ShapeKind; label: string; Icon: typeof Square; hint: string }[] = [
  { kind: "rect", label: "Section", Icon: Frame, hint: "Groups what's inside it" },
  { kind: "ellipse", label: "Circle", Icon: Circle, hint: "Hold Shift for a perfect circle" },
  { kind: "diamond", label: "Diamond", Icon: Diamond, hint: "Hold Shift for equal sides" },
];
type Corner = "nw" | "ne" | "sw" | "se";
const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];
const SECTION_HEADER = 44; // world px: double-tap here to rename a section
const DOUBLE_TAP_MS = 350;
type View = { x: number; y: number; s: number };

const NOTE_COLORS: Record<string, { bg: string; fg: string }> = {
  yellow: { bg: "#fff3a6", fg: "#3d3200" },
  blue: { bg: "#cfe0ff", fg: "#0c2a66" },
  lime: { bg: "#ddf7b0", fg: "#213d00" },
  pink: { bg: "#ffd3e6", fg: "#5c0f33" },
  violet: { bg: "#e6d8ff", fg: "#33156b" },
  amber: { bg: "#ffe0b0", fg: "#4d2b00" },
  indigo: { bg: "#d7dafe", fg: "#1d1f66" },
  white: { bg: "#ffffff", fg: "#111827" },
};
const INK: Record<string, string> = { ink: "var(--text)", blue: "#4d84ff", lime: "#7cc21a", pink: "#ff5f8f", amber: "#ffb020", violet: "#b07bff", red: "#ff4d5e" };
const SHAPE_COLORS: Record<string, string> = { blue: "#4d84ff", lime: "#7cc21a", pink: "#ff5f8f", amber: "#ffb020", violet: "#b07bff", cyan: "#2cc8e8", ink: "#8f9bbd" };

const isPt = (e: End): e is Pt => "x" in e;
const uid = () => crypto.randomUUID();
const clampS = (s: number) => Math.min(4, Math.max(0.1, s));

/* ---------------- Geometry ---------------- */
function center(i: Base): Pt {
  return { x: i.x + i.w / 2, y: i.y + i.h / 2 };
}
function edgePoint(i: Base, toward: Pt): Pt {
  const c = center(i);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const sx = (i.w / 2 + 6) / Math.abs(dx || 1e-9);
  const sy = (i.h / 2 + 6) / Math.abs(dy || 1e-9);
  const t = Math.min(sx, sy, 1);
  return { x: c.x + dx * t, y: c.y + dy * t };
}
function arrowGeom(a: Extract<Item, { type: "arrow" }>, byId: Map<string, Item>) {
  const fi = !isPt(a.from) ? byId.get(a.from.id) : undefined;
  const ti = !isPt(a.to) ? byId.get(a.to.id) : undefined;
  const fc = isPt(a.from) ? a.from : fi ? center(fi) : { x: 0, y: 0 };
  const tc = isPt(a.to) ? a.to : ti ? center(ti) : { x: 0, y: 0 };
  const p1 = fi ? edgePoint(fi, tc) : fc;
  const p2 = ti ? edgePoint(ti, fc) : tc;
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const bend = Math.min(60, len * 0.12);
  const nx = -(p2.y - p1.y) / (len || 1);
  const ny = (p2.x - p1.x) / (len || 1);
  const c = { x: mx + nx * bend, y: my + ny * bend };
  return { p1, p2, c, d: `M${p1.x},${p1.y} Q${c.x},${c.y} ${p2.x},${p2.y}` };
}
function bbox(items: Item[], byId: Map<string, Item>) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const i of items) {
    if (i.type === "arrow") {
      const g = arrowGeom(i, byId);
      for (const p of [g.p1, g.p2]) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
      continue;
    }
    x1 = Math.min(x1, i.x); y1 = Math.min(y1, i.y); x2 = Math.max(x2, i.x + i.w); y2 = Math.max(y2, i.y + i.h);
  }
  return isFinite(x1) ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
}
/** Is `it` fully inside the section `sec`? */
function contained(it: Item, sec: Base, byId: Map<string, Item>) {
  const b = it.type === "arrow" ? bbox([it], byId) : it;
  return !!b && b.x >= sec.x && b.y >= sec.y && b.x + b.w <= sec.x + sec.w && b.y + b.h <= sec.y + sec.h;
}
const isSection = (i: Item | undefined): i is Extract<Item, { type: "shape" }> => i?.type === "shape" && i.shape === "rect";

/* ---------------- Image upload ---------------- */
async function compress(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  if (file.type === "image/gif" && file.size < 3.5e6) return { blob: file, w, h };
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode image"))), "image/webp", 0.85));
  return { blob, w, h };
}

/* ---------------- Component ---------------- */
type Drag =
  | { kind: "pan"; sx: number; sy: number; v: View }
  | { kind: "move"; start: Pt; orig: Map<string, Item>; moved: boolean }
  | { kind: "resize"; id: string; orig: Item; start: Pt; aspect: boolean; corner: Corner }
  | { kind: "create"; id: string; start: Pt; shape: ShapeKind; made: boolean }
  | { kind: "rotate"; id: string; c: Pt }
  | { kind: "marquee"; start: Pt; cur: Pt; add: boolean; base: Set<string> }
  | { kind: "arrow"; id: string }
  | { kind: "draw"; id: string; pts: number[] };

export function BoardCanvas({ initial, onChange, saving }: { initial: Item[]; onChange: (items: Item[]) => void; saving: "saved" | "saving" | "error" }) {
  const [items, setItemsRaw] = useState<Item[]>(initial);
  const [view, setView] = useState<View>({ x: 0, y: 0, s: 1 });
  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [space, setSpace] = useState(false);
  const [noteColor, setNoteColor] = useState("yellow");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [shapeMenu, setShapeMenu] = useState(false);
  const lastTap = useRef<{ key: string; t: number; x: number; y: number } | null>(null);
  const editBase = useRef<Item[] | null>(null);
  const focusOnUp = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const pinch = useRef<{ d: number; v: View; mid: Pt } | null>(null);
  const past = useRef<Item[][]>([]);
  const future = useRef<Item[][]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const viewRef = useRef(view);
  viewRef.current = view;

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  /** Commit a change: records undo history and schedules a save. */
  const commit = useCallback((next: Item[], record = true) => {
    if (record) {
      past.current.push(itemsRef.current);
      if (past.current.length > 120) past.current.shift();
      future.current = [];
    }
    setItemsRaw(next);
    onChange(next);
  }, [onChange]);
  /** Live update during a drag (history recorded at drag start). */
  const live = useCallback((next: Item[]) => setItemsRaw(next), []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(itemsRef.current);
    setItemsRaw(prev);
    onChange(prev);
    setSel(new Set());
  }, [onChange]);
  const redo = useCallback(() => {
    const nx = future.current.pop();
    if (!nx) return;
    past.current.push(itemsRef.current);
    setItemsRaw(nx);
    onChange(nx);
  }, [onChange]);

  /* ----- Text editing: one undo step per edit session, saved while typing ----- */
  const startEdit = useCallback((id: string) => {
    editBase.current = itemsRef.current;
    setSel(new Set([id]));
    setEditing(id);
  }, []);
  const applyText = (list: Item[], id: string, text: string, height?: number) =>
    list.map((i) => {
      if (i.id !== id) return i;
      if (i.type === "shape") return { ...i, label: text };
      if (i.type === "note" || i.type === "text") return { ...i, text, ...(height && height > i.h ? { h: Math.ceil(height) } : {}) };
      return i;
    }) as Item[];
  const draftText = useCallback((id: string, text: string, height?: number) => {
    const next = applyText(itemsRef.current, id, text, height);
    setItemsRaw(next);
    onChange(next);
  }, [onChange]);
  const finishEdit = useCallback((id: string, text: string) => {
    const next = applyText(itemsRef.current, id, text);
    const base = editBase.current;
    const before = base?.find((i) => i.id === id);
    const was = before?.type === "shape" ? before.label ?? "" : before && "text" in before ? before.text : undefined;
    if (base && was !== text) {
      past.current.push(base);
      if (past.current.length > 120) past.current.shift();
      future.current = [];
    }
    editBase.current = null;
    setItemsRaw(next);
    onChange(next);
    setEditing(null);
  }, [onChange]);

  const toWorld = useCallback((cx: number, cy: number): Pt => {
    const r = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - r.left - v.x) / v.s, y: (cy - r.top - v.y) / v.s };
  }, []);

  const fit = useCallback((list = itemsRef.current) => {
    const r = box.current?.getBoundingClientRect();
    const b = bbox(list, new Map(list.map((i) => [i.id, i])));
    if (!r) return;
    if (!b) return setView({ x: r.width / 2, y: r.height / 2, s: 1 });
    const s = clampS(Math.min((r.width - 160) / b.w, (r.height - 200) / b.h, 1.4));
    setView({ x: r.width / 2 - (b.x + b.w / 2) * s, y: r.height / 2 - (b.y + b.h / 2) * s, s });
  }, []);
  useLayoutEffect(() => {
    fit(initial);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const r = box.current!.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    setView((v) => {
      const s = clampS(v.s * factor);
      const k = s / v.s;
      return { s, x: px - r.left - (px - r.left - v.x) * k, y: py - r.top - (py - r.top - v.y) * k };
    });
  }, []);

  // Wheel: pinch/ctrl = zoom at cursor, otherwise pan (trackpad two-finger scroll)
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]")) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch sends small deltas; a mouse notch sends ~100. Clamp so one notch is ~1.2x, not a jump to max.
        const dy = Math.max(-20, Math.min(20, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
        zoomAt(Math.exp(-dy * 0.0105), e.clientX, e.clientY);
      }
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  /* ----- Adding things ----- */
  const add = useCallback((it: Item, back = false) => {
    commit(back ? [it, ...itemsRef.current] : [...itemsRef.current, it]);
    setSel(new Set([it.id]));
  }, [commit]);

  const addImages = useCallback(async (files: File[], at?: Pt) => {
    const r = box.current!.getBoundingClientRect();
    const base = at ?? toWorld(r.left + r.width / 2, r.top + r.height / 2);
    for (const [n, file] of files.entries()) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const { blob, w, h } = await compress(file);
        const dw = Math.min(360, w);
        const dh = (dw / w) * h;
        const id = uid();
        const local = URL.createObjectURL(blob);
        add({ id, type: "image", x: base.x - dw / 2 + n * 24, y: base.y - dh / 2 + n * 24, w: dw, h: dh, rot: 0, src: local, uploading: true });
        const fd = new FormData();
        fd.append("file", new File([blob], "image.webp", { type: blob.type }));
        fd.append("width", String(w));
        fd.append("height", String(h));
        const res = await fetch("/api/assets", { method: "POST", body: fd });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error ?? "Upload failed");
        const next = itemsRef.current.map((i) => (i.id === id ? { ...i, src: out.url, uploading: false } : i)) as Item[];
        setItemsRaw(next);
        onChange(next);
        past.current = past.current.map((snap) => snap.map((i) => (i.id === id ? ({ ...i, src: out.url, uploading: false } as Item) : i)));
      } catch (e) {
        toast.error("Image upload failed", { description: e instanceof Error ? e.message : undefined });
      }
    }
  }, [add, onChange, toWorld]);

  // Paste images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (editing || (e.target as HTMLElement).closest("input,textarea,[contenteditable]")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length) {
        e.preventDefault();
        addImages(files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain")?.trim();
      if (text) {
        const r = box.current!.getBoundingClientRect();
        const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
        add({ id: uid(), type: "note", x: c.x - 110, y: c.y - 80, w: 220, h: 160, rot: 0, text: text.slice(0, 500), color: noteColor });
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addImages, add, editing, toWorld, noteColor]);

  /* ----- Keyboard ----- */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input,textarea,select,[contenteditable]");
      if (typing) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.code === "Space") { setSpace(true); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); setSel(new Set(itemsRef.current.map((i) => i.id))); return; }
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicate(); return; }
      if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomAt(1.2); return; }
      if (mod && e.key === "-") { e.preventDefault(); zoomAt(1 / 1.2); return; }
      if (mod && e.key === "0") { e.preventDefault(); setView((v) => ({ ...v, s: 1 })); return; }
      if (e.shiftKey && e.key === "!") { fit(); return; }
      if (mod) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selRef.current.size) { e.preventDefault(); removeSel(); return; }
      if (e.key === "Escape") { setSel(new Set()); setTool("select"); setStickerOpen(false); setShapeMenu(false); return; }
      if (e.key === "Enter" && selRef.current.size === 1) {
        const it = itemsRef.current.find((i) => selRef.current.has(i.id));
        if (it && (it.type === "note" || it.type === "text" || it.type === "shape")) { e.preventDefault(); startEdit(it.id); return; }
      }
      const shapeKeys: Record<string, ShapeKind> = { r: "rect", o: "ellipse", d: "diamond" };
      if (shapeKeys[e.key.toLowerCase()]) { setShapeKind(shapeKeys[e.key.toLowerCase()]); setTool("shape"); return; }
      if (e.key === "]") return order(1);
      if (e.key === "[") return order(-1);
      const map: Record<string, Tool> = { v: "select", h: "hand", n: "note", t: "text", a: "arrow", p: "pen" };
      if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
      if (e.key.toLowerCase() === "s") setStickerOpen((o) => !o);
      if (e.key.toLowerCase() === "i") fileInput.current?.click();
      if (e.key.startsWith("Arrow") && selRef.current.size) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
        const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        commit(itemsRef.current.map((i) => (selRef.current.has(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)) as Item[]);
      }
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }); // re-bind each render so handlers see fresh state

  const selRef = useRef(sel);
  selRef.current = sel;

  const removeSel = () => {
    const ids = selRef.current;
    commit(itemsRef.current.filter((i) => !ids.has(i.id) && !(i.type === "arrow" && ((!isPt(i.from) && ids.has(i.from.id)) || (!isPt(i.to) && ids.has(i.to.id))))));
    setSel(new Set());
  };
  const duplicate = () => {
    const ids = selRef.current;
    if (!ids.size) return;
    const map = new Map<string, string>();
    const copies: Item[] = [];
    for (const i of itemsRef.current) if (ids.has(i.id) && i.type !== "arrow") { const n = uid(); map.set(i.id, n); copies.push({ ...i, id: n, x: i.x + 24, y: i.y + 24 } as Item); }
    for (const i of itemsRef.current) if (ids.has(i.id) && i.type === "arrow") copies.push({ ...i, id: uid(), from: !isPt(i.from) && map.has(i.from.id) ? { id: map.get(i.from.id)! } : isPt(i.from) ? { x: i.from.x + 24, y: i.from.y + 24 } : i.from, to: !isPt(i.to) && map.has(i.to.id) ? { id: map.get(i.to.id)! } : isPt(i.to) ? { x: i.to.x + 24, y: i.to.y + 24 } : i.to });
    commit([...itemsRef.current, ...copies]);
    setSel(new Set(copies.map((c) => c.id)));
  };
  const order = (dir: 1 | -1) => {
    const ids = selRef.current;
    const picked = itemsRef.current.filter((i) => ids.has(i.id));
    const rest = itemsRef.current.filter((i) => !ids.has(i.id));
    commit(dir === 1 ? [...rest, ...picked] : [...picked, ...rest]);
  };
  const patchSel = (patch: Record<string, unknown>) => commit(itemsRef.current.map((i) => (selRef.current.has(i.id) ? ({ ...i, ...patch } as Item) : i)));

  /* ----- Pointer ----- */
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    if (editing && (e.target as HTMLElement).closest("textarea")) return;
    setStickerOpen(false);
    setShapeMenu(false);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), v: viewRef.current, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      if (drag.current?.kind === "move" || drag.current?.kind === "draw") live(itemsRef.current);
      drag.current = null;
      return;
    }
    if (editing) {
      (document.activeElement as HTMLElement | null)?.blur(); // commits the text via onBlur
      setEditing(null);
    }
    const w = toWorld(e.clientX, e.clientY);
    const target = e.target as HTMLElement | SVGElement;
    const handle = target.closest("[data-handle]")?.getAttribute("data-handle");
    const hitId = target.closest("[data-item]")?.getAttribute("data-item") ?? null;
    const hit = hitId ? byId.get(hitId) : undefined;

    // Double tap / double click (works for mouse, pen and touch). Detected here rather than with
    // dblclick, because pointer capture retargets dblclick to the canvas and touch rarely fires it.
    if (tool === "select" && !space && e.button === 0 && !handle) {
      const now = performance.now();
      const key = hit?.id ?? "canvas";
      const lt = lastTap.current;
      const dbl = !!lt && lt.key === key && now - lt.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 16;
      lastTap.current = dbl ? null : { key, t: now, x: e.clientX, y: e.clientY };
      if (dbl) {
        e.preventDefault();
        drag.current = null;
        onDoubleTap(hit, w);
        focusOnUp.current = true;
        return;
      }
    }

    if (e.button === 1 || tool === "hand" || space || (e.pointerType === "touch" && tool === "select" && !hit)) {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, v: viewRef.current };
      return;
    }
    if (handle && hit) {
      past.current.push(itemsRef.current); future.current = [];
      if (handle === "rotate") drag.current = { kind: "rotate", id: hit.id, c: center(hit) };
      else drag.current = { kind: "resize", id: hit.id, orig: hit, start: w, aspect: hit.type === "image" || hit.type === "sticker", corner: (handle.split("-")[1] as Corner) || "se" };
      return;
    }
    if (tool === "note" || tool === "text") {
      const it: Item =
        tool === "note" ? { id: uid(), type: "note", x: w.x - 110, y: w.y - 80, w: 220, h: 160, rot: 0, text: "", color: noteColor }
        : { id: uid(), type: "text", x: w.x, y: w.y - 20, w: 320, h: 48, rot: 0, text: "", size: 28 };
      add(it);
      startEdit(it.id);
      setTool("select");
      return;
    }
    if (tool === "shape") {
      // Nothing appears until you drag: the shape follows the pointer from here.
      drag.current = { kind: "create", id: uid(), start: w, shape: shapeKind, made: false };
      return;
    }
    if (tool === "arrow") {
      const id = uid();
      const from: End = hit && hit.type !== "arrow" && hit.type !== "draw" ? { id: hit.id } : w;
      past.current.push(itemsRef.current); future.current = [];
      live([...itemsRef.current, { id, type: "arrow", from, to: { ...w }, color: "ink", x: 0, y: 0, w: 0, h: 0, rot: 0 }]);
      drag.current = { kind: "arrow", id };
      return;
    }
    if (tool === "pen") {
      const id = uid();
      past.current.push(itemsRef.current); future.current = [];
      live([...itemsRef.current, { id, type: "draw", x: w.x, y: w.y, w: 1, h: 1, rot: 0, points: [0, 0], color: "blue", width: 4 }]);
      drag.current = { kind: "draw", id, pts: [w.x, w.y] };
      return;
    }
    // select tool
    if (hit) {
      let next = sel;
      if (e.shiftKey) { next = new Set(sel); if (next.has(hit.id)) next.delete(hit.id); else next.add(hit.id); }
      else if (!sel.has(hit.id)) next = new Set([hit.id]);
      setSel(next);
      const orig = new Map<string, Item>();
      for (const i of itemsRef.current) if (next.has(i.id)) orig.set(i.id, i);
      // A section carries everything that sits fully inside it.
      for (const sec of [...orig.values()]) {
        if (!isSection(sec) || sec.rot) continue;
        for (const i of itemsRef.current) if (!orig.has(i.id) && i.id !== sec.id && contained(i, sec, byId)) orig.set(i.id, i);
      }
      drag.current = { kind: "move", start: w, orig, moved: false };
      return;
    }
    drag.current = { kind: "marquee", start: w, cur: w, add: e.shiftKey, base: e.shiftKey ? new Set(sel) : new Set() };
    if (!e.shiftKey) setSel(new Set());
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const p = pinch.current;
      const r = box.current!.getBoundingClientRect();
      const s = clampS(p.v.s * (d / p.d));
      const k = s / p.v.s;
      setView({ s, x: mid.x - r.left - (p.mid.x - r.left - p.v.x) * k, y: mid.y - r.top - (p.mid.y - r.top - p.v.y) * k });
      return;
    }
    const g = drag.current;
    if (!g) return;
    const w = toWorld(e.clientX, e.clientY);
    if (g.kind === "pan") return setView({ ...g.v, x: g.v.x + e.clientX - g.sx, y: g.v.y + e.clientY - g.sy });
    if (g.kind === "move") {
      const dx = w.x - g.start.x;
      const dy = w.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) * viewRef.current.s < 3) return;
      if (!g.moved) { g.moved = true; past.current.push(itemsRef.current); future.current = []; }
      live(itemsRef.current.map((i) => {
        const o = g.orig.get(i.id);
        if (!o) return i;
        if (o.type === "arrow") return { ...o, from: isPt(o.from) ? { x: o.from.x + dx, y: o.from.y + dy } : o.from, to: isPt(o.to) ? { x: o.to.x + dx, y: o.to.y + dy } : o.to };
        return { ...o, x: o.x + dx, y: o.y + dy };
      }) as Item[]);
      return;
    }
    if (g.kind === "resize") {
      const o = g.orig;
      const left = g.corner === "nw" || g.corner === "sw";
      const top = g.corner === "nw" || g.corner === "ne";
      let nw = Math.max(40, o.w + (left ? g.start.x - w.x : w.x - g.start.x));
      let nh = Math.max(30, o.h + (top ? g.start.y - w.y : w.y - g.start.y));
      if (g.aspect !== e.shiftKey) { const k = Math.max(nw / o.w, nh / o.h); nw = o.w * k; nh = o.h * k; }
      const nx = left ? o.x + o.w - nw : o.x;
      const ny = top ? o.y + o.h - nh : o.y;
      live(itemsRef.current.map((i) => (i.id === g.id ? ({ ...i, x: nx, y: ny, w: nw, h: nh, ...(i.type === "text" ? { size: Math.max(12, (o as Extract<Item, { type: "text" }>).size * (nh / o.h)) } : {}) } as Item) : i)));
      return;
    }
    if (g.kind === "create") {
      let dx = w.x - g.start.x;
      let dy = w.y - g.start.y;
      if (!g.made && Math.hypot(dx, dy) * viewRef.current.s < 4) return;
      if (e.shiftKey) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = (dx < 0 ? -1 : 1) * m; dy = (dy < 0 ? -1 : 1) * m; }
      const r = { x: Math.min(g.start.x, g.start.x + dx), y: Math.min(g.start.y, g.start.y + dy), w: Math.max(1, Math.abs(dx)), h: Math.max(1, Math.abs(dy)) };
      if (!g.made) {
        g.made = true;
        past.current.push(itemsRef.current); future.current = [];
        const it: Item = { id: g.id, type: "shape", shape: g.shape, ...r, rot: 0, color: g.shape === "rect" ? "blue" : g.shape === "ellipse" ? "violet" : "amber", label: g.shape === "rect" ? "Section" : "" };
        live(g.shape === "rect" ? [it, ...itemsRef.current] : [...itemsRef.current, it]); // sections sit behind everything
        setSel(new Set([g.id]));
        return;
      }
      live(itemsRef.current.map((i) => (i.id === g.id ? ({ ...i, ...r } as Item) : i)));
      return;
    }
    if (g.kind === "rotate") {
      let deg = (Math.atan2(w.y - g.c.y, w.x - g.c.x) * 180) / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      else if (Math.abs(((deg % 90) + 90) % 90) < 4 || Math.abs(((deg % 90) + 90) % 90) > 86) deg = Math.round(deg / 90) * 90;
      live(itemsRef.current.map((i) => (i.id === g.id ? { ...i, rot: deg } : i)));
      return;
    }
    if (g.kind === "marquee") {
      g.cur = w;
      const r = { x: Math.min(g.start.x, w.x), y: Math.min(g.start.y, w.y), w: Math.abs(w.x - g.start.x), h: Math.abs(w.y - g.start.y) };
      setMarquee(r);
      const next = new Set(g.base);
      for (const i of itemsRef.current) {
        const b = i.type === "arrow" ? bbox([i], byId) : i;
        if (b && b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y) next.add(i.id);
      }
      setSel(next);
      return;
    }
    if (g.kind === "arrow") {
      const el = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.getAttribute("data-item") && n.getAttribute("data-item") !== g.id);
      const tid = el?.getAttribute("data-item");
      const t = tid ? byId.get(tid) : undefined;
      live(itemsRef.current.map((i) => (i.id === g.id && i.type === "arrow" ? { ...i, to: t && t.type !== "arrow" && t.type !== "draw" && (isPt(i.from) || i.from.id !== t.id) ? { id: t.id } : w } : i)));
      return;
    }
    if (g.kind === "draw") {
      const lx = g.pts[g.pts.length - 2];
      const ly = g.pts[g.pts.length - 1];
      if (Math.hypot(w.x - lx, w.y - ly) * viewRef.current.s < 2) return;
      g.pts.push(w.x, w.y);
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (let k = 0; k < g.pts.length; k += 2) { x1 = Math.min(x1, g.pts[k]); y1 = Math.min(y1, g.pts[k + 1]); x2 = Math.max(x2, g.pts[k]); y2 = Math.max(y2, g.pts[k + 1]); }
      const rel = g.pts.map((v, k) => (k % 2 ? v - y1 : v - x1));
      live(itemsRef.current.map((i) => (i.id === g.id ? ({ ...i, x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1), points: rel } as Item) : i)));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (focusOnUp.current) {
      // iOS opens the keyboard only for focus() inside the tap itself, not a frame later.
      focusOnUp.current = false;
      const el = box.current?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Edit text"]');
      if (el && document.activeElement !== el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); }
    }
    if (pointers.current.size < 2) pinch.current = null;
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    if (g.kind === "marquee") { setMarquee(null); return; }
    if (g.kind === "pan") { if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 8) lastTap.current = null; return; }
    if (g.kind === "move" && !g.moved) return;
    if (g.kind === "move") lastTap.current = null; // a drag is not the first tap of a double tap
    if (g.kind === "create") {
      if (!g.made) { toast.message(`Drag on the board to draw a ${SHAPES.find((x) => x.kind === g.shape)!.label.toLowerCase()}`, { id: "shape-hint" }); return; }
      const it = itemsRef.current.find((i) => i.id === g.id);
      if (!it || it.w < 8 || it.h < 8) { past.current.pop(); live(itemsRef.current.filter((i) => i.id !== g.id)); setSel(new Set()); return; }
      setTool("select");
    }
    if (g.kind === "arrow") {
      const a = itemsRef.current.find((i) => i.id === g.id) as Extract<Item, { type: "arrow" }> | undefined;
      const geo = a && arrowGeom(a, byId);
      if (!a || !geo || Math.hypot(geo.p2.x - geo.p1.x, geo.p2.y - geo.p1.y) < 12) { past.current.pop(); live(itemsRef.current.filter((i) => i.id !== g.id)); return; }
      setSel(new Set([g.id]));
      setTool("select");
    }
    if (g.kind === "draw" && g.pts.length < 6) { past.current.pop(); live(itemsRef.current.filter((i) => i.id !== g.id)); return; }
    onChange(itemsRef.current);
  };

  const newNote = (at: Pt) => {
    const n: Item = { id: uid(), type: "note", x: at.x - 110, y: at.y - 80, w: 220, h: 160, rot: 0, text: "", color: noteColor };
    add(n);
    startEdit(n.id);
  };
  const onDoubleTap = (it: Item | undefined, at: Pt) => {
    if (!it) return newNote(at);
    if (it.type === "note" || it.type === "text") return startEdit(it.id);
    if (it.type === "shape") {
      // In a section, the header renames it; anywhere else drops a note inside it.
      if (isSection(it) && !it.rot && at.y - it.y > SECTION_HEADER) return newNote(at);
      return startEdit(it.id);
    }
    setSel(new Set([it.id]));
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (files.length) addImages(files, toWorld(e.clientX, e.clientY));
  };

  /* ----- Render ----- */
  const selItems = items.filter((i) => sel.has(i.id));
  const single = selItems.length === 1 ? selItems[0] : null;
  const hs = 10 / view.s; // handle size in world units
  const cursor = space || tool === "hand" ? (drag.current?.kind === "pan" ? "grabbing" : "grab") : tool === "select" ? "default" : "crosshair";
  const gridSize = 24 * view.s;


  return (
    <div className="relative w-full h-[calc(100dvh-64px)] overflow-hidden select-none bg-bg" style={{ cursor }}>
      <div
        ref={box}
        className="absolute inset-0 touch-none"
        style={{ backgroundImage: `radial-gradient(circle, var(--line-strong) ${Math.max(0.6, 1.1 * Math.min(1, view.s))}px, transparent 0)`, backgroundSize: `${gridSize}px ${gridSize}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        role="application"
        aria-label="Vision board canvas"
      >
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, willChange: "transform" }}>
          {/* Arrows and drawings live in one SVG layer under/over items by order */}
          {items.map((it) => {
            if (it.type === "arrow") {
              const g = arrowGeom(it, byId);
              const color = INK[it.color] ?? INK.ink;
              const ang = Math.atan2(g.p2.y - g.c.y, g.p2.x - g.c.x);
              const ah = 13;
              const head = `M${g.p2.x - ah * Math.cos(ang - 0.42)},${g.p2.y - ah * Math.sin(ang - 0.42)} L${g.p2.x},${g.p2.y} L${g.p2.x - ah * Math.cos(ang + 0.42)},${g.p2.y - ah * Math.sin(ang + 0.42)}`;
              return (
                <svg key={it.id} className="absolute left-0 top-0 overflow-visible pointer-events-none" width={1} height={1}>
                  <path d={g.d} fill="none" stroke="transparent" strokeWidth={18 / view.s} data-item={it.id} style={{ pointerEvents: "stroke", cursor: tool === "select" ? "pointer" : undefined }} />
                  <path d={g.d} fill="none" stroke={sel.has(it.id) ? "var(--accent)" : color} strokeWidth={2.4} strokeLinecap="round" />
                  <path d={head} fill="none" stroke={sel.has(it.id) ? "var(--accent)" : color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              );
            }
            if (it.type === "draw") {
              let d = "";
              for (let k = 0; k < it.points.length; k += 2) d += `${k ? "L" : "M"}${it.points[k].toFixed(1)},${it.points[k + 1].toFixed(1)}`;
              return (
                <svg key={it.id} className="absolute overflow-visible" style={{ left: it.x, top: it.y, pointerEvents: "none" }} width={it.w} height={it.h}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16 / view.s} data-item={it.id} style={{ pointerEvents: "stroke" }} strokeLinecap="round" strokeLinejoin="round" />
                  <path d={d} fill="none" stroke={INK[it.color] ?? it.color} strokeWidth={it.width} strokeLinecap="round" strokeLinejoin="round" />
                  {sel.has(it.id) && <rect x={-6} y={-6} width={it.w + 12} height={it.h + 12} fill="none" stroke="var(--accent)" strokeWidth={1.5 / view.s} strokeDasharray={`${4 / view.s}`} rx={4} />}
                </svg>
              );
            }
            const selected = sel.has(it.id);
            return (
              <div key={it.id} data-item={it.id} className="absolute" style={{ left: it.x, top: it.y, width: it.w, height: it.h, transform: it.rot ? `rotate(${it.rot}deg)` : undefined, cursor: tool === "select" ? (space ? undefined : "move") : undefined }}>
                <ItemBody it={it} editing={editing === it.id} onDraft={(t, h) => draftText(it.id, t, h)} onDone={(t) => finishEdit(it.id, t)} count={isSection(it) && selected ? items.filter((x) => x.id !== it.id && contained(x, it, byId)).length : undefined} />
                {selected && (
                  <div className="absolute pointer-events-none" style={{ inset: -4 / view.s, border: `${1.5 / view.s}px solid var(--accent)`, borderRadius: 6 / view.s }}>
                    {single?.id === it.id && (
                      <>
                        {CORNERS.map((c) => (
                          <span key={c} data-handle={`resize-${c}`} className={clsx("absolute pointer-events-auto bg-white border-accent", c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize")} style={{ width: hs, height: hs, borderWidth: 1.5 / view.s, borderRadius: 2 / view.s, [c[0] === "n" ? "top" : "bottom"]: -hs / 2, [c[1] === "w" ? "left" : "right"]: -hs / 2 }} />
                        ))}
                        {!isSection(it) && <span data-handle="rotate" className="absolute pointer-events-auto bg-white border-accent rounded-full cursor-grab" style={{ width: hs, height: hs, left: `calc(50% - ${hs / 2}px)`, top: -hs * 3, borderWidth: 1.5 / view.s }} />}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {marquee && <div className="absolute border border-accent bg-accent/10 pointer-events-none" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: 1 / view.s }} />}
        </div>
        {items.length === 0 && (
          <div className="absolute inset-0 grid place-items-center pointer-events-none">
            <div className="text-center max-w-sm">
              <p className="font-semibold">An empty board</p>
              <p className="text-sm muted mt-1">Double-tap anywhere for a note, double-tap a note to write in it. Drop or paste images, press S for stickers.</p>
            </div>
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div data-ui className="absolute bottom-3 lg:bottom-5 left-1/2 -translate-x-1/2 card flex items-center gap-0.5 sm:gap-1 p-1.5 shadow-lg z-20 max-w-[calc(100%-24px)] overflow-x-auto no-scrollbar">
        {([
          ["select", MousePointer2, "Select (V)"],
          ["hand", Hand, "Pan (H or hold Space)"],
          ["note", StickyNote, "Sticky note (N)"],
          ["text", Type, "Text (T)"],
          ["shape", Square, "Shapes: section (R), circle (O), diamond (D)"],
          ["arrow", MoveUpRight, "Arrow (A)"],
          ["pen", PenLine, "Draw (P)"],
        ] as const).map(([t, I, label]) => {
          if (t === "shape") {
            const cur = SHAPES.find((x) => x.kind === shapeKind)!;
            return (
              <button key={t} className={clsx("btn btn-icon btn-sm !size-[34px] sm:!size-9 lg:!size-10 shrink-0 relative", tool === t ? "btn-primary" : "btn-ghost")} aria-pressed={tool === t} aria-haspopup="menu" aria-expanded={shapeMenu} aria-label={label} title={label}
                onClick={() => { setTool("shape"); setShapeMenu((o) => !o); setStickerOpen(false); }}>
                <cur.Icon size={18} /><ChevronUp size={9} className="absolute right-0.5 top-0.5 opacity-70" />
              </button>
            );
          }
          return <button key={t} className={clsx("btn btn-icon btn-sm !size-[34px] sm:!size-9 lg:!size-10 shrink-0", tool === t ? "btn-primary" : "btn-ghost")} aria-pressed={tool === t} aria-label={label} title={label} onClick={() => { setTool(t); setShapeMenu(false); }}><I size={18} /></button>;
        })}
        <span className="w-px h-6 bg-line mx-1 shrink-0" />
        <button className="btn btn-ghost btn-icon btn-sm !size-[34px] sm:!size-9 lg:!size-10 shrink-0" aria-label="Upload image (I)" title="Upload image (I)" onClick={() => fileInput.current?.click()}><ImagePlus size={18} /></button>
        <button className={clsx("btn btn-icon btn-sm !size-[34px] sm:!size-9 lg:!size-10 shrink-0", stickerOpen ? "btn-primary" : "btn-ghost")} aria-label="Stickers (S)" title="Stickers (S)" aria-expanded={stickerOpen} onClick={() => { setStickerOpen((o) => !o); setShapeMenu(false); }}><Smile size={18} /></button>
        {tool === "note" && (
          <span className="flex gap-1 ml-1 shrink-0">
            {Object.entries(NOTE_COLORS).map(([k, c]) => <button key={k} aria-label={`${k} note`} aria-pressed={noteColor === k} onClick={() => setNoteColor(k)} className={clsx("size-6 rounded-md cursor-pointer border border-black/10", noteColor === k && "ring-2 ring-accent ring-offset-1 ring-offset-surface")} style={{ background: c.bg }} />)}
          </span>
        )}
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" onChange={(e) => { addImages(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </div>

      {shapeMenu && (
        <div data-ui role="menu" aria-label="Shapes" className="absolute bottom-[124px] lg:bottom-20 left-1/2 -translate-x-1/2 card p-1.5 shadow-lg z-30 w-60">
          {SHAPES.map(({ kind, label, Icon, hint }) => (
            <button key={kind} role="menuitemradio" aria-checked={shapeKind === kind} className={clsx("w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left cursor-pointer row-hover", shapeKind === kind && "bg-surface-2")}
              onClick={() => { setShapeKind(kind); setTool("shape"); setShapeMenu(false); }}>
              <span className={clsx("size-8 grid place-items-center rounded-lg", shapeKind === kind ? "bg-accent text-on-accent" : "bg-surface-2")}><Icon size={16} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="block text-xs muted truncate">{hint}</span></span>
              <kbd className="chip h-5 text-[11px]">{kind === "rect" ? "R" : kind === "ellipse" ? "O" : "D"}</kbd>
            </button>
          ))}
          <p className="text-xs muted px-2.5 pt-1.5 pb-1 border-t border-line mt-1">Drag on the board to draw it.</p>
        </div>
      )}

      {stickerOpen && (
        <div data-ui className="absolute bottom-[124px] lg:bottom-20 left-1/2 -translate-x-1/2 card p-3 shadow-lg z-30 w-[min(460px,calc(100%-24px))]">
          <div className="grid grid-cols-8 gap-2">
            {Object.entries(STICKERS).filter(([, s]) => s.kind === "icon").map(([k, s]) => (
              <button key={k} aria-label={`${s.label} sticker`} title={s.label} className="aspect-square p-0.5 rounded-xl hover:bg-surface-2 cursor-pointer transition-transform hover:scale-110" onClick={() => {
                const r = box.current!.getBoundingClientRect();
                const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
                add({ id: uid(), type: "sticker", sticker: k, x: c.x - 44 + Math.random() * 40, y: c.y - 44 + Math.random() * 40, w: 88, h: 88, rot: Math.round(Math.random() * 20 - 10) });
              }}><Sticker id={k} w={44} h={44} /></button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {Object.entries(STICKERS).filter(([, s]) => s.kind === "word").map(([k, s]) => (
              <button key={k} aria-label={`${s.label} sticker`} className="h-9 cursor-pointer transition-transform hover:scale-105" style={{ width: Math.max(70, (s.kind === "word" ? s.text.length : 4) * 11 + 26) }} onClick={() => {
                const r = box.current!.getBoundingClientRect();
                const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
                const wdt = Math.max(120, (s.kind === "word" ? s.text.length : 4) * 20 + 40);
                add({ id: uid(), type: "sticker", sticker: k, x: c.x - wdt / 2, y: c.y - 28, w: wdt, h: 56, rot: Math.round(Math.random() * 10 - 5) });
              }}><Sticker id={k} w={100} h={34} /></button>
            ))}
          </div>
        </div>
      )}

      {/* Selection toolbar */}
      {selItems.length > 0 && !editing && (
        <div data-ui className="absolute top-16 lg:top-4 left-1/2 -translate-x-1/2 card flex items-center gap-0.5 sm:gap-1 p-1.5 shadow-lg z-20 max-w-[calc(100%-24px)] overflow-x-auto no-scrollbar">
          {single?.type === "note" && Object.entries(NOTE_COLORS).map(([k, c]) => <button key={k} aria-label={`Make ${k}`} onClick={() => patchSel({ color: k })} className={clsx("size-6 rounded-md cursor-pointer border border-black/10", single.color === k && "ring-2 ring-accent ring-offset-1 ring-offset-surface")} style={{ background: c.bg }} />)}
          {single?.type === "shape" && (
            <>
              {Object.entries(SHAPE_COLORS).map(([k, c]) => <button key={k} aria-label={`Make ${k}`} onClick={() => patchSel({ color: k })} className={clsx("size-6 rounded-full cursor-pointer", single.color === k && "ring-2 ring-accent ring-offset-1 ring-offset-surface")} style={{ background: c }} />)}
              <span className="w-px h-6 bg-line mx-1" />
              {SHAPES.map(({ kind, label, Icon }) => <button key={kind} className={clsx("btn btn-ghost btn-sm btn-icon", single.shape === kind && "!bg-surface-3")} aria-pressed={single.shape === kind} aria-label={`Make it a ${label.toLowerCase()}`} title={label} onClick={() => patchSel({ shape: kind })}><Icon size={15} /></button>)}
            </>
          )}
          {(single?.type === "arrow" || single?.type === "draw" || single?.type === "text") && Object.entries(INK).map(([k, c]) => <button key={k} aria-label={`Colour ${k}`} onClick={() => patchSel({ color: k })} className={clsx("size-6 rounded-full cursor-pointer border border-line", (single as { color?: string }).color === k && "ring-2 ring-accent ring-offset-1 ring-offset-surface")} style={{ background: c }} />)}
          {single?.type === "draw" && [2, 4, 8].map((wd) => <button key={wd} className={clsx("btn btn-ghost btn-sm btn-icon", single.width === wd && "!bg-surface-3")} aria-label={`Stroke ${wd}`} onClick={() => patchSel({ width: wd })}><span className="rounded-full bg-ink" style={{ width: 14, height: wd / 1.5 + 1 }} /></button>)}
          {single && <span className="w-px h-6 bg-line mx-1" />}
          <span className="text-xs muted px-1 num">{selItems.length > 1 ? `${selItems.length} selected` : ""}</span>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label="Bring to front (])" title="Bring to front (])" onClick={() => order(1)}><BringToFront size={15} /></button>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label="Send to back ([)" title="Send to back ([)" onClick={() => order(-1)}><SendToBack size={15} /></button>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label="Duplicate (Ctrl+D)" title="Duplicate (Ctrl+D)" onClick={duplicate}><Copy size={15} /></button>
          <button className="btn btn-ghost btn-sm btn-icon btn-danger" aria-label="Delete (Del)" title="Delete (Del)" onClick={removeSel}><Trash2 size={15} /></button>
        </div>
      )}

      {/* Zoom + history */}
      <div data-ui className="absolute bottom-[68px] right-3 lg:bottom-5 lg:right-4 card flex items-center gap-0.5 p-1 shadow-lg z-20">
        <button className="btn btn-ghost btn-sm btn-icon" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.current.length}><Undo2 size={15} /></button>
        <button className="btn btn-ghost btn-sm btn-icon" aria-label="Redo (Ctrl+Shift+Z)" title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!future.current.length}><Redo2 size={15} /></button>
        <span className="w-px h-5 bg-line mx-1" />
        <button className="btn btn-ghost btn-sm btn-icon" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2)}><Minus size={15} /></button>
        <button className="btn btn-ghost btn-sm num w-14" aria-label="Reset zoom to 100%" onClick={() => setView((v) => ({ ...v, s: 1 }))}>{Math.round(view.s * 100)}%</button>
        <button className="btn btn-ghost btn-sm btn-icon" aria-label="Zoom in" onClick={() => zoomAt(1.2)}><Plus size={15} /></button>
        <button className="btn btn-ghost btn-sm btn-icon" aria-label="Fit everything (Shift+1)" title="Fit everything (Shift+1)" onClick={() => fit()}><Maximize size={15} /></button>
      </div>

      <div data-ui className="absolute top-4 right-4 z-20 flex items-center gap-1.5 text-xs muted card px-3 h-8 !rounded-full" aria-live="polite">
        {saving === "saving" ? <><Loader2 size={12} className="animate-spin" />Saving</> : saving === "error" ? <span className="text-danger">Not saved · retrying</span> : <><Check size={12} className="text-success" />Saved</>}
      </div>
    </div>
  );
}

/** The whole board laid out at 1:1 for exporting as an image: every item, no UI, no selection. */
export const SNAPSHOT_PAD = 80;
export function boardBounds(items: Item[]) {
  return bbox(items, new Map(items.map((i) => [i.id, i])));
}
export function BoardSnapshot({ items, grid = true }: { items: Item[]; grid?: boolean }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const b = bbox(items, byId) ?? { x: 0, y: 0, w: 600, h: 400 };
  const ox = SNAPSHOT_PAD - b.x;
  const oy = SNAPSHOT_PAD - b.y;
  return (
    <div style={{ position: "relative", width: b.w + SNAPSHOT_PAD * 2, height: b.h + SNAPSHOT_PAD * 2, background: "var(--bg)", backgroundImage: grid ? "radial-gradient(circle, var(--line-strong) 1.1px, transparent 0)" : undefined, backgroundSize: "24px 24px", backgroundPosition: `${ox % 24}px ${oy % 24}px`, overflow: "hidden", fontFamily: "var(--font-sans)", color: "var(--text)" }}>
      <div style={{ position: "absolute", left: 0, top: 0, transform: `translate(${ox}px, ${oy}px)` }}>
        {items.map((it) => {
          if (it.type === "arrow") {
            const g = arrowGeom(it, byId);
            const color = INK[it.color] ?? INK.ink;
            const ang = Math.atan2(g.p2.y - g.c.y, g.p2.x - g.c.x);
            const ah = 13;
            const head = `M${g.p2.x - ah * Math.cos(ang - 0.42)},${g.p2.y - ah * Math.sin(ang - 0.42)} L${g.p2.x},${g.p2.y} L${g.p2.x - ah * Math.cos(ang + 0.42)},${g.p2.y - ah * Math.sin(ang + 0.42)}`;
            return (
              <svg key={it.id} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
                <path d={g.d} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
                <path d={head} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
          }
          if (it.type === "draw") {
            let d = "";
            for (let k = 0; k < it.points.length; k += 2) d += `${k ? "L" : "M"}${it.points[k].toFixed(1)},${it.points[k + 1].toFixed(1)}`;
            return (
              <svg key={it.id} style={{ position: "absolute", left: it.x, top: it.y, overflow: "visible" }} width={it.w} height={it.h}>
                <path d={d} fill="none" stroke={INK[it.color] ?? it.color} strokeWidth={it.width} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
          }
          return (
            <div key={it.id} style={{ position: "absolute", left: it.x, top: it.y, width: it.w, height: it.h, transform: it.rot ? `rotate(${it.rot}deg)` : undefined }}>
              <ItemBody it={it} editing={false} onDraft={() => {}} onDone={() => {}} still />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ItemBody({ it, editing, onDraft, onDone, count, still }: { it: Item; editing: boolean; onDraft: (text: string, height?: number) => void; onDone: (text: string) => void; count?: number; still?: boolean }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    // Focus after the browser has finished handling the tap, so it isn't immediately blurred.
    const f = requestAnimationFrame(() => {
      const el = ta.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length); // caret at the end: keep writing
    });
    return () => cancelAnimationFrame(f);
  }, [editing]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editor = (value: string, style: React.CSSProperties, cls = "", grow = false) => (
    <textarea
      ref={ta}
      defaultValue={value}
      onInput={(e) => {
        const el = e.currentTarget;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => onDraft(el.value, grow ? el.scrollHeight : undefined), 250);
      }}
      onBlur={(e) => { if (timer.current) clearTimeout(timer.current); onDone(e.target.value); }}
      onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) (e.target as HTMLTextAreaElement).blur(); e.stopPropagation(); }}
      onPointerDown={(e) => e.stopPropagation()}
      className={clsx("absolute inset-0 resize-none bg-transparent outline-none", cls)}
      style={style}
      aria-label="Edit text"
      placeholder="Write something…"
    />
  );
  switch (it.type) {
    case "note": {
      const c = NOTE_COLORS[it.color] ?? NOTE_COLORS.yellow;
      const fs = it.text.length > 120 ? 14 : it.text.length > 60 ? 16 : 19;
      return (
        <div className="size-full rounded-[6px] p-4 overflow-hidden relative" style={{ background: c.bg, color: c.fg, boxShadow: editing ? "0 0 0 2px var(--accent), 0 10px 22px -10px rgb(0 0 0 / .45)" : "0 1px 1px rgb(0 0 0 / .08), 0 10px 22px -10px rgb(0 0 0 / .45)" }}>
          {editing ? editor(it.text, { padding: 16, fontSize: fs, lineHeight: 1.35, color: c.fg, fontWeight: 500 }, "placeholder:opacity-40 placeholder:text-current", true) : <p className="whitespace-pre-wrap break-words font-medium leading-[1.35]" style={{ fontSize: fs }}>{it.text || (still ? null : <span className="opacity-40">Double-tap to write</span>)}</p>}
        </div>
      );
    }
    case "text":
      return editing ? editor(it.text, { fontSize: it.size, lineHeight: 1.2, fontWeight: 600, color: INK[it.color ?? "ink"] }, "overflow-hidden", true) : (
        <p className="whitespace-pre-wrap break-words font-semibold leading-[1.2] tracking-tight" style={{ fontSize: it.size, color: INK[it.color ?? "ink"] }}>{it.text || (still ? null : <span className="faint">Double-tap to type</span>)}</p>
      );
    case "image":
      return (
        <div className="size-full rounded-[10px] overflow-hidden bg-surface-2 relative" style={{ boxShadow: "0 12px 30px -14px rgb(0 0 0 / .6)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.src} alt="" draggable={false} className="size-full object-cover pointer-events-none" />
          {it.uploading && <span className="absolute right-2 top-2 chip"><Loader2 size={11} className="animate-spin" />Uploading</span>}
        </div>
      );
    case "sticker":
      return <Sticker id={it.sticker} w={it.w} h={it.h} />;
    case "shape": {
      const c = SHAPE_COLORS[it.color] ?? SHAPE_COLORS.blue;
      const fill = `color-mix(in srgb, ${c} 10%, transparent)`;
      const stroke = `color-mix(in srgb, ${c} 55%, transparent)`;
      if (it.shape === "rect") {
        return (
          <div className="size-full rounded-[18px] relative" style={{ background: fill, border: `2px solid ${stroke}` }}>
            {editing ? editor(it.label ?? "", { padding: "10px 16px", height: SECTION_HEADER, fontSize: 15, fontWeight: 600, color: c }, "overflow-hidden whitespace-nowrap") : (
              <span className="absolute left-4 top-2.5 right-4 flex items-center gap-2 text-[15px] font-semibold truncate" style={{ color: c }}>
                <span className="truncate">{it.label || (still ? null : <span className="opacity-50">Untitled section</span>)}</span>
                {count != null && <span className="chip h-5 text-[11px] shrink-0">{count} inside</span>}
              </span>
            )}
          </div>
        );
      }
      const pad = Math.max(8, it.h / 2 - 12);
      return (
        <div className="size-full relative">
          {it.shape === "ellipse" ? (
            <div className="absolute inset-0 rounded-[50%]" style={{ background: fill, border: `2px solid ${stroke}` }} />
          ) : (
            <svg className="absolute inset-0 overflow-visible" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <polygon points="50,1 99,50 50,99 1,50" fill={fill} stroke={stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
          )}
          {editing ? editor(it.label ?? "", { padding: `${pad}px 18% 8px`, textAlign: "center", fontSize: 16, fontWeight: 600, lineHeight: 1.3, color: c }, "overflow-hidden") : (
            <span className="absolute inset-0 grid place-items-center text-center px-[18%] text-base font-semibold leading-[1.3] break-words" style={{ color: c }}>{it.label}</span>
          )}
        </div>
      );
    }
    default:
      return null;
  }
}

export { isWord };
