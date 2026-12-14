export type TextSizeChoice = "normal" | "lg" | "xl";

const OPTIONS: { value: TextSizeChoice; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "lg", label: "Large" },
  { value: "xl", label: "Extra Large" },
];

const LABELS: Record<TextSizeChoice, string> = {
  normal: "Normal",
  lg: "Large",
  xl: "Extra Large",
};

/** Per-device text size persistence and DOM updates shared between Appearance and Settings summary. */
export const settingsTextSize = {
  options: OPTIONS,
  label: (s: TextSizeChoice) => LABELS[s],
  read(): TextSizeChoice {
    try {
      const saved = localStorage.getItem("talos.textSize");
      return saved === "lg" || saved === "xl" ? saved : "normal";
    } catch {
      return "normal";
    }
  },
  setDom(s: TextSizeChoice) {
    const root = document.documentElement;
    if (s === "normal") delete root.dataset.textSize;
    else root.dataset.textSize = s;
  },
  apply(s: TextSizeChoice) {
    this.setDom(s);
    try {
      localStorage.setItem("talos.textSize", s);
    } catch {}
  },
};
