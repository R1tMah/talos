"use client";

import { MockModelSettings } from "@/components/MockModelSettings";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/useIsOwner";

/** Settings > Behavioral mocks (owner only): choose Architect and Grader models. */
export default function BehavioralMocksSettingsPage() {
  const owner = useIsOwner();

  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="Behavioral mocks" back="/settings" />
        <EmptyState text="This page is only for the owner." />
      </main>
    );
  }

  return (
    <main className="screen">
      <ScreenHeader title="Behavioral mocks" back="/settings" />
      <MockModelSettings heading={null} />
    </main>
  );
}
