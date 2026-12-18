"use client";

import { useEffect, useState } from "react";
import { CurrentSeason } from "@/components/CurrentSeason";
import { addDays, logicalToday } from "@/lib/date";
import { pickKeyedRows, type CardConfig } from "@/lib/homeCards";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useSeasonSummary } from "@/lib/useSeasonSummary";

/**
 * The season card atop onboarding's dashboard, where Home has it: the user's real current season,
 * or a made-up one tagged Example when they have none. Not Home's "Start a season" banner: it
 * links out of onboarding, and its Later writes the onboarding row itself, which the preview can't
 * allow. Nothing while the read loads or fails: there's no season to show either way. The owner's
 * preview shows the season its own form saved, never the owner's.
 */
export function OnboardingSeason({ cards }: { cards: CardConfig | null }) {
  const { preview, loadSeasons } = useOnboardingActions();
  const real = useSeasonSummary();
  const [previewRead, setPreviewRead] = useState<typeof real>(null);
  useEffect(() => {
    if (!preview) return;
    loadSeasons().then((rows) =>
      setPreviewRead(rows ? { current: rows[0] ? { name: rows[0].name, starts_on: rows[0].startsOn, ends_on: rows[0].endsOn } : null, count: rows.length } : "failed"),
    );
  }, [preview, loadSeasons]);
  const read = preview ? previewRead : real;
  if (!read || read === "failed") return null;
  if (read.current) {
    const shown = pickKeyedRows("longterm", cards, [{ key: "current", label: "Current", value: read.current }])[0]?.value;
    return shown ? <CurrentSeason season={shown} /> : null;
  }
  const today = logicalToday();
  return <CurrentSeason example season={{ name: "Finding my rhythm", starts_on: addDays(today, -14), ends_on: addDays(today, 90) }} />;
}
