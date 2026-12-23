"use client";
import { useEffect, useState } from "react";
import { themeOf, currentThemeId, type CharmId, type ThemeId } from "@/lib/client/themes";

/* Hand-drawn charm set. Colours come from the theme's --charm-1/2/3 tokens. */
const C1 = "var(--charm-1)";
const C2 = "var(--charm-2)";
const C3 = "var(--charm-3)";
const INK = "color-mix(in srgb, var(--text) 70%, transparent)";

export function Charm({ id, size = 24, className, style }: { id: CharmId; size?: number; className?: string; style?: React.CSSProperties }) {
  const common = { width: size, height: size, viewBox: "0 0 32 32", className, style, "aria-hidden": true as const };
  switch (id) {
    case "heart":
      return <svg {...common}><path d="M16 27.5S4 20.6 4 12.2A6.2 6.2 0 0 1 16 9.4a6.2 6.2 0 0 1 12 2.8c0 8.4-12 15.3-12 15.3Z" fill={C1} /><ellipse cx="10.5" cy="12" rx="2.2" ry="1.4" fill="#fff" opacity=".7" transform="rotate(-30 10.5 12)" /></svg>;
    case "bow":
      return <svg {...common}><path d="M16 16 5 9.5c-1.6-.9-3 .2-3 2v9c0 1.8 1.4 2.9 3 2L16 16Zm0 0 11-6.5c1.6-.9 3 .2 3 2v9c0 1.8-1.4 2.9-3 2L16 16Z" fill={C1} /><path d="m13.5 17.5-3.5 9 3-1 1.5 2.5 2-10.5m.5-.5 3.5 9-3-1-1.5 2.5" fill={C2} /><circle cx="16" cy="16" r="3.4" fill={C2} /><circle cx="15" cy="15" r="1" fill="#fff" opacity=".7" /></svg>;
    case "sparkle":
      return <svg {...common}><path d="M16 3c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10Z" fill={C3} /><path d="M26 21c.4 2.4 1.1 3.1 3.5 3.5-2.4.4-3.1 1.1-3.5 3.5-.4-2.4-1.1-3.1-3.5-3.5 2.4-.4 3.1-1.1 3.5-3.5Z" fill={C1} /></svg>;
    case "star":
      return <svg {...common}><path d="m16 3.5 3.7 7.6 8.3 1.2-6 5.9 1.4 8.3L16 22.6l-7.4 3.9L10 18.2l-6-5.9 8.3-1.2L16 3.5Z" fill={C3} strokeLinejoin="round" stroke={C3} strokeWidth="2" /><circle cx="13" cy="15.5" r="1" fill={INK} /><circle cx="19" cy="15.5" r="1" fill={INK} /><path d="M14.5 18.2c.8.8 2.2.8 3 0" stroke={INK} strokeWidth="1.1" fill="none" strokeLinecap="round" /></svg>;
    case "moon":
      return <svg {...common}><path d="M20.5 4.5A11.5 11.5 0 1 0 27.5 22 9.5 9.5 0 0 1 20.5 4.5Z" fill={C1} /><circle cx="12" cy="13" r="1.6" fill="#fff" opacity=".5" /><circle cx="15" cy="21" r="1" fill="#fff" opacity=".5" /></svg>;
    case "cloud":
      return <svg {...common}><path d="M9 25a6 6 0 0 1-.6-12 8 8 0 0 1 15.4-1.5A6.8 6.8 0 0 1 24 25H9Z" fill={C2} /><circle cx="13" cy="18.5" r="1" fill={INK} /><circle cx="19" cy="18.5" r="1" fill={INK} /><ellipse cx="11" cy="20.5" rx="1.4" ry=".8" fill={C1} opacity=".6" /><ellipse cx="21" cy="20.5" rx="1.4" ry=".8" fill={C1} opacity=".6" /></svg>;
    case "leaf":
      return <svg {...common}><path d="M6 26C5 14 13 5 27 5c0 14-9 22-21 21Z" fill={C1} /><path d="M6 26 21 11" stroke="#fff" strokeOpacity=".6" strokeWidth="1.6" strokeLinecap="round" /></svg>;
    case "daisy":
      return <svg {...common}>{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <ellipse key={a} cx="16" cy="8.5" rx="3.6" ry="6" fill="#fff" stroke={C2} strokeWidth="1" transform={`rotate(${a} 16 16)`} />)}<circle cx="16" cy="16" r="4.5" fill={C3} /></svg>;
    case "sprout":
      return <svg {...common}><path d="M16 28V15" stroke={C1} strokeWidth="2.4" strokeLinecap="round" /><path d="M16 16c-1-5-5-8-11-8 0 6 4 9 11 8Zm0-1c1-5 5-8 11-8 0 6-4 9-11 8Z" fill={C1} /><ellipse cx="16" cy="28" rx="7" ry="2" fill={C2} opacity=".7" /></svg>;
    case "cup":
      return <svg {...common}><path d="M5 13h18v6a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8v-6Z" fill={C2} /><path d="M23 15h2a3.5 3.5 0 0 1 0 7h-2.5" stroke={C2} strokeWidth="2.2" fill="none" /><path d="M11 9c0-2 2-2 2-4m3 4c0-2 2-2 2-4" stroke={C1} strokeWidth="1.8" strokeLinecap="round" fill="none" /><path d="M12 19.5c1 1 3 1 4 0" stroke={INK} strokeWidth="1.2" fill="none" strokeLinecap="round" /></svg>;
    case "cat":
      return <svg {...common}><path d="M6 27V11l5 4h10l5-4v16H6Z" fill={C2} /><circle cx="12" cy="20" r="1.3" fill="#1e1e2e" /><circle cx="20" cy="20" r="1.3" fill="#1e1e2e" /><path d="M15 22.5h2l-1 1.2-1-1.2Z" fill={C1} /><path d="M3 21h6m-6 3h6m14-3h6m-6 3h6" stroke={C1} strokeWidth="1" strokeLinecap="round" /></svg>;
    case "paw":
      return <svg {...common}><ellipse cx="16" cy="21" rx="6.5" ry="5.5" fill={C1} /><circle cx="8" cy="13.5" r="2.8" fill={C1} /><circle cx="13" cy="9" r="2.8" fill={C1} /><circle cx="19" cy="9" r="2.8" fill={C1} /><circle cx="24" cy="13.5" r="2.8" fill={C1} /></svg>;
  }
}

