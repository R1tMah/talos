export type ThemeChoice = "system" | "dark" | "light";

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

const LABELS: Record<ThemeChoice, string> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};

/** Per-device theme persistence and DOM updates shared between Appearance and Settings summary. */
export const settingsTheme = {
  options: OPTIONS,
  label: (t: ThemeChoice) => LABELS[t],
  read(): ThemeChoice {
    try {
      const saved = localStorage.getItem("talos.theme");
      return saved === "light" || saved === "dark" || saved === "system" ? saved : "dark";
    } catch {
      return "dark";
    }
  },
  apply(t: ThemeChoice) {
    const root = document.documentElement;
    if (t === "system") delete root.dataset.theme;
    else root.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const light = t === "light" || (t === "system" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
      meta.setAttribute("content", light ? "#f5f6f8" : "#3d1a78");
    }
    try {
      localStorage.setItem("talos.theme", t);
    } catch {}
  },
};
