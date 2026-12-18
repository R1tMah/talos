"use client";

import { CurrentSeason } from "@/components/CurrentSeason";
import { addDays, logicalToday } from "@/lib/date";
import { pickKeyedRows, type CardConfig } from "@/lib/homeCards";
import { useSeasonSummary } from "@/lib/useSeasonSummary";

/**
 * The season card atop onboarding's dashboard, where Home has it: the user's real current season,
 * or a made-up one tagged Example when they have none. Not Home's "Start a season" banner: it
 * links out of onboarding, and its Later writes the onboarding row itself, which the preview can't
 * allow. Nothing while the read loads or fails: there's no season to show either way.
 */
export function OnboardingSeason({ cards }: { cards: CardConfig | null }) {
  const read = useSeasonSummary();
  if (!read || read === "failed") return null;
  if (read.current) {
    const shown = pickKeyedRows("longterm", cards, [{ key: "current", label: "Current", value: read.current }])[0]?.value;
    return shown ? <CurrentSeason season={shown} /> : null;
  }
  const today = logicalToday();
  return <CurrentSeason example season={{ name: "Getting in shape for summer", starts_on: addDays(today, -14), ends_on: addDays(today, 90) }} />;
}