/** Re-renders when the theme changes. */
export function useThemeId() {
  const [id, setId] = useState<ThemeId>("dark");
  useEffect(() => {
    setId(currentThemeId());
    const on = (e: Event) => setId((e as CustomEvent<ThemeId>).detail);
    window.addEventListener("lb:theme", on);
    return () => window.removeEventListener("lb:theme", on);
  }, []);
  return id;
}

// Charms live in the page's side padding (left/right edge, px), so they never sit behind text.
const SPOTS = [
  { side: "left", t: 22, s: 22, r: -12, d: 0 },
  { side: "right", t: 14, s: 24, r: 10, d: 1.2 },
  { side: "right", t: 44, s: 20, r: -6, d: 2.4 },
  { side: "left", t: 52, s: 18, r: 14, d: 0.6 },
  { side: "right", t: 74, s: 24, r: -14, d: 1.8 },
  { side: "left", t: 82, s: 22, r: 8, d: 3 },
  { side: "right", t: 95, s: 18, r: -4, d: 2 },
  { side: "left", t: 96, s: 16, r: 12, d: 0.9 },
] as const;

/** Ambient charms floating at the edges of the screen (charm themes only). */
export function CharmLayer() {
  const theme = themeOf(useThemeId());
  if (!theme.charms.length) return null;
  return (
    <div className="charm-layer" aria-hidden>
      {SPOTS.map((p, i) => (
        <span key={i} className="charm-float" style={{ [p.side]: "max(4px, calc((100% - 1500px) / 2 + 4px))", top: `${p.t}%`, "--rot": `${p.r}deg`, "--delay": `${-p.d}s`, "--dur": `${7 + (i % 3) * 2}s` } as React.CSSProperties}>
          <Charm id={theme.charms[i % theme.charms.length]} size={p.s} className="charm-size" />
        </span>
      ))}
    </div>
  );
}

