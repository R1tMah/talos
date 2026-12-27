"use client";

import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { EodSettings } from "@/components/EodSettings";
import { EodStartHour } from "@/components/EodStartHour";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Settings > End of day (the owner's alone for now): when the EOD button shows, the questions
 * "EOD" asks in chat, and where each answer goes. Anyone else who types the address gets a notice.
 */
export default function EodSettingsPage() {
  const owner = useIsOwner();
  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="End of day" back="/settings" />
        <EmptyState text={EOD_UNAVAILABLE} />
      </main>
    );
  }
  return (
    <main className="screen">
      <AdvancedSettingsHeader title="End of day" />
      <EodStartHour />
      <EodSettings />
    </main>
  );
}
