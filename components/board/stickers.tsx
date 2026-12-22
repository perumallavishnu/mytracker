"use client";
import { Star, Rocket, Heart, Trophy, Flame, Zap, BadgeCheck, Target, Mountain, Sun, Coffee, BookOpen, Code2, Dumbbell, Plane, Gem, Leaf, Moon, Sparkles, Crown, Music, Home, Brain, Smile } from "lucide-react";
import type { ComponentType } from "react";
import type { LucideProps } from "lucide-react";

type IconSticker = { kind: "icon"; icon: ComponentType<LucideProps>; bg: string; fg: string; label: string };
type WordSticker = { kind: "word"; text: string; bg: string; fg: string; label: string };
export type StickerDef = IconSticker | WordSticker;

export const STICKERS: Record<string, StickerDef> = {
  star: { kind: "icon", icon: Star, bg: "#ffd23f", fg: "#5c3d00", label: "Star" },
  rocket: { kind: "icon", icon: Rocket, bg: "#4d84ff", fg: "#ffffff", label: "Rocket" },
  heart: { kind: "icon", icon: Heart, bg: "#ff5f8f", fg: "#ffffff", label: "Heart" },
  trophy: { kind: "icon", icon: Trophy, bg: "#ffb020", fg: "#4a2c00", label: "Trophy" },
  flame: { kind: "icon", icon: Flame, bg: "#ff7a2f", fg: "#ffffff", label: "Flame" },
  zap: { kind: "icon", icon: Zap, bg: "#b07bff", fg: "#ffffff", label: "Lightning" },
  check: { kind: "icon", icon: BadgeCheck, bg: "#38c172", fg: "#ffffff", label: "Done" },
  target: { kind: "icon", icon: Target, bg: "#ff4d5e", fg: "#ffffff", label: "Target" },
  mountain: { kind: "icon", icon: Mountain, bg: "#2cc8e8", fg: "#06323b", label: "Mountain" },
  sun: { kind: "icon", icon: Sun, bg: "#ffe066", fg: "#7a4b00", label: "Sun" },
  coffee: { kind: "icon", icon: Coffee, bg: "#a9744f", fg: "#ffffff", label: "Coffee" },
  book: { kind: "icon", icon: BookOpen, bg: "#7f86ff", fg: "#ffffff", label: "Book" },
  code: { kind: "icon", icon: Code2, bg: "#1f2a46", fg: "#9ee03a", label: "Code" },
  dumbbell: { kind: "icon", icon: Dumbbell, bg: "#9ee03a", fg: "#1d3300", label: "Dumbbell" },
  plane: { kind: "icon", icon: Plane, bg: "#5fb8ff", fg: "#ffffff", label: "Travel" },
  gem: { kind: "icon", icon: Gem, bg: "#2ee6c5", fg: "#003d33", label: "Gem" },
  leaf: { kind: "icon", icon: Leaf, bg: "#5fa30f", fg: "#ffffff", label: "Leaf" },
  moon: { kind: "icon", icon: Moon, bg: "#3b3f8f", fg: "#ffe9a8", label: "Moon" },
  sparkles: { kind: "icon", icon: Sparkles, bg: "#ff9de2", fg: "#5a0a42", label: "Sparkles" },
  crown: { kind: "icon", icon: Crown, bg: "#ffcf33", fg: "#5c3d00", label: "Crown" },
  music: { kind: "icon", icon: Music, bg: "#e0418f", fg: "#ffffff", label: "Music" },
  home: { kind: "icon", icon: Home, bg: "#ff8a3d", fg: "#ffffff", label: "Home" },
  brain: { kind: "icon", icon: Brain, bg: "#ff7eb6", fg: "#ffffff", label: "Brain" },
  smile: { kind: "icon", icon: Smile, bg: "#ffd23f", fg: "#5c3d00", label: "Smile" },
  shipit: { kind: "word", text: "SHIP IT", bg: "#4d84ff", fg: "#ffffff", label: "Ship it" },
  levelup: { kind: "word", text: "LEVEL UP", bg: "#9ee03a", fg: "#1d3300", label: "Level up" },
  focus: { kind: "word", text: "FOCUS", bg: "#ff4d5e", fg: "#ffffff", label: "Focus" },
  dreambig: { kind: "word", text: "DREAM BIG", bg: "#b07bff", fg: "#ffffff", label: "Dream big" },
  health: { kind: "word", text: "HEALTH FIRST", bg: "#2cc8e8", fg: "#06323b", label: "Health first" },
  done: { kind: "word", text: "DONE!", bg: "#ffd23f", fg: "#5c3d00", label: "Done" },
  year: { kind: "word", text: String(new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear()), bg: "#0d1426", fg: "#ffd23f", label: "Year" },
  nozero: { kind: "word", text: "NO ZERO DAYS", bg: "#ff7a2f", fg: "#ffffff", label: "No zero days" },
};

/** Die-cut sticker look: white border, soft drop shadow. Scales with its box. */
export function Sticker({ id, w, h }: { id: string; w: number; h: number }) {
  const s = STICKERS[id] ?? STICKERS.star;
  if (s.kind === "word") {
    return (
      <div className="size-full grid place-items-center rounded-[999px] font-bold tracking-wide select-none" style={{ background: s.bg, color: s.fg, border: `${Math.max(3, h * 0.07)}px solid #fff`, boxShadow: "0 6px 14px -4px rgb(0 0 0 / .45)", fontSize: Math.max(10, h * 0.34) }}>
        <span className="px-[0.6em] whitespace-nowrap">{s.text}</span>
      </div>
    );
  }
  const I = s.icon;
  return (
    <div className="size-full grid place-items-center rounded-full select-none" style={{ background: s.bg, color: s.fg, border: `${Math.max(3, Math.min(w, h) * 0.07)}px solid #fff`, boxShadow: "0 6px 14px -4px rgb(0 0 0 / .45)" }}>
      <I size={Math.min(w, h) * 0.5} strokeWidth={2.2} fill={id === "star" || id === "heart" ? "currentColor" : "none"} />
    </div>
  );
}

export function isWord(id: string) {
  return STICKERS[id]?.kind === "word";
}