/** A single small charm for headers and the brand (charm themes only). */
export function ThemeCharm({ index = 0, size = 20, className }: { index?: number; size?: number; className?: string }) {
  const theme = themeOf(useThemeId());
  if (!theme.charms.length) return null;
  return <span className={`charm-wiggle ${className ?? ""}`} aria-hidden><Charm id={theme.charms[index % theme.charms.length]} size={size} /></span>;
}

/** Little burst of charms from a point, e.g. when a habit or task is ticked. */
export function charmBurst(x: number, y: number) {
  if (typeof window === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const theme = themeOf(currentThemeId());
  if (!theme.charms.length) return;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:80`;
  document.body.appendChild(host);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const id = theme.charms[i % theme.charms.length];
    const el = document.createElement("span");
    el.style.cssText = "position:absolute;left:-8px;top:-8px;width:16px;height:16px";
    el.innerHTML = charmMarkup(id);
    host.appendChild(el);
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.5;
    const d = 26 + Math.random() * 18;
    el.animate(
      [
        { transform: "translate(0,0) scale(.4) rotate(0deg)", opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d - 10}px) scale(1) rotate(${(Math.random() - 0.5) * 60}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${Math.cos(a) * d * 1.2}px, ${Math.sin(a) * d * 1.2 + 6}px) scale(.8)`, opacity: 0 },
      ],
      { duration: 650 + Math.random() * 200, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" },
    );
  }
  setTimeout(() => host.remove(), 1000);
}

/** Simple SVG strings for the burst (no React root needed). */
function charmMarkup(id: CharmId) {
  const c1 = "var(--charm-1)", c2 = "var(--charm-2)", c3 = "var(--charm-3)";
  const p: Partial<Record<CharmId, string>> = {
    heart: `<path d="M16 27.5S4 20.6 4 12.2A6.2 6.2 0 0 1 16 9.4a6.2 6.2 0 0 1 12 2.8c0 8.4-12 15.3-12 15.3Z" fill="${c1}"/>`,
    bow: `<path d="M16 16 5 9.5c-1.6-.9-3 .2-3 2v9c0 1.8 1.4 2.9 3 2L16 16Zm0 0 11-6.5c1.6-.9 3 .2 3 2v9c0 1.8-1.4 2.9-3 2L16 16Z" fill="${c1}"/><circle cx="16" cy="16" r="3.4" fill="${c2}"/>`,
    sparkle: `<path d="M16 3c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10Z" fill="${c3}"/>`,
    star: `<path d="m16 3.5 3.7 7.6 8.3 1.2-6 5.9 1.4 8.3L16 22.6l-7.4 3.9L10 18.2l-6-5.9 8.3-1.2L16 3.5Z" fill="${c3}"/>`,
    moon: `<path d="M20.5 4.5A11.5 11.5 0 1 0 27.5 22 9.5 9.5 0 0 1 20.5 4.5Z" fill="${c1}"/>`,
    cloud: `<path d="M9 25a6 6 0 0 1-.6-12 8 8 0 0 1 15.4-1.5A6.8 6.8 0 0 1 24 25H9Z" fill="${c2}"/>`,
    leaf: `<path d="M6 26C5 14 13 5 27 5c0 14-9 22-21 21Z" fill="${c1}"/>`,
    daisy: `<circle cx="16" cy="16" r="10" fill="#fff" stroke="${c2}"/><circle cx="16" cy="16" r="4.5" fill="${c3}"/>`,
    sprout: `<path d="M16 16c-1-5-5-8-11-8 0 6 4 9 11 8Zm0-1c1-5 5-8 11-8 0 6-4 9-11 8Z" fill="${c1}"/>`,
    cup: `<path d="M5 13h18v6a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8v-6Z" fill="${c2}"/>`,
    cat: `<path d="M6 27V11l5 4h10l5-4v16H6Z" fill="${c2}"/>`,
    paw: `<ellipse cx="16" cy="21" rx="6.5" ry="5.5" fill="${c1}"/><circle cx="8" cy="13.5" r="2.8" fill="${c1}"/><circle cx="13" cy="9" r="2.8" fill="${c1}"/><circle cx="19" cy="9" r="2.8" fill="${c1}"/><circle cx="24" cy="13.5" r="2.8" fill="${c1}"/>`,
  };
  return `<svg width="16" height="16" viewBox="0 0 32 32">${p[id] ?? p.heart}</svg>`;
}
