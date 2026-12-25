"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { useFeatures } from "@/lib/features/useFeatures";
import { groupableCard } from "@/lib/groupableCards";
import { RECRUITING_OVERVIEW } from "@/lib/recruiting/overview/RECRUITING_OVERVIEW";
import { recruitingLanding } from "@/lib/recruiting/overview/recruitingLanding";
import { useCardTitles } from "@/lib/useCardTitles";
import { useIsOwner } from "@/lib/useIsOwner";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { RecruitingOverview } from "./RecruitingOverview";

/**
 * Bare /tabs/recruiting: the Recruiting overview for everyone, grouped or not. Inside the
 * Recruiting group when there is one (recruitingLanding), else on its own, where an entry point
 * opens that tracker's own page.
 */
export function RecruitingHome() {
  const router = useRouter();
  const { groups, failed: groupsFailed } = useTrackerGroupList();
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const owner = useIsOwner();
  const features = useFeatures();
  const { titleOf } = useCardTitles();
  const landing = recruitingLanding({ groups, groupsFailed, archived, archivedFailed, owner, features });
  const group = landing && "group" in landing ? landing.group : null;

  useEffect(() => {
    if (group) router.replace(`/tabs/group/${group}?tab=${RECRUITING_OVERVIEW}`);
  }, [group, router]);

  if (!landing || group) return <PageSkeleton />;
  const { entries } = landing as { entries: string[] };
  const header = <ScreenHeader title="Recruiting" back="/tabs" />;
  return entries.includes("applications") ? (
    <RecruitingOverview
      header={header}
      entries={entries}
      titleOf={(card) => titleOf(card) ?? card}
      onOpen={(card, query) => router.push(`${groupableCard(card)?.href ?? "/tabs"}${query ? `?${query}` : ""}`)}
    />
  ) : (
    <main className="screen">
      {header}
      <EmptyState text="Applications is turned off." />
      <p className="muted" style={{ textAlign: "center" }}>
        <Link href="/settings/career" className="link">Career setup</Link> turns it back on, with its history.
      </p>
    </main>
  );
}
