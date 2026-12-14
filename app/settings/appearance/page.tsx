"use client";

import { useEffect, useState } from "react";
import { ScreenHeader, Segmented } from "@/components/ui";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";

/** Settings > Appearance: per-device theme selector (Dark, Light, System). */
export default function AppearanceSettingsPage() {
  const [theme, setTheme] = useState<ThemeChoice>("dark");

  useEffect(() => {
    setTheme(settingsTheme.read());
  }, []);

  const pick = (t: ThemeChoice) => {
    setTheme(t);
    settingsTheme.apply(t);
  };

  return (
    <main className="screen">
      <ScreenHeader title="Appearance" back="/settings" />
      <div className="card pad" style={{ padding: "var(--s-2)" }}>
        <Segmented options={settingsTheme.options} value={theme} onChange={pick} />
      </div>
    </main>
  );
}
