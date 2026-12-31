"use client";

import { DashboardLayout } from "@/components/DashboardLayout";
import Link from "next/link";
import { useEffect } from "react";
import { ApplyReminders } from "@/components/ApplyReminders";
import { Reminders } from "@/components/Reminders";
import { CurrentSeason } from "@/components/CurrentSeason";
import { SeasonBanner } from "@/components/SeasonBanner";
import { IconChat, IconChevron } from "@/components/Icons";
import { useAiOff } from "@/lib/ai/useAiOff";
import { pickKeyedRows } from "@/lib/homeCards";
import { useDashboardCards } from "@/lib/useDashboardCards";
import { useArrival } from "@/lib/onboarding/useArrival";
import { seasonBannerShown } from "@/lib/onboarding/seasonBannerShown";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { useSeasonSummary } from "@/lib/useSeasonSummary";
import { useRecapAutoOpen } from "@/lib/seasonEnd/useRecapAutoOpen";

export default function TabsPage() {
  const aiOff = useAiOff() === true;
  const arrived = useArrival();
  const { archived, shown, cards, layout } = useDashboardCards();
  const seasonsRead = useSeasonSummary();
  useRecapAutoOpen();
  const seasons = seasonsRead === "failed" ? null : seasonsRead;
  const { state: onboarding, refresh: refreshOnboarding } = useOnboardingState();
  useEffect(() => {
    refreshOnboarding().catch(() => {});
  }, [refreshOnboarding]);
  const showSeasonBanner = seasonBannerShown({
    onboarding,
    seasonsCount: seasons ? seasons.count : null,
    archived,
  });

  return (
    <main className={arrived ? "screen home-screen arrive" : "screen home-screen"}>
      {/* No visible header: the tab bar says where you are. */}
      <h1 className="visually-hidden">Home</h1>
      {seasons?.current && (
        <CurrentSeason
          season={cards ? pickKeyedRows("longterm", cards, [{ key: "current", label: "Current", value: seasons.current }])[0]?.value ?? null : null}
        />
      )}
      {seasonsRead === "failed" && <Link prefetch={false} className="btn" href="/tabs/long-term">Open Seasons <IconChevron /></Link>}
      {seasons?.count === 0 && onboarding?.seasonBannerDismissed && (
        <Link prefetch={false} className="btn" href="/tabs/long-term/new">Start a season <IconChevron /></Link>
      )}
      {showSeasonBanner && <SeasonBanner onDismissed={refreshOnboarding} />}
      <Link prefetch={false} className="btn btn-primary btn-block" href="/chat">
        <IconChat size={20} /> {aiOff ? "Quick log" : "Log with Chat"}
      </Link>
      <Reminders />
      {shown("applications") && <ApplyReminders />}
      <DashboardLayout {...layout} />
    </main>
  );
}
