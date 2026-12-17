"use client";

import { DashboardLayout } from "@/components/DashboardLayout";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { ApplyReminders } from "@/components/ApplyReminders";
import { Reminders } from "@/components/Reminders";
import { CurrentSeason } from "@/components/CurrentSeason";
import { SeasonBanner } from "@/components/SeasonBanner";
import { IconChat, IconChevron } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { pickKeyedRows } from "@/lib/homeCards";
import { useDashboardCards } from "@/lib/useDashboardCards";
import { useArrival } from "@/lib/onboarding/useArrival";
import { seasonBannerShown } from "@/lib/onboarding/seasonBannerShown";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { useDataChanged } from "@/lib/undo";

function useSeasonSummary() {
  const [v, setV] = useState<{ current: { name: string; starts_on: string | null; ends_on: string | null } | null; count: number } | "failed" | null>(null);
  const reload = useCallback(() => {
    createClient().from("seasons").select("name, starts_on, ends_on", { count: "exact" }).is("deleted_at", null).order("position", { ascending: false }).limit(1)
      .then(({ data, count, error }) => setV(error ? "failed" : { current: data[0] ?? null, count: count ?? data.length }));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return v;
}

export default function TabsPage() {
  const arrived = useArrival();
  const { archived, shown, cards, layout } = useDashboardCards();
  const seasonsRead = useSeasonSummary();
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
    <main className={arrived ? "screen arrive" : "screen"}>
      <ScreenHeader title="HOME" brand />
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
        <IconChat size={20} /> Log with Chat
      </Link>
      <Reminders />
      {shown("applications") && <ApplyReminders variant="banner" />}
      <DashboardLayout {...layout} />
    </main>
  );
}
