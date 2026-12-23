export type ThemeId = "dark" | "light" | "pink" | "lavender" | "matcha" | "mocha";
export type CharmId = "heart" | "bow" | "sparkle" | "star" | "moon" | "cloud" | "leaf" | "daisy" | "sprout" | "cup" | "cat" | "paw";

export type Theme = {
  id: ThemeId;
  name: string;
  blurb: string;
  dark: boolean;
  /** bg, surface, accent, two area colours: drawn as the preview swatch */
  swatch: [string, string, string, string, string];
  /** Browser UI colour (address bar on phones) */
  chrome: string;
  charms: CharmId[];
};

export const THEMES: Theme[] = [
  { id: "dark", name: "Midnight", blurb: "Deep navy, calm and focused", dark: true, swatch: ["#060a16", "#0d1426", "#4d84ff", "#9ee03a", "#ff5fa8"], chrome: "#060a16", charms: [] },
  { id: "light", name: "Daylight", blurb: "Clean and bright", dark: false, swatch: ["#f4f6fb", "#ffffff", "#2f6bff", "#5fa30f", "#e0418f"], chrome: "#f4f6fb", charms: [] },
  { id: "pink", name: "Strawberry milk", blurb: "Cute pink with hearts and bows", dark: false, swatch: ["#fff4f8", "#ffffff", "#cc2d70", "#ffb3cf", "#ffd166"], chrome: "#fff4f8", charms: ["heart", "bow", "sparkle"] },
  { id: "lavender", name: "Lavender dream", blurb: "Soft lilac, stars and clouds", dark: false, swatch: ["#f6f2ff", "#fffdff", "#7353d1", "#b9a7f0", "#ffd6e8"], chrome: "#f6f2ff", charms: ["star", "moon", "cloud"] },
  { id: "matcha", name: "Matcha garden", blurb: "Cream and sage, leaves and daisies", dark: false, swatch: ["#f6f2e7", "#fffdf6", "#557a48", "#9ab48f", "#f2c6c2"], chrome: "#f6f2e7", charms: ["leaf", "daisy", "sprout"] },
  { id: "mocha", name: "Mocha night", blurb: "Cosy dark pastels (Catppuccin)", dark: true, swatch: ["#11111b", "#1e1e2e", "#cba6f7", "#f5c2e7", "#a6e3a1"], chrome: "#11111b", charms: ["cup", "cat", "paw", "star"] },
];

export const THEME_KEY = "lb.theme";
export const isThemeId = (v: unknown): v is ThemeId => typeof v === "string" && THEMES.some((t) => t.id === v);
export const themeOf = (id: string | null | undefined) => THEMES.find((t) => t.id === id) ?? THEMES[0];

export function currentThemeId(): ThemeId {
  if (typeof document === "undefined") return "dark";
  const a = document.documentElement.dataset.theme;
  return isThemeId(a) ? a : "dark";
}

/** Apply a theme to the page now (no reload) and remember it on this device. */
export function applyTheme(id: ThemeId) {
  const t = themeOf(id);
  const root = document.documentElement;
  root.dataset.theme = t.id;
  root.classList.toggle("dark", t.dark);
  try {
    localStorage.setItem(THEME_KEY, t.id);
  } catch {}
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", t.chrome));
  window.dispatchEvent(new CustomEvent("lb:theme", { detail: t.id }));
}

/** Inline <head> script: applies the saved theme before first paint (no flash). */
export const themeBootScript = `try{var t=localStorage.getItem("${THEME_KEY}")||"dark";var ok=${JSON.stringify(THEMES.map((t) => t.id))};if(ok.indexOf(t)<0)t="dark";var d=document.documentElement;d.dataset.theme=t;if(${JSON.stringify(THEMES.filter((t) => t.dark).map((t) => t.id))}.indexOf(t)>=0)d.classList.add("dark")}catch(e){document.documentElement.classList.add("dark");document.documentElement.dataset.theme="dark"}`;
