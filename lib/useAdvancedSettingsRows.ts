"use client";

import { useContext, useEffect, useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { DAYS } from "@/lib/email/weekly";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";
import { privateJournalsRowValue } from "@/lib/privateJournals/privateJournalsRowValue";
import { FLAGS } from "@/lib/flags";
import type { SettingsData } from "@/lib/settingsData";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { canHaveWatch } from "@/lib/watch/canHaveWatch";
import { createClient } from "@/utils/supabase/client";
import { hourLabel } from "@/lib/hourLabel";

/** The weekly email's row value ("Sun · 1 PM", "Off" or "Failed"); null while loading. */
function useWeeklyEmailOn(enabled: boolean) {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    createClient().from("weekly_email").select("enabled, send_day, send_hour").eq("id", 1).maybeSingle()
      .then(({ data }) => setOn(!data ? "Failed" : data.enabled ? `${DAYS[data.send_day].slice(0, 3)} · ${hourLabel(data.send_hour)}` : "Off"));
  }, [enabled]);
  return on;
}

export function useAdvancedSettingsRows(owner: boolean | null, data: SettingsData | null, enabled: boolean) {
  const [theme, setTheme] = useState<ThemeChoice>("dark");
  const [textSize, setTextSize] = useState<TextSizeChoice>("normal");
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const weeklyOn = useWeeklyEmailOn(enabled);
  const aiOff = useAiOff();
  const privateStatus = useContext(PrivateJournalsContext).status;

  useEffect(() => {
    if (!enabled) return;
    setTheme(settingsTheme.read());
    setTextSize(settingsTextSize.read());
  }, [enabled]);

  const pickable = visibleTabSections(owner).flatMap((s) => s.keys);
  const tabsValue = archived
    ? `${pickable.filter((k) => !archived.has(k)).length} shown · ${pickable.filter((k) => archived.has(k)).length} hidden`
    : archivedFailed ? "Failed" : undefined;

  const trackerRows = {
    logging: { label: "Logging", value: data ? `${data.savedMeals} ${data.savedMeals === 1 ? "meal" : "meals"}` : undefined, href: "/settings/logging" },
    trackers: { label: "Trackers", value: tabsValue, href: "/settings/tabs" },
    endOfDay: { label: "End of day", value: data ? hourLabel(data.eodFromHour) : undefined, href: "/settings/eod" },
  };
  const appearance = {
    label: "Appearance",
    value: textSize === "normal" ? settingsTheme.label(theme) : `${settingsTheme.label(theme)} · ${settingsTextSize.label(textSize)}`,
    href: "/settings/appearance",
  };
  const appRows = [
    { label: "Weekly email", value: weeklyOn ?? undefined, href: "/settings/weekly-email" },
    { label: "Features", value: data?.chessUsername || undefined, href: "/settings/features" },
    { label: "Private journals", value: privateJournalsRowValue(privateStatus), href: "/settings/private-journals" },
    ...(owner === false ? [{ label: "AI", value: aiOff === null ? undefined : aiOff ? "Off" : "On", href: "/settings/ai" }] : []),
    ...(canHaveWatch(owner, FLAGS.betaWatch) ? [{ label: "Watch", href: "/settings/watch" }] : []),
    { label: "Integrations", href: "/settings/integrations" },
    { label: "Applications", href: "/settings/applications" },
    ...(owner ? [{ label: "Behavioral mocks", href: "/settings/behavioral-mocks" }] : []),
  ];
  return { trackerRows, appearance, appRows };
}
