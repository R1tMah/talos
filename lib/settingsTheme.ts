export type ThemeChoice = "system" | "dark" | "light";

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const LABELS: Record<ThemeChoice, string> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};

/** Per-device theme persistence and DOM updates shared between Appearance, Settings summary and onboarding. */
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
  setDom(t: ThemeChoice) {
    const root = document.documentElement;
    if (t === "system") delete root.dataset.theme;
    else root.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const light = t === "light" || (t === "system" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
      meta.setAttribute("content", light ? "#f5f6f8" : "#3d1a78");
    }
  },
  apply(t: ThemeChoice) {
    this.setDom(t);
    try {
      localStorage.setItem("talos.theme", t);
    } catch {}
  },
};
