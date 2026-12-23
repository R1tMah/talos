"use client";

import { useEffect, useState } from "react";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { SectionTitle, Segmented } from "@/components/ui";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";

/** Settings > Appearance: per-device theme (Dark, Light, System) and text size (Normal, Large, Extra Large). */
export default function AppearanceSettingsPage() {
  const [theme, setTheme] = useState<ThemeChoice>("dark");
  const [textSize, setTextSize] = useState<TextSizeChoice>("normal");

  useEffect(() => {
    setTheme(settingsTheme.read());
    setTextSize(settingsTextSize.read());
  }, []);

  const pick = (t: ThemeChoice) => {
    setTheme(t);
    settingsTheme.apply(t);
  };

  const pickTextSize = (s: TextSizeChoice) => {
    setTextSize(s);
    settingsTextSize.apply(s);
  };

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Appearance" />
      <SectionTitle>Theme</SectionTitle>
      <div className="card pad" style={{ padding: "var(--s-2)" }}>
        <Segmented options={settingsTheme.options} value={theme} onChange={pick} />
      </div>
      <SectionTitle>Text size</SectionTitle>
      <div className="card pad" style={{ padding: "var(--s-2)" }}>
        <Segmented options={settingsTextSize.options} value={textSize} onChange={pickTextSize} />
      </div>
    </main>
  );
}
