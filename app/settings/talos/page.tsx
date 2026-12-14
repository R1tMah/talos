"use client";

import { NotepadScreen } from "@/components/Notepad";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/useIsOwner";

// Ideas for improving Talos, as a checklist: the owner's own (lib/ownerOnlyTabs.ts). Opened from Settings.
export default function Page() {
  const owner = useIsOwner();
  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="Talos Improvements" back="/settings/app" />
        <EmptyState text="Send ideas for TALOS from Settings > Help > Send feedback." />
      </main>
    );
  }
  return <NotepadScreen kind="talos" title="Talos Improvements" checkable back="/settings/app" />;
}
